import type { IncomingMessage, ServerResponse } from 'node:http';

const MAX_BODY_BYTES = 1024 * 1024;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

interface RequestLike extends IncomingMessage {
  body?: unknown;
}

interface SupabaseStudyTaskRow {
  id: string;
  user_id?: string;
  title?: string;
  subject?: string;
  due_date?: string;
  duration_minutes?: number;
  priority?: string;
  completed?: boolean;
  completed_at?: string | null;
  created_at?: string;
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

function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || 'https://bmnjcbxzvefjxvkqinrp.supabase.co').replace(/\/+$/, '');
  const apiKey = process.env.SUPABASE_API_KEY || 'sb_publishable_QdwSmRD8resgbU2Kb69_2Q_kY3RHPWm';
  const userId = process.env.SUPABASE_USER_ID || '47f2e228-b204-409a-a3fa-4d89ad778aaf';

  let baseUrl: string | null = null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' && parsed.hostname.endsWith('.supabase.co')) {
      baseUrl = `${parsed.protocol}//${parsed.host}`;
    }
  } catch {
    baseUrl = null;
  }

  return { baseUrl, apiKey, userId };
}

function normalizePriorityFromDb(value: unknown): 'high' | 'normal' | 'low' {
  const lower = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (lower === 'high') return 'high';
  if (lower === 'low') return 'low';
  return 'normal';
}

function normalizePriorityToDb(value: unknown): 'High' | 'Normal' | 'Low' {
  const lower = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (lower === 'high') return 'High';
  if (lower === 'low') return 'Low';
  return 'Normal';
}

function mapSupabaseRowToTask(row: SupabaseStudyTaskRow) {
  return {
    id: String(row.id),
    title: sanitizeText(row.title, 140) || 'Untitled task',
    subject: sanitizeText(row.subject, 50) || 'General',
    dueDate:
      typeof row.due_date === 'string' && ISO_DATE_PATTERN.test(row.due_date)
        ? row.due_date
        : new Date().toISOString().slice(0, 10),
    estimatedMinutes:
      typeof row.duration_minutes === 'number' && Number.isFinite(row.duration_minutes)
        ? Math.max(5, Math.min(480, Math.round(row.duration_minutes)))
        : 30,
    priority: normalizePriorityFromDb(row.priority),
    completed: row.completed === true,
    completedAt: typeof row.completed_at === 'string' ? row.completed_at : undefined,
    createdAt: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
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
      const err = new Error('PAYLOAD_TOO_LARGE');
      throw err;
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

async function safeParseUpstreamJson(response: globalThis.Response): Promise<unknown> {
  const text = await response.text();
  if (!text.trim()) return null;
  return JSON.parse(text);
}

export default async function handler(req: RequestLike, res: ServerResponse) {
  try {
    const method = (req.method || 'GET').toUpperCase();
    const { baseUrl, apiKey, userId } = getSupabaseConfig();

    if (method === 'GET') {
      if (!baseUrl || !apiKey) {
        sendJson(res, 503, {
          error: 'Task storage is not configured. Please check your Supabase settings.',
        });
        return;
      }

      const response = await fetch(`${baseUrl}/rest/v1/study_tasks?select=*`, {
        method: 'GET',
        headers: {
          apikey: apiKey,
        },
      });

      if (!response.ok) {
        console.error('Supabase GET study_tasks failed with status:', response.status);
        sendJson(res, 502, {
          error: 'Could not load your tasks from the database right now. Please try again.',
        });
        return;
      }

      const data = await safeParseUpstreamJson(response);
      const tasks = Array.isArray(data)
        ? data.map((row) => mapSupabaseRowToTask(row as SupabaseStudyTaskRow))
        : [];

      sendJson(res, 200, { tasks });
      return;
    }

    if (method === 'POST') {
      if (!baseUrl || !apiKey || !userId) {
        sendJson(res, 503, {
          error: 'Task storage is not configured. Please check your Supabase settings.',
        });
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
      if (!title) {
        sendJson(res, 400, { error: 'Please write a name for your study task.' });
        return;
      }

      const subject = sanitizeText(body.subject, 50) || 'General';
      const rawDueDate = sanitizeText(body.dueDate ?? body.due_date, 20);
      if (!ISO_DATE_PATTERN.test(rawDueDate)) {
        sendJson(res, 400, { error: 'Please pick a valid due date.' });
        return;
      }

      const rawDuration = Number(body.estimatedMinutes ?? body.duration_minutes ?? 30);
      const durationMinutes = Number.isFinite(rawDuration)
        ? Math.max(5, Math.min(480, Math.round(rawDuration)))
        : 30;

      const payload = {
        user_id: userId,
        title,
        subject,
        due_date: rawDueDate,
        duration_minutes: durationMinutes,
        priority: normalizePriorityToDb(body.priority),
        completed: body.completed === true,
      };

      const response = await fetch(`${baseUrl}/rest/v1/study_tasks`, {
        method: 'POST',
        headers: {
          apikey: apiKey,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        console.error('Supabase POST study_tasks failed with status:', response.status);
        sendJson(res, 502, {
          error: 'Could not save your task to the database right now. Please try again.',
        });
        return;
      }

      const created = await safeParseUpstreamJson(response);
      const row = Array.isArray(created) ? created[0] : created;
      if (!row || typeof row !== 'object' || !('id' in row)) {
        sendJson(res, 502, {
          error: 'The database saved the request but returned an unexpected response.',
        });
        return;
      }

      sendJson(res, 201, { task: mapSupabaseRowToTask(row as SupabaseStudyTaskRow) });
      return;
    }

    sendJson(
      res,
      405,
      { error: `Method ${method} is not allowed on /api/tasks.` },
      { Allow: 'GET, POST' }
    );
  } catch (err) {
    console.error('Unhandled error in /api/tasks:', err);
    if (!res.headersSent) {
      sendJson(res, 502, {
        error: 'Could not reach your task database. Please check your connection and try again.',
      });
    }
  }
}
