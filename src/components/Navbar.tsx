import { CheckSquare, Home, MessageCircleQuestion, Plus } from 'lucide-react';
import { type ScreenId } from '../types';

interface NavbarProps {
  activeScreen: ScreenId;
  onSelectScreen: (screen: ScreenId) => void;
  onAddTask: () => void;
}

const NAV_ITEMS: Array<{ id: ScreenId; label: string; shortLabel: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', shortLabel: 'Home', icon: Home },
  { id: 'tasks', label: 'My Tasks', shortLabel: 'My Tasks', icon: CheckSquare },
  { id: 'helper', label: 'Ask the Helper', shortLabel: 'Helper', icon: MessageCircleQuestion },
];

export function Navbar({ activeScreen, onSelectScreen, onAddTask }: NavbarProps) {
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 md:h-20">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => onSelectScreen('home')}
            className="cursor-pointer whitespace-nowrap shrink-0 font-display text-2xl font-bold tracking-tight text-ink transition-colors hover:text-calm-blue md:text-[26px]"
          >
            BlueDesk
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-8 md:flex"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectScreen(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative cursor-pointer whitespace-nowrap shrink-0 py-2 text-lg font-medium transition-colors duration-150 ${
                    isActive
                      ? 'text-calm-blue font-semibold'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[21px] h-[3px] rounded-t-full bg-calm-blue"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action button */}
          <button
            type="button"
            onClick={onAddTask}
            className="inline-flex min-h-[42px] shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl bg-calm-blue px-4 py-2 text-base font-semibold text-white transition-colors duration-150 hover:bg-calm-blue-hover md:min-h-[52px] md:rounded-2xl md:px-6 md:py-3 md:text-lg"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
            <span>Add Task</span>
          </button>
        </div>
      </header>

      {/* Mobile bottom navigation bar — compact height to respect mobile sticky budget */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface md:hidden"
      >
        <div className="grid h-[60px] grid-cols-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectScreen(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex cursor-pointer flex-col items-center justify-center gap-0.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-calm-blue-soft/60 text-calm-blue font-semibold'
                    : 'text-ink-muted hover:bg-surface-hover'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="whitespace-nowrap">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
