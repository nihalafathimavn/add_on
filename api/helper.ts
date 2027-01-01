import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';

const MAX_BODY_BYTES = 1024 * 1024;

interface RequestLike extends IncomingMessage {
  body?: unknown;
}

interface IncomingTask {
  title?: unknown;
  subject?: unknown;
  dueDate?: unknown;
  estimatedMinutes?: unknown;
  priority?: unknown;
  completed?: unknown;
}

interface IncomingHistoryItem {
  role?: unknown;
  text?: unknown;
}

function sendJson(res: ServerResponse, status: number, payload: Record<string, unknown>, extraHeaders?: Record<string, string>) {
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      res.setHeader(key, value);
    }
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.statusCode = status;
  res.end(JSON.stringify(payload));
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function formatTasksForContext(rawTasks: unknown): string {
  if (!Array.isArray(rawTasks) || rawTasks.length === 0) {
    return 'The student currently has no saved tasks.';
  }

  const lines = rawTasks.slice(0, 30).map((item, idx) => {
    const task = (item ?? {}) as IncomingTask;
    const title = sanitizeText(task.title, 120) || 'Untitled task';
    const subject = sanitizeText(task.subject, 50) || 'General';
    const dueDate = sanitizeText(task.dueDate, 30) || 'No due date';
    const minutes =
      typeof task.estimatedMinutes === 'number' && Number.isFinite(task.estimatedMinutes)
        ? Math.max(5, Math.min(480, Math.round(task.estimatedMinutes)))
        : 30;
    const priority = sanitizeText(task.priority, 20) || 'normal';
    const status = task.completed === true ? 'Done' : 'Not done';
    return `${idx + 1}. [${status}] ${title} (Subject: ${subject}, Due: ${dueDate}, Time: ${minutes} min, Priority: ${priority})`;
  });

  return lines.join('\n');
}

function mapGeminiError(err: unknown): { status: number; message: string } {
  const errObj = err as { status?: number; message?: string; code?: number };
  const rawMessage = typeof errObj?.message === 'string' ? errObj.message : 'Unexpected error.';
  const statusCode =
    typeof errObj?.status === 'number'
      ? errObj.status
      : typeof errObj?.code === 'number'
        ? errObj.code
        : 500;

  if (
    statusCode === 401 ||
    statusCode === 403 ||
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('PERMISSION_DENIED') ||
    !process.env.GEMINI_API_KEY
  ) {
    return {
      status: 503,
      message:
        'The study helper is not connected right now. Please check your API key in Settings > Secrets and try again.',
    };
  }

  if (statusCode === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'The study helper has hit its usage limit for the moment. Please wait a bit and try again.',
    };
  }

  return {
    status: 502,
    message: 'Could not reach the study helper just now. Please try sending your question again.',
  };
}

async function readJsonBody(req: RequestLike): Promise<Record<string, unknown>> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      return req.body as Record<string, unknown>;
    }
    const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body);
    if (!raw.trim()) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new SyntaxError('Expected a JSON object.');
    }
    return parsed as Record<string, unknown>;
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    chunks.push(buf);
  }

  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new SyntaxError('Expected a JSON object.');
  }
  return parsed as Record<string, unknown>;
}

export default async function handler(req: RequestLike, res: ServerResponse) {
  try {
    const method = (req.method || 'POST').toUpperCase();
    if (method !== 'POST') {
      sendJson(
        res,
        405,
        { error: `Method ${method} is not allowed on /api/helper.` },
        { Allow: 'POST' }
      );
      return;
    }

    let body: Record<string, unknown>;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
        sendJson(res, 413, { error: 'Request payload is too large.' });
        return;
      }
      sendJson(res, 400, { error: 'Invalid JSON request body.' });
      return;
    }

    const question = sanitizeText(body.question, 1500);
    if (!question) {
      sendJson(res, 400, { error: 'Please type a question before sending.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      sendJson(res, 503, {
        error:
          'The study helper is not configured yet. Please add GEMINI_API_KEY in your environment variables.',
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const todayLabel = sanitizeText(body.todayLabel, 60) || 'Today';
    const tasksContext = formatTasksForContext(body.tasks);

    const historyRaw = Array.isArray(body.history) ? body.history : [];
    const recentTurns = historyRaw
      .slice(-8)
      .map((entry: IncomingHistoryItem) => {
        const role = entry?.role === 'user' ? 'Student' : 'Helper';
        const text = sanitizeText(entry?.text, 1200);
        return text ? `${role}: ${text}` : '';
      })
      .filter(Boolean)
      .join('\n\n');

    const systemInstruction = [
      'You are BlueDesk Helper, a calm, encouraging, plain-language study coach for students.',
      'Keep responses clear, warm, practical, and easy to scan—never overwhelming.',
      'Use short paragraphs, clean bullet points, or numbered steps when helpful.',
      'Avoid overly technical jargon, emojis, hashtags, or cluttered markdown symbols.',
      'When asked to plan or prioritize, refer directly to the student’s actual task list and include realistic break times.',
      'Never mention payments, study groups, or chat rooms. Focus strictly on helping the individual student stay on track.',
      'Keep answers concise (roughly 80 to 250 words unless the student asks for more detail).',
    ].join(' ');

    const promptParts = [
      `Today's date: ${todayLabel}`,
      `Student's current task list:\n${tasksContext}`,
    ];

    if (recentTurns) {
      promptParts.push(`Recent conversation:\n${recentTurns}`);
    }

    promptParts.push(`Student's new message:\n${question}`);

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: promptParts.join('\n\n'),
      system_instruction: systemInstruction,
      store: false,
    });

    const reply = interaction.output_text?.trim();
    if (!reply) {
      sendJson(res, 502, {
        error: 'The helper returned an empty answer. Please try rephrasing your question.',
      });
      return;
    }

    sendJson(res, 200, { reply });
  } catch (err) {
    console.error('Error in /api/helper:', err);
    if (!res.headersSent) {
      const mapped = mapGeminiError(err);
      sendJson(res, mapped.status, { error: mapped.message });
    }
  }
}
