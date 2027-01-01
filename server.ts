import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Supabase configuration: reads from environment secrets first, with the user's
// provided publishable (anon-scoped) REST config used only server-side.
const SUPABASE_URL = (process.env.SUPABASE_URL || 'https://bmnjcbxzvefjxvkqinrp.supabase.co').replace(/\/+$/, '');
const SUPABASE_API_KEY = process.env.SUPABASE_API_KEY || 'sb_publishable_QdwSmRD8resgbU2Kb69_2Q_kY3RHPWm';
const SUPABASE_USER_ID = process.env.SUPABASE_USER_ID || '47f2e228-b204-409a-a3fa-4d89ad778aaf';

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

interface IncomingTask {
  title?: unknown;
  subject?: unknown;
  dueDate?: unknown;
  estimatedMinutes?: unknown;
  priority?: unknown;
  completed?: unknown;
  notes?: unknown;
}

interface IncomingHistoryItem {
  role?: unknown;
  text?: unknown;
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function getSafeSupabaseBaseUrl(): string | null {
  try {
    const parsed = new URL(SUPABASE_URL);
    if (parsed.protocol !== 'https:') return null;
    if (!parsed.hostname.endsWith('.supabase.co')) return null;
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/tasks', async (_req: Request, res: Response) => {
    const baseUrl = getSafeSupabaseBaseUrl();
    if (!baseUrl || !SUPABASE_API_KEY) {
      res.status(503).json({
        error: 'Task storage is not configured. Please check your Supabase settings.',
      });
      return;
    }

    try {
      const response = await fetch(`${baseUrl}/rest/v1/study_tasks?select=*`, {
        method: 'GET',
        headers: {
          apikey: SUPABASE_API_KEY,
        },
      });

      if (!response.ok) {
        console.error('Supabase GET study_tasks failed with status:', response.status);
        res.status(502).json({
          error: 'Could not load your tasks from the database right now. Please try again.',
        });
        return;
      }

      const data = await response.json();
      const tasks = Array.isArray(data)
        ? data.map((row) => mapSupabaseRowToTask(row as SupabaseStudyTaskRow))
        : [];

      res.json({ tasks });
    } catch (err) {
      console.error('Error in GET /api/tasks:', err);
      res.status(502).json({
        error: 'Could not reach your task database. Please check your connection and try again.',
      });
    }
  });

  app.post('/api/tasks', async (req: Request, res: Response) => {
    const baseUrl = getSafeSupabaseBaseUrl();
    if (!baseUrl || !SUPABASE_API_KEY || !SUPABASE_USER_ID) {
      res.status(503).json({
        error: 'Task storage is not configured. Please check your Supabase settings.',
      });
      return;
    }

    const title = sanitizeText(req.body?.title, 140);
    if (!title) {
      res.status(400).json({ error: 'Please write a name for your study task.' });
      return;
    }

    const subject = sanitizeText(req.body?.subject, 50) || 'General';
    const rawDueDate = sanitizeText(req.body?.dueDate ?? req.body?.due_date, 20);
    if (!ISO_DATE_PATTERN.test(rawDueDate)) {
      res.status(400).json({ error: 'Please pick a valid due date.' });
      return;
    }

    const rawDuration = Number(req.body?.estimatedMinutes ?? req.body?.duration_minutes ?? 30);
    const durationMinutes = Number.isFinite(rawDuration)
      ? Math.max(5, Math.min(480, Math.round(rawDuration)))
      : 30;

    const payload = {
      user_id: SUPABASE_USER_ID,
      title,
      subject,
      due_date: rawDueDate,
      duration_minutes: durationMinutes,
      priority: normalizePriorityToDb(req.body?.priority),
      completed: req.body?.completed === true,
    };

    try {
      const response = await fetch(`${baseUrl}/rest/v1/study_tasks`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_API_KEY,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        console.error('Supabase POST study_tasks failed with status:', response.status);
        res.status(502).json({
          error: 'Could not save your task to the database right now. Please try again.',
        });
        return;
      }

      const created = await response.json();
      const row = Array.isArray(created) ? created[0] : created;
      if (!row || typeof row !== 'object' || !('id' in row)) {
        res.status(502).json({
          error: 'The database saved the request but returned an unexpected response.',
        });
        return;
      }

      res.status(201).json({ task: mapSupabaseRowToTask(row as SupabaseStudyTaskRow) });
    } catch (err) {
      console.error('Error in POST /api/tasks:', err);
      res.status(502).json({
        error: 'Could not reach your task database to save this task. Please try again.',
      });
    }
  });

  app.post('/api/helper', async (req: Request, res: Response) => {
    try {
      const question = sanitizeText(req.body?.question, 1500);
      if (!question) {
        res.status(400).json({ error: 'Please type a question before sending.' });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error:
            'The study helper is not configured yet. Please add your API key in Settings > Secrets.',
        });
        return;
      }

      const todayLabel = sanitizeText(req.body?.todayLabel, 60) || 'Today';
      const tasksContext = formatTasksForContext(req.body?.tasks);

      const historyRaw = Array.isArray(req.body?.history) ? req.body.history : [];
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
        res.status(502).json({
          error: 'The helper returned an empty answer. Please try rephrasing your question.',
        });
        return;
      }

      res.json({ reply });
    } catch (err) {
      console.error('Error in POST /api/helper:', err);
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/helper/breakdown', async (req: Request, res: Response) => {
    try {
      const title = sanitizeText(req.body?.title, 140);
      const subject = sanitizeText(req.body?.subject, 60) || 'General';
      const notes = sanitizeText(req.body?.notes, 400);
      const estimatedMinutes =
        typeof req.body?.estimatedMinutes === 'number' && Number.isFinite(req.body.estimatedMinutes)
          ? Math.max(10, Math.min(300, Math.round(req.body.estimatedMinutes)))
          : 45;

      if (!title) {
        res.status(400).json({ error: 'Task title is required.' });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error:
            'The study helper is not configured yet. Please add your API key in Settings > Secrets.',
        });
        return;
      }

      const prompt = [
        `Break this student study task into 3 to 5 calm, clear, small actionable steps.`,
        `Task: ${title}`,
        `Subject: ${subject}`,
        `Total time estimate: about ${estimatedMinutes} minutes`,
        notes ? `Extra notes: ${notes}` : '',
        `Each step title should start with a simple action verb and take between 5 and 30 minutes.`,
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
      const parsed = JSON.parse(rawJson) as {
        tip?: string;
        steps?: Array<{ title?: string; minutes?: number }>;
      };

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
        res.status(502).json({ error: 'Could not create steps for this task. Please try again.' });
        return;
      }

      res.json({
        tip: sanitizeText(parsed.tip, 220) || 'Start with just the first small step.',
        steps,
      });
    } catch (err) {
      console.error('Error in POST /api/helper/breakdown:', err);
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  if (isProduction) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BlueDesk server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
