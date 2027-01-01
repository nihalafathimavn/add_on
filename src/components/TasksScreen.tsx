import { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ListChecks,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { type StudyTask, type SubStep, type TaskFilter } from '../types';
import { formatDueLabel, getTodayIso } from '../utils/dates';
import { parseJsonResponse } from '../utils/api';
import { createId } from '../utils/storage';

interface TasksScreenProps {
  tasks: StudyTask[];
  isLoadingTasks: boolean;
  loadError: string;
  onRetryLoad: () => void;
  onToggleTask: (id: string) => void;
  onAddTask: () => void;
  onEditTask: (task: StudyTask) => void;
  onDeleteTask: (id: string) => void;
  onUpdateSubSteps: (taskId: string, subSteps: SubStep[]) => void;
  onClearCompleted: () => void;
}

const PRIORITY_RANK = { high: 0, normal: 1, low: 2 };

const FILTER_TABS: Array<{ id: TaskFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'today', label: 'Today' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'completed', label: 'Completed' },
];

export function TasksScreen({
  tasks,
  isLoadingTasks,
  loadError,
  onRetryLoad,
  onToggleTask,
  onAddTask,
  onEditTask,
  onDeleteTask,
  onUpdateSubSteps,
  onClearCompleted,
}: TasksScreenProps) {
  const [filter, setFilter] = useState<TaskFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearCompleted, setConfirmClearCompleted] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [breakdownLoadingId, setBreakdownLoadingId] = useState<string | null>(null);
  const [breakdownErrors, setBreakdownErrors] = useState<Record<string, string>>({});
  const [breakdownTips, setBreakdownTips] = useState<Record<string, string>>({});

  const today = getTodayIso();

  const counts = {
    all: tasks.length,
    today: tasks.filter((t) => !t.completed && t.dueDate <= today).length,
    upcoming: tasks.filter((t) => !t.completed && t.dueDate > today).length,
    completed: tasks.filter((t) => t.completed).length,
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredTasks = [...tasks]
    .filter((task) => {
      if (filter === 'today') return !task.completed && task.dueDate <= today;
      if (filter === 'upcoming') return !task.completed && task.dueDate > today;
      if (filter === 'completed') return task.completed;
      return true;
    })
    .filter((task) => {
      if (!normalizedQuery) return true;
      return (
        task.title.toLowerCase().includes(normalizedQuery) ||
        task.subject.toLowerCase().includes(normalizedQuery) ||
        (task.notes ?? '').toLowerCase().includes(normalizedQuery)
      );
    })
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    });

  const handleBreakdownTask = async (task: StudyTask) => {
    setBreakdownLoadingId(task.id);
    setBreakdownErrors((prev) => ({ ...prev, [task.id]: '' }));
    setExpandedIds((prev) => ({ ...prev, [task.id]: true }));

    try {
      const response = await fetch('/api/helper/breakdown', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: task.title,
          subject: task.subject,
          notes: task.notes ?? '',
          estimatedMinutes: task.estimatedMinutes,
        }),
      });

      const data = await parseJsonResponse<{
        tip?: string;
        steps?: Array<{ title: string; minutes: number }>;
      }>(response, 'Could not break down this task right now.');

      const newSteps: SubStep[] = Array.isArray(data.steps)
        ? data.steps.map((s: { title: string; minutes: number }) => ({
            id: createId('step'),
            title: s.title,
            minutes: s.minutes,
            done: false,
          }))
        : [];

      onUpdateSubSteps(task.id, newSteps);
      const tipText = typeof data.tip === 'string' ? data.tip.trim() : '';
      if (tipText) {
        setBreakdownTips((prev) => ({ ...prev, [task.id]: tipText }));
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Something went wrong. Please try again.';
      setBreakdownErrors((prev) => ({ ...prev, [task.id]: message }));
    } finally {
      setBreakdownLoadingId(null);
    }
  };

  const handleToggleSubStep = (task: StudyTask, stepId: string) => {
    const updated = (task.subSteps ?? []).map((step) =>
      step.id === stepId ? { ...step, done: !step.done } : step
    );
    onUpdateSubSteps(task.id, updated);
  };

  return (
    <div className="space-y-8">
      {/* Page Heading */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[clamp(2rem,3.4vw,2.75rem)] font-bold leading-tight tracking-tight text-ink">
            My Tasks
          </h1>
          <p className="mt-2 text-lg text-ink-muted">
            Check off work as you finish it, or break a big task into small easy steps.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onRetryLoad}
            disabled={isLoadingTasks}
            className="inline-flex min-h-[56px] shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-2xl border border-line-strong bg-surface px-6 text-lg font-semibold text-ink transition-colors hover:bg-surface-soft disabled:cursor-wait disabled:opacity-70"
          >
            <RefreshCw
              className={`h-5 w-5 ${isLoadingTasks ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={onAddTask}
            className="inline-flex min-h-[56px] shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-calm-blue px-7 text-lg font-semibold text-white transition-colors hover:bg-calm-blue-hover"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
            <span>Add New Task</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-alert-text/20 bg-alert-bg px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-lg font-medium text-alert-text">{loadError}</p>
          <button
            type="button"
            onClick={onRetryLoad}
            className="min-h-[46px] shrink-0 cursor-pointer whitespace-nowrap rounded-xl bg-calm-blue px-5 text-base font-semibold text-white hover:bg-calm-blue-hover"
          >
            Try Again
          </button>
        </div>
      )}

      {/* Controls: Search + Segmented Filter Tabs */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="tablist"
          aria-label="Filter tasks"
          className="inline-flex flex-wrap gap-1.5 rounded-2xl border border-line bg-surface-soft p-1.5"
        >
          {FILTER_TABS.map((tab) => {
            const isActive = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setFilter(tab.id)}
                className={`min-h-[48px] cursor-pointer whitespace-nowrap rounded-xl px-5 text-base font-semibold transition-colors sm:text-lg ${
                  isActive
                    ? 'bg-surface text-calm-blue shadow-sm'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {tab.label}{' '}
                <span className="ml-1 font-medium text-ink-subtle tabular-nums">
                  {counts[tab.id]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:max-w-sm">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-subtle"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search tasks or subjects"
            aria-label="Search tasks or subjects"
            className="min-h-[54px] w-full rounded-2xl border border-line-strong bg-surface pl-12 pr-10 text-lg text-ink placeholder:text-ink-subtle focus:border-calm-blue"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-xl text-ink-muted hover:bg-surface-soft hover:text-ink"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Clear completed inline action when viewing completed */}
      {filter === 'completed' && counts.completed > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface-soft px-6 py-4">
          <p className="text-lg text-ink">
            You have finished <span className="font-semibold tabular-nums">{counts.completed}</span>{' '}
            {counts.completed === 1 ? 'task' : 'tasks'}.
          </p>
          {confirmClearCompleted ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-base font-medium text-ink">Remove finished tasks?</span>
              <button
                type="button"
                onClick={() => {
                  onClearCompleted();
                  setConfirmClearCompleted(false);
                }}
                className="min-h-[46px] cursor-pointer rounded-xl bg-alert-text px-5 text-base font-semibold text-white transition-opacity hover:opacity-90"
              >
                Yes, Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearCompleted(false)}
                className="min-h-[46px] cursor-pointer rounded-xl border border-line-strong bg-surface px-5 text-base font-semibold text-ink hover:bg-surface-hover"
              >
                Keep Them
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClearCompleted(true)}
              className="min-h-[46px] cursor-pointer whitespace-nowrap rounded-xl border border-line-strong bg-surface px-5 text-base font-semibold text-ink transition-colors hover:bg-surface-hover"
            >
              Clear Finished Tasks
            </button>
          )}
        </div>
      )}

      {/* Flat single-elevation Task List */}
      <section className="rounded-3xl border border-line bg-surface px-5 py-2 sm:px-8 sm:py-4">
        {isLoadingTasks && tasks.length === 0 ? (
          <div className="divide-y divide-line py-2" aria-label="Loading tasks">
            {[1, 2, 3].map((row) => (
              <div key={row} className="flex items-start gap-4 py-6">
                <div className="h-12 w-12 shrink-0 animate-pulse rounded-2xl bg-surface-soft" />
                <div className="flex-1 space-y-3 pt-1">
                  <div className="h-6 w-2/3 animate-pulse rounded-xl bg-surface-soft" />
                  <div className="h-4 w-1/3 animate-pulse rounded-lg bg-surface-soft" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-2xl font-bold text-ink">
              {searchQuery
                ? 'No tasks match your search'
                : filter === 'completed'
                  ? 'No completed tasks yet'
                  : filter === 'today'
                    ? 'Nothing left due today'
                    : filter === 'upcoming'
                      ? 'No upcoming tasks yet'
                      : 'Your task list is empty'}
            </p>
            <p className="mx-auto mt-3 max-w-md text-lg text-ink-muted">
              {searchQuery
                ? 'Try a different word or clear the search box to see all your tasks.'
                : 'Add a study task with its subject and due date so everything stays in one calm place.'}
            </p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="min-h-[54px] cursor-pointer rounded-2xl border border-line-strong bg-surface px-7 text-lg font-semibold text-ink hover:bg-surface-soft"
                >
                  Clear Search
                </button>
              )}
              <button
                type="button"
                onClick={onAddTask}
                className="min-h-[54px] cursor-pointer rounded-2xl bg-calm-blue px-7 text-lg font-semibold text-white transition-colors hover:bg-calm-blue-hover"
              >
                Add a Task
              </button>
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {filteredTasks.map((task) => {
              const due = formatDueLabel(task.dueDate);
              const isExpanded = Boolean(expandedIds[task.id]);
              const isConfirmingDelete = confirmDeleteId === task.id;
              const isBreakingDown = breakdownLoadingId === task.id;
              const breakdownError = breakdownErrors[task.id];
              const breakdownTip = breakdownTips[task.id];
              const subSteps = task.subSteps ?? [];
              const completedStepsCount = subSteps.filter((s) => s.done).length;

              return (
                <li key={task.id} className="py-6">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex min-w-0 flex-1 items-start gap-4">
                      <button
                        type="button"
                        onClick={() => onToggleTask(task.id)}
                        aria-label={
                          task.completed
                            ? `Mark "${task.title}" as not done`
                            : `Mark "${task.title}" as done`
                        }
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
                        <h3
                          className={`text-xl font-semibold leading-snug sm:text-[22px] ${
                            task.completed ? 'text-ink-subtle line-through' : 'text-ink'
                          }`}
                        >
                          {task.title}
                        </h3>

                        {/* Clean unboxed metadata separated by middle dots */}
                        <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-base text-ink-muted sm:text-lg">
                          <span>{task.subject}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              !task.completed && due.isOverdue
                                ? 'font-semibold text-alert-text'
                                : ''
                            }
                          >
                            {task.completed ? 'Completed' : due.text}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{task.estimatedMinutes} min</span>
                          {task.priority === 'high' && !task.completed && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-warn-text">High priority</span>
                            </>
                          )}
                          {task.priority === 'low' && !task.completed && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Low priority</span>
                            </>
                          )}
                          {subSteps.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-calm-blue tabular-nums">
                                {completedStepsCount} of {subSteps.length} steps done
                              </span>
                            </>
                          )}
                        </div>

                        {task.notes && (
                          <p className="mt-2 max-w-2xl text-base leading-relaxed text-ink-subtle sm:text-lg">
                            {task.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Big, plain-language action buttons */}
                    <div className="flex flex-wrap items-center gap-2.5 pl-16 lg:shrink-0 lg:pl-0">
                      {isConfirmingDelete ? (
                        <>
                          <span className="mr-1 text-base font-medium text-ink">Delete task?</span>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteTask(task.id);
                              setConfirmDeleteId(null);
                            }}
                            className="min-h-[46px] cursor-pointer whitespace-nowrap rounded-xl bg-alert-text px-5 text-base font-semibold text-white hover:opacity-90"
                          >
                            Yes, Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[46px] cursor-pointer whitespace-nowrap rounded-xl border border-line-strong bg-surface px-4 text-base font-semibold text-ink hover:bg-surface-soft"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          {!task.completed && (
                            <button
                              type="button"
                              onClick={() => {
                                if (subSteps.length > 0) {
                                  setExpandedIds((prev) => ({
                                    ...prev,
                                    [task.id]: !prev[task.id],
                                  }));
                                } else {
                                  void handleBreakdownTask(task);
                                }
                              }}
                              disabled={isBreakingDown}
                              className="inline-flex min-h-[46px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border border-line-strong bg-surface-soft px-4 text-base font-semibold text-ink transition-colors hover:border-calm-blue hover:text-calm-blue disabled:cursor-wait disabled:opacity-70"
                            >
                              {isBreakingDown ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                  <span>Planning...</span>
                                </>
                              ) : subSteps.length > 0 ? (
                                <>
                                  {isExpanded ? (
                                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                                  ) : (
                                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                                  )}
                                  <span>Steps</span>
                                </>
                              ) : (
                                <>
                                  <ListChecks className="h-4 w-4" aria-hidden="true" />
                                  <span>Break Down</span>
                                </>
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onEditTask(task)}
                            aria-label={`Edit "${task.title}"`}
                            className="inline-flex min-h-[46px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-line bg-surface px-4 text-base font-semibold text-ink transition-colors hover:bg-surface-soft"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(task.id)}
                            aria-label={`Delete "${task.title}"`}
                            className="inline-flex min-h-[46px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-line bg-surface px-4 text-base font-semibold text-ink-muted transition-colors hover:border-alert-text/40 hover:bg-alert-bg hover:text-alert-text"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Expanded Sub-steps or Breakdown error */}
                  {isExpanded && (breakdownError || subSteps.length > 0) && (
                    <div className="ml-0 mt-5 rounded-2xl bg-surface-soft p-5 sm:ml-16">
                      {breakdownError && (
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <p className="text-base font-medium text-alert-text" role="alert">
                            {breakdownError}
                          </p>
                          <button
                            type="button"
                            onClick={() => void handleBreakdownTask(task)}
                            className="min-h-[44px] cursor-pointer rounded-xl bg-calm-blue px-4 text-base font-semibold text-white hover:bg-calm-blue-hover"
                          >
                            Try Again
                          </button>
                        </div>
                      )}

                      {subSteps.length > 0 && (
                        <div>
                          {breakdownTip && (
                            <p className="mb-3 text-base font-medium text-calm-blue">
                              {breakdownTip}
                            </p>
                          )}
                          <ul className="divide-y divide-line">
                            {subSteps.map((step) => (
                              <li key={step.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                                <button
                                  type="button"
                                  onClick={() => handleToggleSubStep(task, step.id)}
                                  aria-label={step.done ? `Uncheck "${step.title}"` : `Check "${step.title}"`}
                                  aria-pressed={step.done}
                                  className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl hover:bg-surface"
                                >
                                  <span
                                    className={`flex h-6 w-6 items-center justify-center rounded-lg border-2 ${
                                      step.done
                                        ? 'border-calm-blue bg-calm-blue text-white'
                                        : 'border-line-strong bg-surface text-transparent'
                                    }`}
                                  >
                                    <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />
                                  </span>
                                </button>
                                <span
                                  className={`flex-1 text-lg ${
                                    step.done ? 'text-ink-subtle line-through' : 'text-ink'
                                  }`}
                                >
                                  {step.title}
                                </span>
                                <span className="shrink-0 text-base text-ink-muted tabular-nums">
                                  {step.minutes} min
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
