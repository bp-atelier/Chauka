import { create } from 'zustand';
import type {
  DiscFinishId,
  GameSettings,
  MatchPhase,
  PlayerId,
  PlayerSettings,
  PlayerStats,
} from '../types/contracts';
import {
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  loadCachedPacks,
  loadSettings,
  loadStats,
  saveSettings,
  saveStats,
} from '../pwa/storage';
import { ALWAYS_READY_PACKS, assetPackManager } from '../pwa/AssetPackManager';

export type RendererName = 'webgpu' | 'webgl2' | 'loading';
export type ActiveModal = 'none' | 'settings' | 'about';

export const MAX_PLAYER_NAME_LENGTH = 8;

export function sanitizePlayerName(raw: string, fallback: string): string {
  const trimmed = raw.trim().slice(0, MAX_PLAYER_NAME_LENGTH);
  return trimmed.length > 0 ? trimmed : fallback;
}

export interface MatchOutcomeInput {
  winner: PlayerId | null; // null indicates draw
  /** If true, Player 1 defeated Hard AI in this match. */
  hardAiWin?: boolean;
}

function evaluateUnlocks(stats: PlayerStats, didWinHardAi: boolean): {
  unlockedFinishes: DiscFinishId[];
  newlyUnlocked: DiscFinishId | null;
} {
  const current = new Set<DiscFinishId>(['classic_vibrant', ...stats.unlockedFinishes]);
  const newlyUnlockedList: DiscFinishId[] = [];

  const grant = (finish: DiscFinishId): void => {
    if (!current.has(finish)) {
      current.add(finish);
      newlyUnlockedList.push(finish);
    }
  };

  if (stats.totalChaukas >= 3) {
    grant('carved_teak');
  }
  if (stats.currentWinStreak >= 3 || stats.bestWinStreak >= 3) {
    grant('brushed_brass');
  }
  if (stats.totalChaukas >= 10) {
    grant('frosted_glass');
  }
  if (didWinHardAi || stats.hardAiWins >= 1) {
    grant('glowing_neon');
  }

  return {
    unlockedFinishes: Array.from(current),
    newlyUnlocked: newlyUnlockedList.length > 0 ? newlyUnlockedList[newlyUnlockedList.length - 1] : null,
  };
}

export interface GameStoreState {
  settings: GameSettings;
  stats: PlayerStats;
  phase: MatchPhase;
  activePlayer: PlayerId;
  winner: PlayerId | null;
  selectedColumn: number;
  rendererName: RendererName;
  isOnline: boolean;
  activeModal: ActiveModal;
  updateAvailable: boolean;
  newlyUnlockedFinish: DiscFinishId | null;
  cachedPacks: string[];
  storageUsedBytes: number;
  toastMessage: string | null;

  // Actions
  hydrate: () => Promise<void>;
  updateSettings: (partial: Partial<GameSettings>) => void;
  updatePlayerSettings: (partial: Partial<PlayerSettings>) => void;
  setStats: (stats: PlayerStats) => void;
  setPhase: (phase: MatchPhase) => void;
  setActivePlayer: (player: PlayerId) => void;
  setWinner: (winner: PlayerId | null) => void;
  setSelectedColumn: (column: number) => void;
  setRendererName: (name: RendererName) => void;
  setIsOnline: (online: boolean) => void;
  setActiveModal: (modal: ActiveModal) => void;
  setUpdateAvailable: (available: boolean) => void;
  setNewlyUnlockedFinish: (finish: DiscFinishId | null) => void;
  setCachedPacks: (packs: string[]) => void;
  setStorageUsedBytes: (bytes: number) => void;
  setToastMessage: (message: string | null) => void;
  recordMatchOutcome: (outcome: MatchOutcomeInput) => DiscFinishId | null;
  resetMatchState: (startingPlayer?: PlayerId) => void;
  refreshStorageInfo: () => Promise<void>;
  clearCachedThemes: () => Promise<void>;
}

function getInitialOnlineState(): boolean {
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine;
  }
  return true;
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  settings: {
    ...DEFAULT_SETTINGS,
    player: { ...DEFAULT_SETTINGS.player },
  },
  stats: {
    ...DEFAULT_STATS,
    unlockedFinishes: [...DEFAULT_STATS.unlockedFinishes],
  },
  phase: 'IDLE_TURN',
  activePlayer: 1,
  winner: null,
  selectedColumn: 3,
  rendererName: 'loading',
  isOnline: getInitialOnlineState(),
  activeModal: 'none',
  updateAvailable: false,
  newlyUnlockedFinish: null,
  cachedPacks: [...ALWAYS_READY_PACKS],
  storageUsedBytes: 0,
  toastMessage: null,

  hydrate: async () => {
    const [settings, stats, storedPacks] = await Promise.all([
      loadSettings(),
      loadStats(),
      loadCachedPacks(),
    ]);
    await assetPackManager.init();
    const storageUsedBytes = await assetPackManager.getStorageUsageBytes();
    const mergedPacks = Array.from(new Set([...ALWAYS_READY_PACKS, ...storedPacks, ...assetPackManager.getCachedPackIds()]));

    set({
      settings: {
        ...settings,
        player: {
          ...settings.player,
          p1Name: sanitizePlayerName(settings.player.p1Name, DEFAULT_SETTINGS.player.p1Name),
          p2Name: sanitizePlayerName(
            settings.player.p2Name,
            settings.player.p2Type === 'ai' ? 'ChaukaAI' : DEFAULT_SETTINGS.player.p2Name,
          ),
        },
      },
      stats,
      cachedPacks: mergedPacks,
      storageUsedBytes,
    });
  },

  updateSettings: (partial) => {
    const current = get().settings;
    const nextPlayer = partial.player
      ? {
          ...current.player,
          ...partial.player,
          p1Name: sanitizePlayerName(
            partial.player.p1Name ?? current.player.p1Name,
            DEFAULT_SETTINGS.player.p1Name,
          ),
          p2Name: sanitizePlayerName(
            partial.player.p2Name ?? current.player.p2Name,
            (partial.player.p2Type ?? current.player.p2Type) === 'ai'
              ? 'ChaukaAI'
              : DEFAULT_SETTINGS.player.p2Name,
          ),
        }
      : current.player;

    const next: GameSettings = {
      ...current,
      ...partial,
      player: nextPlayer,
    };

    set({ settings: next });
    void saveSettings(next);
  },

  updatePlayerSettings: (partial) => {
    const current = get().settings;
    const nextP2Type = partial.p2Type ?? current.player.p2Type;
    const p1Name =
      partial.p1Name !== undefined
        ? sanitizePlayerName(partial.p1Name, DEFAULT_SETTINGS.player.p1Name)
        : current.player.p1Name;
    const p2Name =
      partial.p2Name !== undefined
        ? sanitizePlayerName(
            partial.p2Name,
            nextP2Type === 'ai' ? 'ChaukaAI' : DEFAULT_SETTINGS.player.p2Name,
          )
        : current.player.p2Name;

    const next: GameSettings = {
      ...current,
      player: {
        ...current.player,
        ...partial,
        p1Name,
        p2Name,
      },
    };

    set({ settings: next });
    void saveSettings(next);
  },

  setStats: (stats) => {
    set({ stats });
    void saveStats(stats);
  },

  setPhase: (phase) => set({ phase }),
  setActivePlayer: (activePlayer) => set({ activePlayer }),
  setWinner: (winner) => set({ winner }),
  setSelectedColumn: (selectedColumn) => set({ selectedColumn: Math.max(0, Math.min(6, selectedColumn)) }),
  setRendererName: (rendererName) => set({ rendererName }),
  setIsOnline: (isOnline) => set({ isOnline }),
  setActiveModal: (activeModal) => set({ activeModal }),
  setUpdateAvailable: (updateAvailable) => set({ updateAvailable }),
  setNewlyUnlockedFinish: (newlyUnlockedFinish) => set({ newlyUnlockedFinish }),
  setCachedPacks: (cachedPacks) => set({ cachedPacks }),
  setStorageUsedBytes: (storageUsedBytes) => set({ storageUsedBytes }),
  setToastMessage: (toastMessage) => set({ toastMessage }),

  recordMatchOutcome: ({ winner, hardAiWin = false }) => {
    const { stats, settings } = get();
    const isP1Win = winner === 1;
    const isWin = winner === 1 || winner === 2;
    const didWinHardAi =
      hardAiWin ||
      (isP1Win && settings.player.p2Type === 'ai' && settings.player.aiDifficulty === 'hard');

    const currentWinStreak = isP1Win ? stats.currentWinStreak + 1 : 0;
    const bestWinStreak = Math.max(stats.bestWinStreak, currentWinStreak);
    const totalChaukas = isWin ? stats.totalChaukas + 1 : stats.totalChaukas;
    const hardAiWins = didWinHardAi ? stats.hardAiWins + 1 : stats.hardAiWins;
    const totalMatches = stats.totalMatches + 1;

    const baseStats: PlayerStats = {
      ...stats,
      currentWinStreak,
      bestWinStreak,
      totalChaukas,
      hardAiWins,
      totalMatches,
    };

    const { unlockedFinishes, newlyUnlocked } = evaluateUnlocks(baseStats, didWinHardAi);
    const nextStats: PlayerStats = {
      ...baseStats,
      unlockedFinishes,
    };

    set({
      stats: nextStats,
      winner,
      phase: winner === null ? 'MATCH_DRAW' : 'MATCH_WON',
      newlyUnlockedFinish: newlyUnlocked,
    });
    void saveStats(nextStats);

    return newlyUnlocked;
  },

  resetMatchState: (startingPlayer = 1) => {
    set({
      phase: 'IDLE_TURN',
      activePlayer: startingPlayer,
      winner: null,
      selectedColumn: 3,
      newlyUnlockedFinish: null,
    });
  },

  refreshStorageInfo: async () => {
    const bytes = await assetPackManager.getStorageUsageBytes();
    set({
      storageUsedBytes: bytes,
      cachedPacks: assetPackManager.getCachedPackIds(),
    });
  },

  clearCachedThemes: async () => {
    await assetPackManager.clearCachedThemes();
    const bytes = await assetPackManager.getStorageUsageBytes();
    set({
      cachedPacks: assetPackManager.getCachedPackIds(),
      storageUsedBytes: bytes,
      toastMessage: 'Cached themes cleared. Built-in packs remain ready offline.',
    });
  },
}));
