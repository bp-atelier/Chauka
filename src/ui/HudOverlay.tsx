import type { PlayerId } from '../types/contracts';
import { useGameStore } from '../state/gameStore';

export interface DiscMotifProps {
  player: PlayerId;
  className?: string;
}

/**
 * Miniature SVG disc motif icons locked in design:
 * - Player 1: Warm Amber/Coral (#FF5A36) concentric rings
 * - Player 2: Deep Teal/Cyan (#00B4D8) 8-point sunburst
 */
export function DiscMotif({ player, className }: DiscMotifProps) {
  if (player === 1) {
    return (
      <svg
        viewBox="0 0 28 28"
        className={className}
        aria-hidden="true"
        focusable="false"
      >
        <circle cx="14" cy="14" r="13" fill="#FF5A36" />
        <circle cx="14" cy="14" r="9.2" fill="none" stroke="rgba(255,255,255,0.88)" stroke-width="1.6" />
        <circle cx="14" cy="14" r="5.4" fill="none" stroke="rgba(255,255,255,0.72)" stroke-width="1.4" />
        <circle cx="14" cy="14" r="2.2" fill="rgba(255,255,255,0.95)" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 28 28"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="14" cy="14" r="13" fill="#00B4D8" />
      <path
        d="M14 4 L15.8 10.2 L21.1 6.9 L17.8 12.2 L24 14 L17.8 15.8 L21.1 21.1 L15.8 17.8 L14 24 L12.2 17.8 L6.9 21.1 L10.2 15.8 L4 14 L10.2 12.2 L6.9 6.9 L12.2 10.2 Z"
        fill="rgba(255,255,255,0.92)"
      />
      <circle cx="14" cy="14" r="3" fill="#00B4D8" />
      <circle cx="14" cy="14" r="1.4" fill="rgba(255,255,255,0.95)" />
    </svg>
  );
}

export interface HudOverlayProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
}

export function HudOverlay({ onZoomIn, onZoomOut, onResetView }: HudOverlayProps) {
  const activePlayer = useGameStore((s) => s.activePlayer);
  const phase = useGameStore((s) => s.phase);
  const settings = useGameStore((s) => s.settings);
  const setActiveModal = useGameStore((s) => s.setActiveModal);

  const activeName =
    activePlayer === 1 ? settings.player.p1Name : settings.player.p2Name;
  const isThinking = phase === 'AI_THINKING';
  const showTurnPill = phase !== 'MATCH_WON' && phase !== 'MATCH_DRAW';

  return (
    <div class="hud-overlay">
      {showTurnPill && (
        <div class="hud-top-center">
          <div
            class={`turn-pill ${activePlayer === 1 ? 'turn-pill--p1' : 'turn-pill--p2'}`}
            role="status"
            aria-live="polite"
          >
            <DiscMotif player={activePlayer} className="turn-pill__motif" />
            <span class="turn-pill__text">
              {isThinking ? `${activeName} thinking` : `${activeName}'s Turn`}
            </span>
            {isThinking && (
              <span class="turn-pill__thinking" aria-hidden="true">
                <span class="turn-pill__dot" />
                <span class="turn-pill__dot" />
                <span class="turn-pill__dot" />
              </span>
            )}
          </div>
        </div>
      )}

      <div class="hud-top-right">
        <button
          type="button"
          class="hud-icon-btn"
          aria-label="Open Settings"
          title="Settings"
          onClick={() => setActiveModal('settings')}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 .99-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51.99H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>

        <button
          type="button"
          class="hud-icon-btn"
          aria-label="Open About"
          title="About"
          onClick={() => setActiveModal('about')}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
        </button>
      </div>

      <div class="hud-bottom-right">
        <div class="zoom-group" role="group" aria-label="Camera zoom controls">
          <button
            type="button"
            class="zoom-btn"
            aria-label="Zoom in"
            title="Zoom in"
            onClick={onZoomIn}
          >
            +
          </button>
          <button
            type="button"
            class="zoom-btn"
            aria-label="Zoom out"
            title="Zoom out"
            onClick={onZoomOut}
          >
            −
          </button>
          <button
            type="button"
            class="zoom-btn"
            aria-label="Reset camera view"
            title="Reset view"
            onClick={onResetView}
          >
            Reset
          </button>
        </div>
      </div>
    </div>
  );
}
