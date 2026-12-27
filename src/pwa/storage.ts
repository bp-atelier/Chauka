import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { GameSettings, PlayerStats } from '../types/contracts';

const DB_NAME = 'chauka-db';
const DB_VERSION = 1;

const SETTINGS_KEY = 'current';
const STATS_KEY = 'current';
const PACKS_KEY = 'cached';

interface ChaukaDB extends DBSchema {
  settings: {
    key: string;
    value: GameSettings;
  };
  stats: {
    key: string;
    value: PlayerStats;
  };
  packs: {
    key: string;
    value: string[];
  };
}

export const DEFAULT_SETTINGS: GameSettings = {
  player: {
    p1Name: 'Player 1',
    p2Name: 'Player 2',
    p2Type: 'human',
    aiDifficulty: 'normal',
    aiTurnOrder: 'after',
  },
  soundEffectsEnabled: true,
  musicTrack: 'indian_classical',
  location: 'park',
  graphicsQuality: 'auto',
  discFinish: 'classic_vibrant',
};

export const DEFAULT_STATS: PlayerStats = {
  currentWinStreak: 0,
  bestWinStreak: 0,
  totalChaukas: 0,
  hardAiWins: 0,
  totalMatches: 0,
  unlockedFinishes: ['classic_vibrant'],
};

let dbPromise: Promise<IDBPDatabase<ChaukaDB>> | null = null;

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function getDb(): Promise<IDBPDatabase<ChaukaDB>> {
  if (!dbPromise) {
    dbPromise = openDB<ChaukaDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings');
        }
        if (!db.objectStoreNames.contains('stats')) {
          db.createObjectStore('stats');
        }
        if (!db.objectStoreNames.contains('packs')) {
          db.createObjectStore('packs');
        }
      },
    });
  }
  return dbPromise;
}

function cloneDefaultSettings(): GameSettings {
  return {
    ...DEFAULT_SETTINGS,
    player: { ...DEFAULT_SETTINGS.player },
  };
}

function cloneDefaultStats(): PlayerStats {
  return {
    ...DEFAULT_STATS,
    unlockedFinishes: [...DEFAULT_STATS.unlockedFinishes],
  };
}

export async function loadSettings(): Promise<GameSettings> {
  if (!isIndexedDbAvailable()) {
    return cloneDefaultSettings();
  }
  try {
    const db = await getDb();
    const stored = await db.get('settings', SETTINGS_KEY);
    if (!stored) {
      return cloneDefaultSettings();
    }
    return {
      ...cloneDefaultSettings(),
      ...stored,
      player: {
        ...DEFAULT_SETTINGS.player,
        ...stored.player,
      },
    };
  } catch {
    return cloneDefaultSettings();
  }
}

export async function saveSettings(settings: GameSettings): Promise<void> {
  if (!isIndexedDbAvailable()) {
    return;
  }
  try {
    const db = await getDb();
    await db.put('settings', settings, SETTINGS_KEY);
  } catch {
    // Ignore storage write failures (e.g., private browsing quota limits).
  }
}

export async function loadStats(): Promise<PlayerStats> {
  if (!isIndexedDbAvailable()) {
    return cloneDefaultStats();
  }
  try {
    const db = await getDb();
    const stored = await db.get('stats', STATS_KEY);
    if (!stored) {
      return cloneDefaultStats();
    }
    const unlocked = Array.isArray(stored.unlockedFinishes)
      ? Array.from(new Set(['classic_vibrant' as const, ...stored.unlockedFinishes]))
      : ['classic_vibrant' as const];
    return {
      ...cloneDefaultStats(),
      ...stored,
      unlockedFinishes: unlocked,
    };
  } catch {
    return cloneDefaultStats();
  }
}

export async function saveStats(stats: PlayerStats): Promise<void> {
  if (!isIndexedDbAvailable()) {
    return;
  }
  try {
    const db = await getDb();
    await db.put('stats', stats, STATS_KEY);
  } catch {
    // Ignore storage write failures.
  }
}

export async function loadCachedPacks(): Promise<string[]> {
  if (!isIndexedDbAvailable()) {
    return [];
  }
  try {
    const db = await getDb();
    const stored = await db.get('packs', PACKS_KEY);
    return Array.isArray(stored) ? [...stored] : [];
  } catch {
    return [];
  }
}

export async function saveCachedPacks(packs: string[]): Promise<void> {
  if (!isIndexedDbAvailable()) {
    return;
  }
  try {
    const db = await getDb();
    await db.put('packs', Array.from(new Set(packs)), PACKS_KEY);
  } catch {
    // Ignore storage write failures.
  }
}
