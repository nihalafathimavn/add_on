export type ScreenId = 'home' | 'tasks' | 'helper';

export type TaskPriority = 'high' | 'normal' | 'low';

export type TaskFilter = 'all' | 'today' | 'upcoming' | 'completed';

export interface SubStep {
  id: string;
  title: string;
  minutes: number;
  done: boolean;
}

export interface StudyTask {
  id: string;
  title: string;
  subject: string;
  dueDate: string; // YYYY-MM-DD local date
  estimatedMinutes: number;
  priority: TaskPriority;
  completed: boolean;
  completedAt?: string;
  notes?: string;
  subSteps?: SubStep[];
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
}

export const SUBJECT_OPTIONS = [
  'Math',
  'Reading',
  'Science',
  'History',
  'Writing',
  'Languages',
  'General',
] as const;

export const TIME_OPTIONS = [15, 30, 45, 60, 90] as const;

export const HOME_HERO_IMAGE = '/src/assets/images/home_study_desk_1798776061709.jpg';
export const HELPER_GUIDE_IMAGE = '/src/assets/images/helper_study_guide_1798776061381.jpg';
