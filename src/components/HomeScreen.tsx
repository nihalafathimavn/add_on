import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  MessageCircleQuestion,
  Pause,
  Play,
  RotateCcw,
  Timer,
} from 'lucide-react';
import { HOME_HERO_IMAGE, type ScreenId, type StudyTask } from '../types';
import {
  formatClock,
  formatDueLabel,
  formatLongDate,
  formatMinutes,
  getGreeting,
  getTodayIso,
} from '../utils/dates';

interface HomeScreenProps {
  tasks: StudyTask[];
  isLoadingTasks: boolean;
  loadError: string;
  onRetryLoad: () => void;
  onToggleTask: (id: string) => void;
  onAddTask: () => void;
  onNavigate: (screen: ScreenId) => void;
  onAskAboutTask: (prompt: string) => void;
}

const PRIORITY_RANK = { high: 0, normal: 1, low: 2 };

export function HomeScreen({
  tasks,
  isLoadingTasks,
  loadError,
  onRetryLoad,
  onToggleTask,
  onAddTask,
  onNavigate,
  onAskAboutTask,
}: HomeScreenProps) {
  const [imageFailed, setImageFailed] = useState(false);

  // Calm inline focus timer state
  const [timerOpen, setTimerOpen] = useState(false);
  const [timerPresetMinutes, setTimerPresetMinutes] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerFinished, setTimerFinished] = useState(false);

  useEffect(() => {
    if (!timerRunning) return;
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          setTimerFinished(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [timerRunning]);

  const handleSelectPreset = (minutes: number) => {
    setTimerRunning(false);
    setTimerFinished(false);
    setTimerPresetMinutes(minutes);
    setSecondsLeft(minutes * 60);
  };

  const handleStartFocus = () => {
    setTimerOpen(true);
    setTimerFinished(false);
    if (secondsLeft === 0) {
      setSecondsLeft(timerPresetMinutes * 60);
    }
    setTimerRunning(true);
  };

  const today = getTodayIso();
  const greeting = getGreeting();
  const dateLabel = formatLongDate();

  const dueTodayOrOverdue = tasks.filter((t) => !t.completed && t.dueDate <= today);
  const completedToday = tasks.filter(
    (t) => t.completed && (t.dueDate === today || (t.completedAt && t.completedAt.startsWith(today)))
  );
  const totalTodayMinutesLeft = dueTodayOrOverdue.reduce((sum, t) => sum + t.estimatedMinutes, 0);

  const todayTotalCount = dueTodayOrOverdue.length + completedToday.length;
  const progressPercent =
    todayTotalCount > 0 ? Math.round((completedToday.length / todayTotalCount) * 100) : 0;

  const upcomingIncomplete = [...tasks]
    .filter((t) => !t.completed)
    .sort((a, b) => {
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    });

  const nextTask = upcomingIncomplete[0] ?? null;

  const todayPlanTasks = [...tasks]
    .filter((t) => t.dueDate <= today || (t.completed && t.completedAt?.startsWith(today)))
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    })
    .slice(0, 5);

  return (
    <div className="space-y-8 md:space-y-10">
      {/* Hero Split: Calm welcome + Next up anchor + Serene Study Desk Image */}
      <section className="grid items-stretch gap-6 lg:grid-cols-12">
        <div className="flex flex-col justify-between rounded-3xl border border-line bg-surface p-6 sm:p-8 lg:col-span-7 lg:p-10">
          <div>
            <p className="text-lg font-medium text-ink-muted">{dateLabel}</p>
            <h1 className="mt-2 text-[clamp(2rem,3.4vw,2.85rem)] font-bold leading-tight tracking-tight text-ink">
              {greeting}. One calm step at a time.
            </h1>

            {loadError ? (
              <div className="mt-8 border-t border-line pt-6" role="alert">
                <p className="text-base font-semibold text-alert-text">Could not load tasks</p>
                <p className="mt-2 text-lg text-ink-muted">{loadError}</p>
                <button
                  type="button"
                  onClick={onRetryLoad}
                  className="mt-4 min-h-[48px] cursor-pointer rounded-2xl border border-line-strong bg-surface-soft px-6 text-base font-semibold text-ink hover:border-calm-blue hover:text-calm-blue"
                >
                  Try Again
                </button>
              </div>
            ) : isLoadingTasks && tasks.length === 0 ? (
              <div className="mt-8 border-t border-line pt-6">
                <p className="text-base font-semibold text-calm-blue">Loading your tasks...</p>
                <div className="mt-3 h-7 w-3/4 animate-pulse rounded-xl bg-surface-soft" />
                <div className="mt-3 h-5 w-1/2 animate-pulse rounded-lg bg-surface-soft" />
              </div>
            ) : nextTask ? (
              <div className="mt-8 border-t border-line pt-6">
                <p className="text-base font-semibold text-calm-blue">Next up for you</p>
                <h2 className="mt-2 text-2xl font-bold leading-snug text-ink sm:text-[26px]">
                  {nextTask.title}
                </h2>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-lg text-ink-muted">
                  <span>{nextTask.subject}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      formatDueLabel(nextTask.dueDate).isOverdue
                        ? 'font-semibold text-alert-text'
                        : ''
                    }
                  >
                    {formatDueLabel(nextTask.dueDate).text}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{nextTask.estimatedMinutes} min</span>
                  {nextTask.priority === 'high' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-warn-text">High priority</span>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-8 border-t border-line pt-6">
                <p className="text-base font-semibold text-ok-text">All caught up</p>
                <h2 className="mt-2 text-2xl font-bold text-ink">
                  You have no unfinished tasks right now.
                </h2>
                <p className="mt-2 text-lg text-ink-muted">
                  Take a restful break, or add your next assignment whenever you are ready.
                </p>
              </div>
            )}
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3.5">
            {nextTask ? (
              <>
                <button
                  type="button"
                  onClick={() => onToggleTask(nextTask.id)}
                  className="inline-flex min-h-[56px] cursor-pointer items-center justify-center gap-2.5 whitespace-nowrap rounded-2xl bg-calm-blue px-7 text-lg font-semibold text-white transition-colors hover:bg-calm-blue-hover"
                >
                  <Check className="h-5 w-5" aria-hidden="true" />
                  <span>Mark Done</span>
                </button>
                <button
                  type="button"
                  onClick={handleStartFocus}
                  className="inline-flex min-h-[56px] cursor-pointer items-center justify-center gap-2.5 whitespace-nowrap rounded-2xl border border-line-strong bg-surface-soft px-7 text-lg font-semibold text-ink transition-colors hover:border-calm-blue hover:text-calm-blue"
                >
                  <Timer className="h-5 w-5" aria-hidden="true" />
                  <span>Start Focus Timer</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onAddTask}
                className="inline-flex min-h-[56px] cursor-pointer items-center justify-center gap-2.5 whitespace-nowrap rounded-2xl bg-calm-blue px-7 text-lg font-semibold text-white transition-colors hover:bg-calm-blue-hover"
              >
                <span>Add a Study Task</span>
              </button>
            )}
          </div>
        </div>

        {/* Calm Study Desk Photograph */}
        <div className="relative min-h-[240px] overflow-hidden rounded-3xl border border-line bg-surface-soft lg:col-span-5 lg:min-h-full">
          {!imageFailed ? (
            <img
              src={HOME_HERO_IMAGE}
              alt="Calm sunlit study desk with an open blue notebook and a warm mug"
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
              className="h-full w-full object-cover object-center"
            />
          ) : (
            <div className="flex h-full min-h-[240px] flex-col items-center justify-center bg-gradient-to-br from-surface-soft to-calm-blue-soft p-8 text-center">
              <BookOpen className="h-12 w-12 text-calm-blue" aria-hidden="true" />
              <p className="mt-4 text-xl font-semibold text-ink">A quiet space to focus</p>
              <p className="mt-1 text-base text-ink-muted">Your plan is ready when you are.</p>
            </div>
          )}
        </div>
      </section>

      {/* Expandable Calm Focus Timer Panel */}
      {timerOpen && (
        <section
          aria-label="Study focus timer"
          className="rounded-3xl border border-calm-blue/30 bg-surface p-6 sm:p-8"
        >
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-base font-semibold text-calm-blue">
                {timerFinished ? 'Session complete' : timerRunning ? 'Focusing quietly' : 'Focus timer ready'}
              </p>
              <p className="mt-1 font-display text-5xl font-bold tracking-tight text-ink tabular-nums sm:text-6xl">
                {formatClock(secondsLeft)}
              </p>
              {timerFinished && (
                <p className="mt-2 text-lg font-medium text-ok-text">
                  Nice work! Stand up, stretch, and take a 5-minute break.
                </p>
              )}
            </div>

            <div className="flex flex-col gap-4 sm:items-end">
              <div className="flex flex-wrap gap-2">
                {[
                  { label: '15 min', value: 15 },
                  { label: '25 min', value: 25 },
                  { label: '45 min', value: 45 },
                  { label: '5 min break', value: 5 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => handleSelectPreset(preset.value)}
                    className={`min-h-[46px] cursor-pointer whitespace-nowrap rounded-xl border px-4 text-base font-semibold tabular-nums transition-colors ${
                      timerPresetMinutes === preset.value
                        ? 'border-calm-blue bg-calm-blue-soft text-calm-blue'
                        : 'border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (timerFinished || secondsLeft === 0) {
                      setSecondsLeft(timerPresetMinutes * 60);
                      setTimerFinished(false);
                      setTimerRunning(true);
                    } else {
                      setTimerRunning((prev) => !prev);
                    }
                  }}
                  className="inline-flex min-h-[52px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-2xl bg-calm-blue px-7 text-lg font-semibold text-white transition-colors hover:bg-calm-blue-hover"
                >
                  {timerRunning ? (
                    <>
                      <Pause className="h-5 w-5" aria-hidden="true" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-5 w-5" aria-hidden="true" />
                      <span>{secondsLeft === timerPresetMinutes * 60 ? 'Start' : 'Resume'}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setTimerFinished(false);
                    setSecondsLeft(timerPresetMinutes * 60);
                  }}
                  className="inline-flex min-h-[52px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-2xl border border-line-strong bg-surface px-6 text-lg font-semibold text-ink transition-colors hover:bg-surface-soft"
                >
                  <RotateCcw className="h-5 w-5" aria-hidden="true" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setTimerOpen(false);
                  }}
                  className="min-h-[52px] cursor-pointer whitespace-nowrap rounded-2xl px-5 text-lg font-medium text-ink-muted transition-colors hover:bg-surface-soft hover:text-ink"
                >
                  Hide
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Full-Width 3-Column Summary Strip */}
      <section
        aria-label="Today's summary"
        className="grid gap-4 sm:grid-cols-3 sm:gap-6"
      >
        <div className="rounded-3xl border border-line bg-surface p-6">
          <p className="text-lg font-medium text-ink-muted">Left for today</p>
          <p className="mt-2 font-display text-4xl font-bold text-ink tabular-nums">
            {dueTodayOrOverdue.length} {dueTodayOrOverdue.length === 1 ? 'task' : 'tasks'}
          </p>
        </div>

        <div className="rounded-3xl border border-line bg-surface p-6">
          <p className="text-lg font-medium text-ink-muted">Done today</p>
          <p className="mt-2 font-display text-4xl font-bold text-ok-text tabular-nums">
            {completedToday.length} {completedToday.length === 1 ? 'task' : 'tasks'}
          </p>
        </div>

        <div className="rounded-3xl border border-line bg-surface p-6">
          <p className="text-lg font-medium text-ink-muted">Time planned today</p>
          <p className="mt-2 font-display text-4xl font-bold text-ink tabular-nums">
            {formatMinutes(totalTodayMinutesLeft)}
          </p>
        </div>
      </section>

      {/* Today's Study Plan + Calm Helper Callout */}
      <section className="grid items-start gap-6 lg:grid-cols-12">
        <div className="rounded-3xl border border-line bg-surface p-6 sm:p-8 lg:col-span-8">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <h2 className="text-2xl font-bold text-ink sm:text-[28px]">
              Today&apos;s Study Plan
            </h2>
            <p className="text-lg font-medium text-ink-muted tabular-nums">
              {progressPercent}% complete
            </p>
          </div>

          {/* Calm progress bar */}
          <div
            className="mt-4 h-3 w-full overflow-hidden rounded-full bg-calm-blue-soft"
            role="progressbar"
            aria-valuenow={progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Today's study progress"
          >
            <div
              className="h-full rounded-full bg-calm-blue transition-transform duration-300"
              style={{
                width: '100%',
                transform: `scaleX(${progressPercent / 100})`,
                transformOrigin: 'left',
              }}
            />
          </div>

          {isLoadingTasks && tasks.length === 0 ? (
            <div className="divide-y divide-line py-4" aria-label="Loading today's tasks">
              {[1, 2].map((row) => (
                <div key={row} className="flex items-start gap-4 py-4">
                  <div className="h-12 w-12 shrink-0 animate-pulse rounded-2xl bg-surface-soft" />
                  <div className="flex-1 space-y-2.5 pt-1">
                    <div className="h-6 w-2/3 animate-pulse rounded-xl bg-surface-soft" />
                    <div className="h-4 w-1/3 animate-pulse rounded-lg bg-surface-soft" />
                  </div>
                </div>
              ))}
            </div>
          ) : todayPlanTasks.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-xl font-semibold text-ink">
                {upcomingIncomplete.length > 0
                  ? 'Nothing due today'
                  : 'Nothing scheduled for today yet'}
              </p>
              <p className="mt-2 text-lg text-ink-muted">
                {upcomingIncomplete.length > 0
                  ? `You have ${upcomingIncomplete.length} upcoming ${upcomingIncomplete.length === 1 ? 'task' : 'tasks'} ready whenever you want to get ahead.`
                  : 'Add a study task to build a simple plan for your day.'}
              </p>
              <button
                type="button"
                onClick={upcomingIncomplete.length > 0 ? () => onNavigate('tasks') : onAddTask}
                className="mt-6 min-h-[54px] cursor-pointer rounded-2xl bg-calm-blue px-7 text-lg font-semibold text-white transition-colors hover:bg-calm-blue-hover"
              >
                {upcomingIncomplete.length > 0 ? 'View Upcoming Tasks' : 'Add First Task'}
              </button>
            </div>
          ) : (
            <ul className="mt-6 divide-y divide-line">
              {todayPlanTasks.map((task) => {
                const due = formatDueLabel(task.dueDate);
                return (
                  <li key={task.id} className="flex items-start gap-4 py-5 first:pt-2 last:pb-2">
                    <button
                      type="button"
                      onClick={() => onToggleTask(task.id)}
                      aria-label={task.completed ? `Mark "${task.title}" as not done` : `Mark "${task.title}" as done`}
                      aria-pressed={task.completed}
                      className="flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-2xl transition-colors hover:bg-surface-soft"
                    >
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-xl border-2 transition-colors ${
                          task.completed
                            ? 'border-ok-text bg-ok-text text-white'
                            : 'border-line-strong bg-surface text-transparent hover:border-calm-blue'
                        }`}
                      >
                        <Check className="h-5 w-5" strokeWidth={3} aria-hidden="true" />
                      </span>
                    </button>

                    <div className="min-w-0 flex-1 pt-1">
                      <p
                        className={`text-xl font-semibold leading-snug ${
                          task.completed ? 'text-ink-subtle line-through' : 'text-ink'
                        }`}
                      >
                        {task.title}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-base text-ink-muted">
                        <span>{task.subject}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            !task.completed && due.isOverdue ? 'font-semibold text-alert-text' : ''
                          }
                        >
                          {task.completed ? 'Completed' : due.text}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{task.estimatedMinutes} min</span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-6 border-t border-line pt-6">
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="inline-flex min-h-[54px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-2xl border border-line-strong bg-surface px-7 text-lg font-semibold text-ink transition-colors hover:bg-surface-soft"
            >
              <span>See All My Tasks</span>
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Side action card: Ask the Helper */}
        <div className="rounded-3xl border border-line bg-surface-soft p-6 sm:p-8 lg:col-span-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface text-calm-blue">
            <MessageCircleQuestion className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="mt-5 text-2xl font-bold text-ink">
            Need help staying on track?
          </h2>
          <p className="mt-3 text-lg leading-relaxed text-ink-muted">
            Ask the Helper to put your tasks in the best order, break down something big, or explain a tricky topic simply.
          </p>

          <div className="mt-6 space-y-3">
            <button
              type="button"
              onClick={() => onAskAboutTask('Please suggest a calm study order for my tasks today, with short breaks.')}
              className="min-h-[54px] w-full cursor-pointer rounded-2xl bg-calm-blue px-6 text-lg font-semibold text-white transition-colors hover:bg-calm-blue-hover"
            >
              Ask the Helper
            </button>
            <button
              type="button"
              onClick={() => onNavigate('helper')}
              className="min-h-[52px] w-full cursor-pointer rounded-2xl border border-line-strong bg-surface px-6 text-lg font-semibold text-ink transition-colors hover:border-calm-blue hover:text-calm-blue"
            >
              Open Study Chat
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
