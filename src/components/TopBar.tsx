import { Pause, Volume2 } from 'lucide-react';
import type { AppView } from '../engine/types';

interface TopBarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  isAudioPlaying: boolean;
  onToggleAudio: () => void;
}

const NAV_ITEMS: Array<{ id: AppView; label: string }> = [
  { id: 'stage', label: 'Live Stage' },
  { id: 'mechanisms', label: 'Mechanisms' },
  { id: 'chemistry', label: 'Suite Chemistry' },
  { id: 'experiments', label: 'Experiment Log' },
];

export function TopBar({
  activeView,
  onSelectView,
  isAudioPlaying,
  onToggleAudio,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 h-14 border-b border-[#1C2536] bg-[#080B11]">
      <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectView('stage')}
          className="text-base font-semibold tracking-tight text-[#E2E8F0] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-sm"
        >
          Stereophony Lab
        </button>

        {/* Zone 2: Clean single-line text navigation */}
        <nav aria-label="Primary sections" className="flex items-center gap-4 overflow-x-auto sm:gap-7">
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-4 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  isActive
                    ? 'text-[#E2E8F0]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 bottom-0 left-0 h-0.5 bg-sky-400"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onToggleAudio}
            aria-pressed={isAudioPlaying}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              isAudioPlaying
                ? 'border border-sky-400/50 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                : 'bg-sky-400 text-[#080B11] hover:bg-sky-300'
            }`}
          >
            {isAudioPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pause Audio</span>
              </>
            ) : (
              <>
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Play Audio</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
