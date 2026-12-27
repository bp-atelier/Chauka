export type PlayerId = 1 | 2;
export type OpponentType = 'human' | 'ai';
export type AiDifficulty = 'easy' | 'normal' | 'hard';
export type AiTurnOrder = 'first' | 'after';
export type GraphicsQuality = 'auto' | 'high' | 'battery_saver';

export type LocationId =
  | 'park'
  | 'cafe'
  | 'living_room'
  | 'conference_hall'
  | 'stadium';

export type MusicTrackId =
  | 'indian_classical'
  | 'serene'
  | 'country'
  | 'rock'
  | 'edm'
  | 'jazz'
  | 'hip_hop'
  | 'lofi'
  | 'none';

export type DiscFinishId =
  | 'classic_vibrant'
  | 'carved_teak'
  | 'brushed_brass'
  | 'frosted_glass'
  | 'glowing_neon';

export interface PlayerSettings {
  p1Name: string;              // Max 8 chars, default "Player 1"
  p2Name: string;              // Max 8 chars, default "Player 2" (or "Chauka AI")
  p2Type: OpponentType;        // 'human' | 'ai'
  aiDifficulty: AiDifficulty;  // Visible only when p2Type === 'ai'
  aiTurnOrder: AiTurnOrder;    // 'first' (AI goes 1st) | 'after' (P1 goes 1st)
}

export interface GameSettings {
  player: PlayerSettings;
  soundEffectsEnabled: boolean;
  musicTrack: MusicTrackId;
  location: LocationId;
  graphicsQuality: GraphicsQuality;
  discFinish: DiscFinishId;
}

export interface PlayerStats {
  currentWinStreak: number;
  bestWinStreak: number;
  totalChaukas: number;
  hardAiWins: number;
  totalMatches: number;
  unlockedFinishes: DiscFinishId[];
}

export type MatchPhase =
  | 'IDLE_TURN'         // Waiting for active player column selection
  | 'AI_THINKING'       // Worker computing + AI hover/decoy animation (0.6s–1.4s)
  | 'DISC_DROPPING'     // Gravity + bounce animation in progress (input locked)
  | 'MATCH_WON'         // Sequential 4-disc highlight, confetti, victory banner
  | 'MATCH_DRAW';       // Sad SFX, draw banner

export interface MoveResult {
  column: number;                      // 0..6 (A..G, default highlight is 3 = D)
  row: number;                         // 0 (bottom) .. 5 (top)
  player: PlayerId;
  status: 'ongoing' | 'win' | 'draw';
  winningCells?: Array<[number, number]>; // Exactly 4 [col, row] pairs on win
  activeThreats: Array<{ player: PlayerId; column: number; row: number }>;
}
