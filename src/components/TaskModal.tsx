import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import {
  SUBJECT_OPTIONS,
  TIME_OPTIONS,
  type StudyTask,
  type TaskPriority,
} from '../types';
import { addDaysIso, getTodayIso } from '../utils/dates';

interface TaskModalProps {
  isOpen: boolean;
  editingTask: StudyTask | null;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    title: string;
    subject: string;
    dueDate: string;
    estimatedMinutes: number;
    priority: TaskPriority;
    notes: string;
  }) => Promise<string | null> | string | null;
}

export function TaskModal({ isOpen, editingTask, onClose, onSave }: TaskModalProps) {
  const today = getTodayIso();
  const tomorrow = addDaysIso(today, 1);
  const inThreeDays = addDaysIso(today, 3);

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState<string>('General');
  const [dueDate, setDueDate] = useState(today);
  const [estimatedMinutes, setEstimatedMinutes] = useState<number>(30);
  const [priority, setPriority] = useState<TaskPriority>('normal');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingTask) {
      setTitle(editingTask.title);
      setSubject(editingTask.subject);
      setDueDate(editingTask.dueDate);
      setEstimatedMinutes(editingTask.estimatedMinutes);
      setPriority(editingTask.priority);
      setNotes(editingTask.notes ?? '');
    } else {
      setTitle('');
      setSubject('General');
      setDueDate(today);
      setEstimatedMinutes(30);
      setPriority('normal');
      setNotes('');
    }
    setError('');
    setIsSaving(false);
  }, [isOpen, editingTask, today]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const cleanedTitle = title.trim();
    if (!cleanedTitle) {
      setError('Please write a short name for this study task.');
      return;
    }

    setError('');
    setIsSaving(true);
    try {
      const saveError = await onSave({
        id: editingTask?.id,
        title: cleanedTitle.slice(0, 140),
        subject: subject.trim().slice(0, 40) || 'General',
        dueDate: dueDate || today,
        estimatedMinutes,
        priority,
        notes: notes.trim().slice(0, 400),
      });

      if (saveError) {
        setError(saveError);
        return;
      }

      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-line bg-surface p-6 shadow-xl sm:p-8">
        <div className="flex items-center justify-between gap-4 border-b border-line pb-5">
          <h2
            id="task-modal-title"
            className="text-2xl font-bold text-ink sm:text-[28px]"
          >
            {editingTask ? 'Edit Study Task' : 'Add a Study Task'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-soft hover:text-ink"
          >
            <X className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-6">
          {/* Task Title */}
          <div>
            <label
              htmlFor="task-title-input"
              className="mb-2 block text-lg font-semibold text-ink"
            >
              What do you need to do?
            </label>
            <input
              id="task-title-input"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError('');
              }}
              placeholder="Example: Read Chapter 5 summary"
              maxLength={140}
              autoFocus
              className="min-h-[56px] w-full rounded-2xl border border-line-strong bg-surface px-5 text-lg text-ink placeholder:text-ink-subtle focus:border-calm-blue"
            />
            {error && (
              <p className="mt-2 text-base font-medium text-alert-text" role="alert">
                {error}
              </p>
            )}
          </div>

          {/* Subject selection */}
          <div>
            <span className="mb-2.5 block text-lg font-semibold text-ink">
              Subject
            </span>
            <div className="flex flex-wrap gap-2.5">
              {SUBJECT_OPTIONS.map((option) => {
                const selected = subject === option;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setSubject(option)}
                    className={`min-h-[48px] cursor-pointer whitespace-nowrap rounded-xl border px-5 text-base font-semibold transition-colors ${
                      selected
                        ? 'border-calm-blue bg-calm-blue text-white'
                        : 'border-line bg-surface-soft text-ink hover:border-line-strong'
                    }`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Due date */}
          <div>
            <span className="mb-2.5 block text-lg font-semibold text-ink">
              When is it due?
            </span>
            <div className="flex flex-wrap items-center gap-2.5">
              {[
                { label: 'Today', value: today },
                { label: 'Tomorrow', value: tomorrow },
                { label: 'In 3 Days', value: inThreeDays },
              ].map((quick) => {
                const selected = dueDate === quick.value;
                return (
                  <button
                    key={quick.label}
                    type="button"
                    onClick={() => setDueDate(quick.value)}
                    className={`min-h-[48px] cursor-pointer whitespace-nowrap rounded-xl border px-5 text-base font-semibold transition-colors ${
                      selected
                        ? 'border-calm-blue bg-calm-blue text-white'
                        : 'border-line bg-surface-soft text-ink hover:border-line-strong'
                    }`}
                  >
                    {quick.label}
                  </button>
                );
              })}
              <input
                type="date"
                aria-label="Pick a specific due date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="min-h-[48px] rounded-xl border border-line-strong bg-surface px-4 text-base font-medium text-ink"
              />
            </div>
          </div>

          {/* Estimated Time */}
          <div>
            <span className="mb-2.5 block text-lg font-semibold text-ink">
              How long will it take?
            </span>
            <div className="flex flex-wrap gap-2.5">
              {TIME_OPTIONS.map((mins) => {
                const selected = estimatedMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setEstimatedMinutes(mins)}
                    className={`min-h-[48px] cursor-pointer whitespace-nowrap rounded-xl border px-5 text-base font-semibold tabular-nums transition-colors ${
                      selected
                        ? 'border-calm-blue bg-calm-blue text-white'
                        : 'border-line bg-surface-soft text-ink hover:border-line-strong'
                    }`}
                  >
                    {mins} min
                  </button>
                );
              })}
            </div>
          </div>

          {/* Priority */}
          <div>
            <span className="mb-2.5 block text-lg font-semibold text-ink">
              Priority
            </span>
            <div className="grid grid-cols-3 gap-3">
              {(
                [
                  { id: 'high', label: 'High' },
                  { id: 'normal', label: 'Normal' },
                  { id: 'low', label: 'Low' },
                ] as const
              ).map((level) => {
                const selected = priority === level.id;
                return (
                  <button
                    key={level.id}
                    type="button"
                    onClick={() => setPriority(level.id)}
                    className={`min-h-[50px] cursor-pointer whitespace-nowrap rounded-xl border px-4 text-base font-semibold transition-colors ${
                      selected
                        ? 'border-calm-blue bg-calm-blue text-white'
                        : 'border-line bg-surface-soft text-ink hover:border-line-strong'
                    }`}
                  >
                    {level.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label
              htmlFor="task-notes-input"
              className="mb-2 block text-lg font-semibold text-ink"
            >
              Notes <span className="font-normal text-ink-muted">(optional)</span>
            </label>
            <textarea
              id="task-notes-input"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={400}
              placeholder="Pages, reminders, or where to start..."
              className="w-full resize-none rounded-2xl border border-line-strong bg-surface px-5 py-3.5 text-lg text-ink placeholder:text-ink-subtle focus:border-calm-blue"
            />
          </div>

          {/* Big Action Buttons */}
          <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="min-h-[54px] cursor-pointer whitespace-nowrap rounded-2xl border border-line-strong bg-surface px-7 text-lg font-semibold text-ink transition-colors hover:bg-surface-soft disabled:cursor-not-allowed disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[54px] cursor-pointer whitespace-nowrap rounded-2xl bg-calm-blue px-8 text-lg font-semibold text-white transition-colors hover:bg-calm-blue-hover disabled:cursor-wait disabled:opacity-70"
            >
              {isSaving
                ? 'Saving...'
                : editingTask
                  ? 'Save Changes'
                  : 'Save Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
