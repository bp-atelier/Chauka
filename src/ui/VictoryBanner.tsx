import type { DiscFinishId } from '../types/contracts';
import { useGameStore } from '../state/gameStore';
import { DiscMotif } from './HudOverlay';

const FINISH_LABELS: Record<DiscFinishId, string> = {
  classic_vibrant: 'Classic Vibrant',
  carved_teak: 'Carved Teak',
  brushed_brass: 'Brushed Brass',
  frosted_glass: 'Frosted Glass',
  glowing_neon: 'Glowing Neon',
};

export interface VictoryBannerProps {
  onRematch: () => void;
}

export function VictoryBanner({ onRematch }: VictoryBannerProps) {
  const phase = useGameStore((s) => s.phase);
  const winner = useGameStore((s) => s.winner);
  const settings = useGameStore((s) => s.settings);
  const stats = useGameStore((s) => s.stats);
  const newlyUnlockedFinish = useGameStore((s) => s.newlyUnlockedFinish);

  if (phase !== 'MATCH_WON' && phase !== 'MATCH_DRAW') {
    return null;
  }

  const isDraw = phase === 'MATCH_DRAW' || winner === null;
  const winnerName =
    winner === 1 ? settings.player.p1Name : settings.player.p2Name;

  const bannerToneClass = isDraw
    ? ''
    : winner === 1
      ? 'victory-banner--p1'
      : 'victory-banner--p2';

  return (
    <div class="victory-backdrop" role="dialog" aria-live="assertive" aria-label="Match Result">
      <div class={`victory-banner ${bannerToneClass}`}>
        <div class="victory-banner__header">
          {!isDraw && winner && (
            <DiscMotif player={winner} className="victory-banner__motif" />
          )}
          <h2 class="victory-banner__title">
            {isDraw ? "It's a Draw!" : `${winnerName} Wins!`}
          </h2>
        </div>

        <p class="victory-banner__subtitle">
          {isDraw
            ? 'All 42 slots filled — dead heat!'
            : 'Chauka! Four in a row.'}
        </p>

        <div class="victory-banner__stats">
          <span>
            Streak <strong>{stats.currentWinStreak}</strong>
          </span>
          <span>
            Chaukas <strong>{stats.totalChaukas}</strong>
          </span>
          <span>
            Matches <strong>{stats.totalMatches}</strong>
          </span>
        </div>

        {newlyUnlockedFinish && (
          <div class="unlock-callout" role="status">
            <span aria-hidden="true">★</span>
            <span>New Finish Unlocked: {FINISH_LABELS[newlyUnlockedFinish]}</span>
          </div>
        )}

        <button
          type="button"
          class={`btn-primary ${winner === 2 ? 'btn-primary--p2' : ''}`}
          onClick={onRematch}
        >
          Rematch
        </button>
      </div>
    </div>
  );
}
