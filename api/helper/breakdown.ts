import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';

const MAX_BODY_BYTES = 1024 * 1024;

interface RequestLike extends IncomingMessage {
  body?: unknown;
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
    message: 'Could not reach the study helper just now. Please try again.',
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
        { error: `Method ${method} is not allowed on /api/helper/breakdown.` },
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

    const title = sanitizeText(body.title, 140);
    const subject = sanitizeText(body.subject, 60) || 'General';
    const notes = sanitizeText(body.notes, 400);
    const estimatedMinutes =
      typeof body.estimatedMinutes === 'number' && Number.isFinite(body.estimatedMinutes)
        ? Math.max(10, Math.min(300, Math.round(body.estimatedMinutes)))
        : 45;

    if (!title) {
      sendJson(res, 400, { error: 'Task title is required.' });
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

    const prompt = [
      'Break this student study task into 3 to 5 calm, clear, small actionable steps.',
      `Task: ${title}`,
      `Subject: ${subject}`,
      `Total time estimate: about ${estimatedMinutes} minutes`,
      notes ? `Extra notes: ${notes}` : '',
      'Each step title should start with a simple action verb and take between 5 and 30 minutes.',
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'You help students break big tasks into small, manageable, stress-free study steps.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            tip: {
              type: 'string',
              description: 'One short, calming encouragement sentence for starting this task.',
            },
            steps: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: {
                    type: 'string',
                    description: 'Short clear action step (max 12 words).',
                  },
                  minutes: {
                    type: 'integer',
                    description: 'Estimated minutes for this step (5 to 45).',
                  },
                },
                required: ['title', 'minutes'],
              },
            },
          },
          required: ['tip', 'steps'],
        },
      },
    });

    const rawJson = interaction.output_text?.trim() || '{}';
    let parsed: {
      tip?: string;
      steps?: Array<{ title?: string; minutes?: number }>;
    };
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      sendJson(res, 502, {
        error: 'Could not create steps for this task. Please try again.',
      });
      return;
    }

    const steps = Array.isArray(parsed.steps)
      ? parsed.steps
          .slice(0, 6)
          .map((step) => ({
            title: sanitizeText(step?.title, 120),
            minutes:
              typeof step?.minutes === 'number' && Number.isFinite(step.minutes)
                ? Math.max(5, Math.min(60, Math.round(step.minutes)))
                : 15,
          }))
          .filter((step) => step.title.length > 0)
      : [];

    if (steps.length === 0) {
      sendJson(res, 502, {
        error: 'Could not create steps for this task. Please try again.',
      });
      return;
    }

    sendJson(res, 200, {
      tip: sanitizeText(parsed.tip, 220) || 'Start with just the first small step.',
      steps,
    });
  } catch (err) {
    console.error('Error in /api/helper/breakdown:', err);
    if (!res.headersSent) {
      const mapped = mapGeminiError(err);
      sendJson(res, mapped.status, { error: mapped.message });
    }
  }
}
