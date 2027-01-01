import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BookOpen, Loader2, RotateCcw, Send } from 'lucide-react';
import { HELPER_GUIDE_IMAGE, type ChatMessage, type StudyTask } from '../types';
import { formatLongDate } from '../utils/dates';
import { parseJsonResponse } from '../utils/api';
import { createId } from '../utils/storage';

interface HelperScreenProps {
  tasks: StudyTask[];
  messages: ChatMessage[];
  pendingPrompt: string | null;
  onConsumePendingPrompt: () => void;
  onMessagesChange: (messages: ChatMessage[]) => void;
}

const QUICK_PROMPTS = [
  'Suggest a calm study order for my tasks today.',
  'Break down my hardest task into small steps.',
  'Help me focus for the next 30 minutes.',
  'Build a 2-hour study plan with short breaks.',
];

/** Safely renders inline **bold** segments without using raw HTML injection. */
function renderInlineText(line: string) {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

/** Safely renders plain text paragraphs and simple bulleted/numbered lists as JSX. */
function FormattedReply({ text }: { text: string }) {
  const lines = text.split('\n');
  const blocks: Array<
    | { type: 'paragraph'; content: string }
    | { type: 'ul'; items: string[] }
    | { type: 'ol'; items: string[] }
  > = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/^[-*•]\s+/.test(line)) {
      const item = line.replace(/^[-*•]\s+/, '');
      const last = blocks[blocks.length - 1];
      if (last && last.type === 'ul') {
        last.items.push(item);
      } else {
        blocks.push({ type: 'ul', items: [item] });
      }
      continue;
    }

    if (/^\d+[.)]\s+/.test(line)) {
      const item = line.replace(/^\d+[.)]\s+/, '');
      const last = blocks[blocks.length - 1];
      if (last && last.type === 'ol') {
        last.items.push(item);
      } else {
        blocks.push({ type: 'ol', items: [item] });
      }
      continue;
    }

    blocks.push({ type: 'paragraph', content: line });
  }

  return (
    <div className="space-y-3 text-lg leading-relaxed text-ink">
      {blocks.map((block, index) => {
        if (block.type === 'ul') {
          return (
            <ul key={index} className="list-disc space-y-2 pl-6 marker:text-calm-blue">
              {block.items.map((item, i) => (
                <li key={i}>{renderInlineText(item)}</li>
              ))}
            </ul>
          );
        }
        if (block.type === 'ol') {
          return (
            <ol key={index} className="list-decimal space-y-2 pl-6 marker:font-semibold marker:text-calm-blue">
              {block.items.map((item, i) => (
                <li key={i}>{renderInlineText(item)}</li>
              ))}
            </ol>
          );
        }
        return <p key={index}>{renderInlineText(block.content)}</p>;
      })}
    </div>
  );
}

export function HelperScreen({
  tasks,
  messages,
  pendingPrompt,
  onConsumePendingPrompt,
  onMessagesChange,
}: HelperScreenProps) {
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastFailedPrompt, setLastFailedPrompt] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const openTaskCount = tasks.filter((t) => !t.completed).length;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isLoading]);

  const sendQuestion = async (rawPrompt: string) => {
    const prompt = rawPrompt.trim();
    if (!prompt || isLoading) return;

    setError('');
    setLastFailedPrompt('');
    setInput('');

    const userMessage: ChatMessage = {
      id: createId('msg'),
      role: 'user',
      text: prompt,
      createdAt: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMessage];
    onMessagesChange(nextHistory);
    setIsLoading(true);

    try {
      const response = await fetch('/api/helper', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: prompt,
          todayLabel: formatLongDate(),
          tasks: tasks.map((t) => ({
            title: t.title,
            subject: t.subject,
            dueDate: t.dueDate,
            estimatedMinutes: t.estimatedMinutes,
            priority: t.priority,
            completed: t.completed,
          })),
          history: messages.slice(-8).map((m) => ({
            role: m.role,
            text: m.text,
          })),
        }),
      });

      const data = await parseJsonResponse<{ reply?: string }>(
        response,
        'Could not reach the study helper.'
      );
      if (!data.reply) {
        throw new Error('The helper returned an empty answer. Please try again.');
      }

      const replyMessage: ChatMessage = {
        id: createId('msg'),
        role: 'assistant',
        text: data.reply,
        createdAt: new Date().toISOString(),
      };

      onMessagesChange([...nextHistory, replyMessage]);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Could not reach the study helper. Please try again.';
      setError(message);
      setLastFailedPrompt(prompt);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (pendingPrompt && !isLoading) {
      const promptToSend = pendingPrompt;
      onConsumePendingPrompt();
      void sendQuestion(promptToSend);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  return (
    <div className="space-y-6">
      {/* Calm Header Intro */}
      <section className="flex flex-col gap-5 rounded-3xl border border-line bg-surface p-6 sm:flex-row sm:items-center sm:p-8">
        <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-line bg-surface-soft sm:h-28 sm:w-28">
          {!imageFailed ? (
            <img
              src={HELPER_GUIDE_IMAGE}
              alt="Open study notebook with a blue ribbon bookmark"
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <BookOpen className="h-10 w-10 text-calm-blue" aria-hidden="true" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <h1 className="text-[clamp(1.9rem,3vw,2.6rem)] font-bold leading-tight tracking-tight text-ink">
            Ask the Helper
          </h1>
          <p className="mt-2 max-w-2xl text-lg leading-relaxed text-ink-muted">
            Ask about your homework, study order, or focus. The helper can see your{' '}
            <span className="font-semibold text-ink tabular-nums">{openTaskCount}</span>{' '}
            unfinished {openTaskCount === 1 ? 'task' : 'tasks'} so its advice fits your real day.
          </p>
        </div>

        {messages.length > 0 && (
          <div className="shrink-0">
            {confirmClear ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onMessagesChange([]);
                    setError('');
                    setConfirmClear(false);
                  }}
                  className="min-h-[46px] cursor-pointer whitespace-nowrap rounded-xl bg-alert-text px-4 text-base font-semibold text-white"
                >
                  Clear Chat
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[46px] cursor-pointer whitespace-nowrap rounded-xl border border-line-strong bg-surface px-4 text-base font-semibold text-ink"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border border-line-strong bg-surface px-5 text-base font-semibold text-ink-muted transition-colors hover:bg-surface-soft hover:text-ink"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Start Fresh</span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* Conversation Container */}
      <section className="rounded-3xl border border-line bg-surface p-5 sm:p-8">
        {messages.length === 0 ? (
          <div className="py-4">
            <p className="text-xl font-semibold text-ink">Try one of these to get started</p>
            <div className="mt-5 grid gap-3.5 sm:grid-cols-2">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendQuestion(prompt)}
                  disabled={isLoading}
                  className="min-h-[68px] cursor-pointer rounded-2xl border border-line-strong bg-surface-soft px-6 py-4 text-left text-lg font-semibold leading-snug text-ink transition-colors hover:border-calm-blue hover:bg-calm-blue-soft hover:text-calm-blue disabled:opacity-60"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-6" aria-live="polite">
            {messages.map((message) => {
              const isUser = message.role === 'user';
              return (
                <div
                  key={message.id}
                  className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-3xl rounded-3xl px-6 py-5 ${
                      isUser
                        ? 'bg-calm-blue text-white'
                        : 'border border-line bg-surface-soft text-ink'
                    }`}
                  >
                    <p
                      className={`mb-1.5 text-sm font-semibold ${
                        isUser ? 'text-white/80' : 'text-calm-blue'
                      }`}
                    >
                      {isUser ? 'You' : 'BlueDesk Helper'}
                    </p>
                    {isUser ? (
                      <p className="text-lg leading-relaxed text-white">{message.text}</p>
                    ) : (
                      <FormattedReply text={message.text} />
                    )}
                  </div>
                </div>
              );
            })}

            {isLoading && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-3 rounded-3xl border border-line bg-surface-soft px-6 py-5 text-lg font-medium text-ink-muted">
                  <Loader2 className="h-5 w-5 animate-spin text-calm-blue" aria-hidden="true" />
                  <span>Thinking through a helpful plan...</span>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex flex-col gap-3 rounded-2xl border border-alert-text/20 bg-alert-bg px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <p className="text-lg font-medium text-alert-text">{error}</p>
                {lastFailedPrompt && (
                  <button
                    type="button"
                    onClick={() => void sendQuestion(lastFailedPrompt)}
                    className="min-h-[46px] shrink-0 cursor-pointer whitespace-nowrap rounded-xl bg-calm-blue px-5 text-base font-semibold text-white hover:bg-calm-blue-hover"
                  >
                    Try Again
                  </button>
                )}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        )}

        {/* Large Question Input Form */}
        <form onSubmit={handleSubmit} className="mt-8 border-t border-line pt-6">
          <label htmlFor="helper-question-input" className="mb-2.5 block text-lg font-semibold text-ink">
            What would you like help with?
          </label>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <textarea
              id="helper-question-input"
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendQuestion(input);
                }
              }}
              maxLength={1500}
              placeholder="Example: I have 1 hour tonight. What should I study first?"
              disabled={isLoading}
              className="min-h-[64px] flex-1 resize-none rounded-2xl border border-line-strong bg-surface px-5 py-3.5 text-lg text-ink placeholder:text-ink-subtle focus:border-calm-blue disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="inline-flex min-h-[64px] shrink-0 cursor-pointer items-center justify-center gap-2.5 whitespace-nowrap rounded-2xl bg-calm-blue px-8 text-lg font-semibold text-white transition-colors hover:bg-calm-blue-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-5 w-5" aria-hidden="true" />
              <span>Send</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
