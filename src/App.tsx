/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { HelperScreen } from './components/HelperScreen';
import { HomeScreen } from './components/HomeScreen';
import { Navbar } from './components/Navbar';
import { TaskModal } from './components/TaskModal';
import { TasksScreen } from './components/TasksScreen';
import {
  type ChatMessage,
  type ScreenId,
  type StudyTask,
  type SubStep,
  type TaskPriority,
} from './types';
import { parseJsonResponse } from './utils/api';
import {
  loadChatHistory,
  loadDeletedTaskIds,
  loadTaskOverrides,
  mergeTasksWithOverrides,
  saveChatHistory,
  saveDeletedTaskIds,
  saveTaskOverrides,
  type LocalTaskOverride,
} from './utils/storage';

export default function App() {
  const [activeScreen, setActiveScreen] = useState<ScreenId>('home');
  const [remoteTasks, setRemoteTasks] = useState<StudyTask[]>([]);
  const [overrides, setOverrides] = useState<Record<string, LocalTaskOverride>>(() =>
    loadTaskOverrides()
  );
  const [deletedIds, setDeletedIds] = useState<string[]>(() => loadDeletedTaskIds());
  const [isLoadingTasks, setIsLoadingTasks] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [messages, setMessages] = useState<ChatMessage[]>(() => loadChatHistory());
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<StudyTask | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const tasks = useMemo(
    () => mergeTasksWithOverrides(remoteTasks, overrides, deletedIds),
    [remoteTasks, overrides, deletedIds]
  );

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
    }, 2800);
  }, []);

  const fetchTasks = useCallback(async () => {
    setIsLoadingTasks(true);
    setLoadError('');
    try {
      const response = await fetch('/api/tasks');
      const data = await parseJsonResponse<{ tasks?: StudyTask[] }>(
        response,
        'Could not load your tasks right now. Please try again.'
      );
      setRemoteTasks(Array.isArray(data.tasks) ? data.tasks : []);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Could not reach your task database. Please try again.';
      setLoadError(message);
    } finally {
      setIsLoadingTasks(false);
    }
  }, []);

  useEffect(() => {
    void fetchTasks();
  }, [fetchTasks]);

  useEffect(() => {
    saveTaskOverrides(overrides);
  }, [overrides]);

  useEffect(() => {
    saveDeletedTaskIds(deletedIds);
  }, [deletedIds]);

  useEffect(() => {
    saveChatHistory(messages);
  }, [messages]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const handleOpenAddModal = () => {
    setEditingTask(null);
    setModalOpen(true);
  };

  const handleOpenEditModal = (task: StudyTask) => {
    setEditingTask(task);
    setModalOpen(true);
  };

  const handleSaveTask = async (data: {
    id?: string;
    title: string;
    subject: string;
    dueDate: string;
    estimatedMinutes: number;
    priority: TaskPriority;
    notes: string;
  }): Promise<string | null> => {
    if (data.id) {
      // Update locally since only GET and POST Supabase endpoints are configured
      setOverrides((prev) => ({
        ...prev,
        [data.id!]: {
          ...prev[data.id!],
          title: data.title,
          subject: data.subject,
          dueDate: data.dueDate,
          estimatedMinutes: data.estimatedMinutes,
          priority: data.priority,
          notes: data.notes,
        },
      }));
      showNotice('Task updated on this device');
      return null;
    }

    try {
      const response = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: data.title,
          subject: data.subject,
          dueDate: data.dueDate,
          estimatedMinutes: data.estimatedMinutes,
          priority: data.priority,
          completed: false,
        }),
      });

      const result = await parseJsonResponse<{ task?: StudyTask }>(
        response,
        'Could not save your task right now. Please try again.'
      );
      if (!result?.task) {
        return 'Could not save your task right now. Please try again.';
      }

      const createdTask = result.task;
      setRemoteTasks((prev) => [createdTask, ...prev.filter((t) => t.id !== createdTask.id)]);

      if (data.notes) {
        setOverrides((prev) => ({
          ...prev,
          [createdTask.id]: {
            ...prev[createdTask.id],
            notes: data.notes,
          },
        }));
      }

      showNotice('Task saved to Supabase');
      return null;
    } catch (err) {
      return err instanceof Error
        ? err.message
        : 'Could not reach your task database. Please check your connection and try again.';
    }
  };

  const handleToggleTask = (id: string) => {
    const existing = tasks.find((t) => t.id === id);
    if (!existing) return;
    const nextCompleted = !existing.completed;
    setOverrides((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        completed: nextCompleted,
        completedAt: nextCompleted ? new Date().toISOString() : undefined,
      },
    }));
    showNotice(nextCompleted ? 'Great work — task marked done' : 'Task moved back to active');
  };

  const handleDeleteTask = (id: string) => {
    setDeletedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    showNotice('Task removed from view');
  };

  const handleUpdateSubSteps = (taskId: string, subSteps: SubStep[]) => {
    setOverrides((prev) => ({
      ...prev,
      [taskId]: {
        ...prev[taskId],
        subSteps,
      },
    }));
  };

  const handleClearCompleted = () => {
    const completedIds = tasks.filter((t) => t.completed).map((t) => t.id);
    if (completedIds.length === 0) return;
    setDeletedIds((prev) => Array.from(new Set([...prev, ...completedIds])));
    showNotice('Completed tasks hidden');
  };

  const handleSelectScreen = (screen: ScreenId) => {
    setActiveScreen(screen);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAskAboutTask = (prompt: string) => {
    setPendingPrompt(prompt);
    setActiveScreen('helper');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <Navbar
        activeScreen={activeScreen}
        onSelectScreen={handleSelectScreen}
        onAddTask={handleOpenAddModal}
      />

      <main className="mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-6 md:pb-16 md:pt-10">
        {activeScreen === 'home' && (
          <HomeScreen
            tasks={tasks}
            isLoadingTasks={isLoadingTasks}
            loadError={loadError}
            onRetryLoad={() => void fetchTasks()}
            onToggleTask={handleToggleTask}
            onAddTask={handleOpenAddModal}
            onNavigate={handleSelectScreen}
            onAskAboutTask={handleAskAboutTask}
          />
        )}

        {activeScreen === 'tasks' && (
          <TasksScreen
            tasks={tasks}
            isLoadingTasks={isLoadingTasks}
            loadError={loadError}
            onRetryLoad={() => void fetchTasks()}
            onToggleTask={handleToggleTask}
            onAddTask={handleOpenAddModal}
            onEditTask={handleOpenEditModal}
            onDeleteTask={handleDeleteTask}
            onUpdateSubSteps={handleUpdateSubSteps}
            onClearCompleted={handleClearCompleted}
          />
        )}

        {activeScreen === 'helper' && (
          <HelperScreen
            tasks={tasks}
            messages={messages}
            pendingPrompt={pendingPrompt}
            onConsumePendingPrompt={() => setPendingPrompt(null)}
            onMessagesChange={setMessages}
          />
        )}
      </main>

      <footer className="hidden border-t border-line bg-surface/60 md:block">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6 text-base text-ink-muted">
          <span>BlueDesk · Your personal study planner</span>
          <span>Connected to Supabase</span>
        </div>
      </footer>

      <TaskModal
        isOpen={modalOpen}
        editingTask={editingTask}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveTask}
      />

      {/* Quiet, non-intrusive confirmation toast */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-40 inline-flex -translate-x-1/2 items-center gap-2.5 whitespace-nowrap rounded-2xl bg-ink px-6 py-3.5 text-base font-semibold text-white shadow-lg md:bottom-8 md:text-lg"
        >
          <Check className="h-5 w-5 text-[#7DD3FC]" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}
    </div>
  );
}
