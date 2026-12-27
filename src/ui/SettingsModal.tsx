import { useState, useEffect } from 'preact/hooks';
import type {
  AiDifficulty,
  AiTurnOrder,
  DiscFinishId,
  GameSettings,
  GraphicsQuality,
  LocationId,
  MusicTrackId,
} from '../types/contracts';
import { MAX_PLAYER_NAME_LENGTH, useGameStore } from '../state/gameStore';
import { assetPackManager } from '../pwa/AssetPackManager';

type SettingsTab = 'player' | 'sound' | 'location';

const MUSIC_TRACKS: ReadonlyArray<{ id: MusicTrackId; label: string }> = [
  { id: 'indian_classical', label: 'Indian Classical' },
  { id: 'serene', label: 'Serene' },
  { id: 'country', label: 'Country' },
  { id: 'rock', label: 'Rock' },
  { id: 'edm', label: 'EDM' },
  { id: 'jazz', label: 'Jazz' },
  { id: 'hip_hop', label: 'Hip Hop' },
  { id: 'lofi', label: 'Lo-Fi' },
  { id: 'none', label: 'None' },
];

const LOCATIONS: ReadonlyArray<{
  id: LocationId;
  label: string;
  description: string;
}> = [
  { id: 'park', label: 'Park', description: 'Sunlit canopy & warm timber bench.' },
  { id: 'cafe', label: 'Cafe', description: 'Cozy espresso bar & morning glow.' },
  { id: 'living_room', label: 'Living Room', description: 'Soft lounge lamps & oak table.' },
  { id: 'conference_hall', label: 'Conference Hall', description: 'Crisp studio acoustics & slate.' },
  { id: 'stadium', label: 'Stadium', description: 'Dramatic dusk floodlights & turf.' },
];

const DISC_FINISHES: ReadonlyArray<{
  id: DiscFinishId;
  label: string;
  hint: string;
  swatch: string;
}> = [
  {
    id: 'classic_vibrant',
    label: 'Classic Vibrant',
    hint: 'Default',
    swatch: 'linear-gradient(135deg, #FF5A36 50%, #00B4D8 50%)',
  },
  {
    id: 'carved_teak',
    label: 'Carved Teak',
    hint: '3 total Chaukas',
    swatch: 'linear-gradient(135deg, #A1623B 50%, #6F3E21 50%)',
  },
  {
    id: 'brushed_brass',
    label: 'Brushed Brass',
    hint: '3 win streak',
    swatch: 'linear-gradient(135deg, #E2B857 50%, #9E7A2A 50%)',
  },
  {
    id: 'frosted_glass',
    label: 'Frosted Glass',
    hint: '10 total Chaukas',
    swatch: 'linear-gradient(135deg, rgba(255,255,255,0.75) 50%, rgba(120,210,235,0.65) 50%)',
  },
  {
    id: 'glowing_neon',
    label: 'Glowing Neon',
    hint: 'Beat Hard AI',
    swatch: 'linear-gradient(135deg, #FF3E81 50%, #00F5D4 50%)',
  },
];

const QUALITY_OPTIONS: ReadonlyArray<{ id: GraphicsQuality; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'high', label: 'High' },
  { id: 'battery_saver', label: 'Battery Saver' },
];

const DIFFICULTY_OPTIONS: ReadonlyArray<{ id: AiDifficulty; label: string }> = [
  { id: 'easy', label: 'Easy' },
  { id: 'normal', label: 'Normal' },
  { id: 'hard', label: 'Hard' },
];

const TURN_ORDER_OPTIONS: ReadonlyArray<{ id: AiTurnOrder; label: string }> = [
  { id: 'first', label: 'Plays First' },
  { id: 'after', label: 'Plays After' },
];

export interface SettingsModalProps {
  onSettingsChange: (settings: GameSettings) => void;
  onRestartMatch: () => void;
}

export function SettingsModal({ onSettingsChange, onRestartMatch }: SettingsModalProps) {
  const activeModal = useGameStore((s) => s.activeModal);
  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const settings = useGameStore((s) => s.settings);
  const stats = useGameStore((s) => s.stats);
  const phase = useGameStore((s) => s.phase);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const updatePlayerSettings = useGameStore((s) => s.updatePlayerSettings);

  const [tab, setTab] = useState<SettingsTab>('player');
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [p1Draft, setP1Draft] = useState(settings.player.p1Name);
  const [p2Draft, setP2Draft] = useState(settings.player.p2Name);

  useEffect(() => {
    setP1Draft(settings.player.p1Name);
    setP2Draft(settings.player.p2Name);
  }, [settings.player.p1Name, settings.player.p2Name]);

  useEffect(() => {
    if (activeModal !== 'settings') {
      setConfirmRestart(false);
    }
  }, [activeModal]);

  if (activeModal !== 'settings') {
    return null;
  }

  const notifySettings = () => {
    onSettingsChange(useGameStore.getState().settings);
  };

  const handleClose = () => {
    setConfirmRestart(false);
    setActiveModal('none');
  };

  const handleP1Blur = () => {
    updatePlayerSettings({ p1Name: p1Draft });
    notifySettings();
  };

  const handleP2Blur = () => {
    updatePlayerSettings({ p2Name: p2Draft });
    notifySettings();
  };

  const handleP2TypeChange = (p2Type: 'human' | 'ai') => {
    const suggestedName =
      p2Type === 'ai' && (p2Draft.trim() === '' || p2Draft === 'Player 2')
        ? 'ChaukaAI'
        : p2Type === 'human' && p2Draft === 'ChaukaAI'
          ? 'Player 2'
          : p2Draft;
    setP2Draft(suggestedName);
    updatePlayerSettings({ p2Type, p2Name: suggestedName });
    notifySettings();
  };

  const isMatchActive =
    phase === 'IDLE_TURN' || phase === 'AI_THINKING' || phase === 'DISC_DROPPING';

  return (
    <div
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
    >
      <div class="modal-card">
        <div class="modal-header">
          <h2 id="settings-modal-title" class="modal-title">
            Settings
          </h2>
          <button
            type="button"
            class="modal-close"
            aria-label="Close Settings"
            onClick={handleClose}
          >
            ×
          </button>
        </div>

        <div class="modal-tabs" role="tablist" aria-label="Settings sections">
          {(['player', 'sound', 'location'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              class={`tab-btn ${tab === t ? 'tab-btn--active' : ''}`}
              onClick={() => setTab(t)}
            >
              {t === 'player' ? 'Player' : t === 'sound' ? 'Sound' : 'Location'}
            </button>
          ))}
        </div>

        <div class="modal-body">
          {tab === 'player' && (
            <div class="section-card">
              <div class="field-row">
                <label class="field-group">
                  <span class="field-label">
                    <span>
                      <span
                        class="field-label__dot"
                        style={{ backgroundColor: 'var(--p1-accent)' }}
                      />
                      Player 1 Name
                    </span>
                    <small>{p1Draft.length}/{MAX_PLAYER_NAME_LENGTH}</small>
                  </span>
                  <input
                    type="text"
                    class="text-input"
                    maxLength={MAX_PLAYER_NAME_LENGTH}
                    value={p1Draft}
                    onInput={(e) => {
                      const val = (e.currentTarget as HTMLInputElement).value.slice(0, MAX_PLAYER_NAME_LENGTH);
                      setP1Draft(val);
                    }}
                    onBlur={handleP1Blur}
                  />
                </label>

                <label class="field-group">
                  <span class="field-label">
                    <span>
                      <span
                        class="field-label__dot"
                        style={{ backgroundColor: 'var(--p2-accent)' }}
                      />
                      Player 2 Name
                    </span>
                    <small>{p2Draft.length}/{MAX_PLAYER_NAME_LENGTH}</small>
                  </span>
                  <input
                    type="text"
                    class="text-input"
                    maxLength={MAX_PLAYER_NAME_LENGTH}
                    value={p2Draft}
                    onInput={(e) => {
                      const val = (e.currentTarget as HTMLInputElement).value.slice(0, MAX_PLAYER_NAME_LENGTH);
                      setP2Draft(val);
                    }}
                    onBlur={handleP2Blur}
                  />
                </label>
              </div>

              <div class="field-group">
                <span class="field-label">Player 2 Type</span>
                <div class="segmented" role="group" aria-label="Player 2 type">
                  <button
                    type="button"
                    class={`segmented__btn ${settings.player.p2Type === 'human' ? 'segmented__btn--active' : ''}`}
                    aria-pressed={settings.player.p2Type === 'human'}
                    onClick={() => handleP2TypeChange('human')}
                  >
                    Human
                  </button>
                  <button
                    type="button"
                    class={`segmented__btn ${settings.player.p2Type === 'ai' ? 'segmented__btn--active' : ''}`}
                    aria-pressed={settings.player.p2Type === 'ai'}
                    onClick={() => handleP2TypeChange('ai')}
                  >
                    AI
                  </button>
                </div>
              </div>

              {settings.player.p2Type === 'ai' && (
                <>
                  <div class="field-group">
                    <span class="field-label">AI Difficulty</span>
                    <div class="segmented" role="group" aria-label="AI Difficulty">
                      {DIFFICULTY_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          class={`segmented__btn ${settings.player.aiDifficulty === opt.id ? 'segmented__btn--active' : ''}`}
                          aria-pressed={settings.player.aiDifficulty === opt.id}
                          onClick={() => {
                            updatePlayerSettings({ aiDifficulty: opt.id });
                            notifySettings();
                          }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div class="field-group">
                    <span class="field-label">AI Turn</span>
                    <div class="segmented" role="group" aria-label="AI Turn Order">
                      {TURN_ORDER_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          class={`segmented__btn ${settings.player.aiTurnOrder === opt.id ? 'segmented__btn--active' : ''}`}
                          aria-pressed={settings.player.aiTurnOrder === opt.id}
                          onClick={() => {
                            updatePlayerSettings({ aiTurnOrder: opt.id });
                            notifySettings();
                          }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'sound' && (
            <div class="section-card">
              <div class="toggle-row">
                <div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 600 }}>
                    UI &amp; Game Effects
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    Disc clacks, hover ticks, and win chimes
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.soundEffectsEnabled}
                  aria-label="Toggle UI and Game Effects"
                  class={`toggle-switch ${settings.soundEffectsEnabled ? 'toggle-switch--on' : ''}`}
                  onClick={() => {
                    updateSettings({ soundEffectsEnabled: !settings.soundEffectsEnabled });
                    notifySettings();
                  }}
                >
                  <span class="toggle-switch__thumb" />
                </button>
              </div>

              <div class="field-group">
                <span class="field-label">Background Music</span>
                <div class="music-grid">
                  {MUSIC_TRACKS.map((track) => {
                    const isActive = settings.musicTrack === track.id;
                    const isReady = assetPackManager.isPackReady(track.id);
                    return (
                      <button
                        key={track.id}
                        type="button"
                        class={`music-card ${isActive ? 'music-card--active' : ''}`}
                        aria-pressed={isActive}
                        onClick={() => {
                          updateSettings({ musicTrack: track.id });
                          notifySettings();
                        }}
                      >
                        <div class="music-card__top">
                          <span class="music-card__name">{track.label}</span>
                          {isActive && track.id !== 'none' && (
                            <span class="eq-bars" aria-hidden="true">
                              <span class="eq-bar" />
                              <span class="eq-bar" />
                              <span class="eq-bar" />
                            </span>
                          )}
                        </div>
                        {track.id !== 'none' && isReady && (
                          <span class="badge badge--ready">Ready Offline</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'location' && (
            <div class="section-card">
              <div class="location-grid">
                {LOCATIONS.map((loc) => {
                  const isActive = settings.location === loc.id;
                  const isReady = assetPackManager.isPackReady(loc.id);
                  return (
                    <button
                      key={loc.id}
                      type="button"
                      class={`location-card ${isActive ? 'location-card--active' : ''}`}
                      aria-pressed={isActive}
                      onClick={() => {
                        updateSettings({ location: loc.id });
                        notifySettings();
                      }}
                    >
                      <div
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '6px',
                        }}
                      >
                        <span class="location-card__name">{loc.label}</span>
                        {isReady && <span class="badge badge--ready">Ready Offline</span>}
                      </div>
                      <span class="location-card__desc">{loc.description}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Appearance & Performance */}
          <div class="section-card">
            <h3 class="section-title">Appearance &amp; Performance</h3>

            <div class="field-group">
              <span class="field-label">Disc Finish</span>
              <div class="finish-grid">
                {DISC_FINISHES.map((finish) => {
                  const isUnlocked = stats.unlockedFinishes.includes(finish.id);
                  const isActive = settings.discFinish === finish.id;
                  return (
                    <button
                      key={finish.id}
                      type="button"
                      disabled={!isUnlocked}
                      aria-pressed={isActive}
                      class={`finish-card ${isActive ? 'finish-card--active' : ''} ${!isUnlocked ? 'finish-card--locked' : ''}`}
                      onClick={() => {
                        if (!isUnlocked) return;
                        updateSettings({ discFinish: finish.id });
                        notifySettings();
                      }}
                    >
                      <div class="finish-card__head">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                          <span
                            class="finish-card__swatch"
                            style={{ background: finish.swatch }}
                            aria-hidden="true"
                          />
                          <span class="finish-card__name">{finish.label}</span>
                        </span>
                        {!isUnlocked && <span class="badge badge--locked">Locked</span>}
                      </div>
                      <span class="finish-card__hint">
                        {isUnlocked ? 'Unlocked' : `Unlock: ${finish.hint}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div class="field-group">
              <span class="field-label">Graphics Quality</span>
              <div class="segmented" role="group" aria-label="Graphics Quality">
                {QUALITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    class={`segmented__btn ${settings.graphicsQuality === opt.id ? 'segmented__btn--active' : ''}`}
                    aria-pressed={settings.graphicsQuality === opt.id}
                    onClick={() => {
                      updateSettings({ graphicsQuality: opt.id });
                      notifySettings();
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {isMatchActive && !confirmRestart && (
              <button
                type="button"
                class="btn-danger"
                onClick={() => setConfirmRestart(true)}
              >
                Restart / Forfeit Match
              </button>
            )}

            {isMatchActive && confirmRestart && (
              <div class="confirm-box" role="alertdialog" aria-label="Confirm restart">
                <p class="confirm-box__text">End current match and restart?</p>
                <div class="confirm-box__actions">
                  <button
                    type="button"
                    class="btn-secondary"
                    onClick={() => setConfirmRestart(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    class="btn-danger"
                    onClick={() => {
                      setConfirmRestart(false);
                      setActiveModal('none');
                      onRestartMatch();
                    }}
                  >
                    End &amp; Restart
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
