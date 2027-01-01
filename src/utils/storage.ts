import { type ChatMessage, type StudyTask, type SubStep, type TaskPriority } from '../types';

const CHAT_STORAGE_KEY = 'bluedesk_helper_chat_v1';
const LOCAL_OVERRIDES_KEY = 'bluedesk_task_overrides_v1';
const LOCAL_DELETED_KEY = 'bluedesk_task_deleted_v1';

export interface LocalTaskOverride {
  notes?: string;
  subSteps?: SubStep[];
  completed?: boolean;
  completedAt?: string;
  title?: string;
  subject?: string;
  dueDate?: string;
  estimatedMinutes?: number;
  priority?: TaskPriority;
}

export function loadTaskOverrides(): Record<string, LocalTaskOverride> {
  try {
    const raw = window.localStorage.getItem(LOCAL_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, LocalTaskOverride>) : {};
  } catch {
    return {};
  }
}

export function saveTaskOverrides(overrides: Record<string, LocalTaskOverride>): void {
  try {
    window.localStorage.setItem(LOCAL_OVERRIDES_KEY, JSON.stringify(overrides));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export function loadDeletedTaskIds(): string[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_DELETED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveDeletedTaskIds(ids: string[]): void {
  try {
    window.localStorage.setItem(LOCAL_DELETED_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export function mergeTasksWithOverrides(
  remoteTasks: StudyTask[],
  overrides: Record<string, LocalTaskOverride>,
  deletedIds: string[]
): StudyTask[] {
  const deletedSet = new Set(deletedIds);
  return remoteTasks
    .filter((task) => !deletedSet.has(task.id))
    .map((task) => {
      const patch = overrides[task.id];
      if (!patch) return task;
      return {
        ...task,
        ...patch,
      };
    });
}

export function loadChatHistory(): ChatMessage[] {
  try {
    const raw = window.localStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveChatHistory(messages: ChatMessage[]): void {
  try {
    window.localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-40)));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
