import type { MoveResult, PlayerId } from '../types/contracts';

export const COLS = 7;
export const ROWS = 6;
export const BOARD_HEIGHT_STRIDE = 7;
export const DEFAULT_COLUMN = 3;
export const MAX_MOVES = COLS * ROWS;

export interface BitboardState {
  p1Mask: bigint;
  p2Mask: bigint;
  heights: number[];
  moveCount: number;
  lastMove: { column: number; row: number; player: PlayerId } | null;
}

const WIN_DIRECTIONS: ReadonlyArray<{
  shift: bigint;
  dCol: number;
  dRow: number;
}> = [
  { shift: 7n, dCol: 1, dRow: 0 }, // Horizontal
  { shift: 1n, dCol: 0, dRow: 1 }, // Vertical
  { shift: 8n, dCol: 1, dRow: 1 }, // Diagonal /
  { shift: 6n, dCol: 1, dRow: -1 }, // Diagonal \
];

function splitMix64(seed: bigint): bigint {
  let z = (seed + 0x9e3779b97f4a7c15n) & 0xffffffffffffffffn;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & 0xffffffffffffffffn;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & 0xffffffffffffffffn;
  return (z ^ (z >> 31n)) & 0xffffffffffffffffn;
}

function buildZobristTable(): [bigint[], bigint[]] {
  const tableP1: bigint[] = new Array<bigint>(COLS * BOARD_HEIGHT_STRIDE).fill(0n);
  const tableP2: bigint[] = new Array<bigint>(COLS * BOARD_HEIGHT_STRIDE).fill(0n);
  let seed = 0x434841554b4134n; // "CHAUKA4"
  for (let col = 0; col < COLS; col++) {
    for (let row = 0; row < ROWS; row++) {
      const idx = col * BOARD_HEIGHT_STRIDE + row;
      seed = splitMix64(seed);
      tableP1[idx] = seed;
      seed = splitMix64(seed);
      tableP2[idx] = seed;
    }
  }
  return [tableP1, tableP2];
}

export const [ZOBRIST_P1, ZOBRIST_P2] = buildZobristTable();

export function bitIndex(col: number, row: number): number {
  return col * BOARD_HEIGHT_STRIDE + row;
}

export function createEmptyBoard(): BitboardState {
  return {
    p1Mask: 0n,
    p2Mask: 0n,
    heights: [0, 0, 0, 0, 0, 0, 0],
    moveCount: 0,
    lastMove: null,
  };
}

export function cloneBoard(board: BitboardState): BitboardState {
  return {
    p1Mask: board.p1Mask,
    p2Mask: board.p2Mask,
    heights: [...board.heights],
    moveCount: board.moveCount,
    lastMove: board.lastMove ? { ...board.lastMove } : null,
  };
}

export function isValidColumn(board: BitboardState, col: number): boolean {
  return Number.isInteger(col) && col >= 0 && col < COLS && board.heights[col] < ROWS;
}

export function getNextRow(board: BitboardState, col: number): number {
  if (!Number.isInteger(col) || col < 0 || col >= COLS) {
    return -1;
  }
  const row = board.heights[col];
  return row < ROWS ? row : -1;
}

export function getLegalMoves(board: BitboardState): number[] {
  const moves: number[] = [];
  for (let col = 0; col < COLS; col++) {
    if (board.heights[col] < ROWS) {
      moves.push(col);
    }
  }
  return moves;
}

export function dropDisc(
  board: BitboardState,
  col: number,
  player: PlayerId,
): { board: BitboardState; row: number } {
  const row = getNextRow(board, col);
  if (row === -1) {
    throw new Error(`Invalid or full column: ${col}`);
  }
  const bit = 1n << BigInt(col * BOARD_HEIGHT_STRIDE + row);
  const heights = [...board.heights];
  heights[col] = row + 1;
  return {
    board: {
      p1Mask: player === 1 ? board.p1Mask | bit : board.p1Mask,
      p2Mask: player === 2 ? board.p2Mask | bit : board.p2Mask,
      heights,
      moveCount: board.moveCount + 1,
      lastMove: { column: col, row, player },
    },
    row,
  };
}

export function checkWinMask(mask: bigint): boolean {
  // Horizontal (shift 7)
  let m = mask & (mask >> 7n);
  if ((m & (m >> 14n)) !== 0n) return true;

  // Vertical (shift 1)
  m = mask & (mask >> 1n);
  if ((m & (m >> 2n)) !== 0n) return true;

  // Diagonal / (shift 8)
  m = mask & (mask >> 8n);
  if ((m & (m >> 16n)) !== 0n) return true;

  // Diagonal \ (shift 6)
  m = mask & (mask >> 6n);
  if ((m & (m >> 12n)) !== 0n) return true;

  return false;
}

export function findWinningCells(mask: bigint): Array<[number, number]> | undefined {
  for (const { shift, dCol, dRow } of WIN_DIRECTIONS) {
    const m = mask & (mask >> shift);
    const hit = m & (m >> (shift * 2n));
    if (hit !== 0n) {
      for (let col = 0; col < COLS; col++) {
        for (let row = 0; row < ROWS; row++) {
          const bit = 1n << BigInt(col * BOARD_HEIGHT_STRIDE + row);
          if ((hit & bit) !== 0n) {
            return [
              [col, row],
              [col + dCol, row + dRow],
              [col + dCol * 2, row + dRow * 2],
              [col + dCol * 3, row + dRow * 3],
            ];
          }
        }
      }
    }
  }
  return undefined;
}

export function isDraw(board: BitboardState): boolean {
  if (board.moveCount < MAX_MOVES) {
    return false;
  }
  return !checkWinMask(board.p1Mask) && !checkWinMask(board.p2Mask);
}

export function findActiveThreats(
  board: BitboardState,
): Array<{ player: PlayerId; column: number; row: number }> {
  const threats: Array<{ player: PlayerId; column: number; row: number }> = [];
  for (let col = 0; col < COLS; col++) {
    const row = board.heights[col];
    if (row >= ROWS) {
      continue;
    }
    const bit = 1n << BigInt(col * BOARD_HEIGHT_STRIDE + row);
    if (checkWinMask(board.p1Mask | bit)) {
      threats.push({ player: 1, column: col, row });
    }
    if (checkWinMask(board.p2Mask | bit)) {
      threats.push({ player: 2, column: col, row });
    }
  }
  return threats;
}

export function evaluateMoveResult(
  board: BitboardState,
  col: number,
  row: number,
  player: PlayerId,
): MoveResult {
  const mask = player === 1 ? board.p1Mask : board.p2Mask;
  const winningCells = findWinningCells(mask);
  if (winningCells) {
    return {
      column: col,
      row,
      player,
      status: 'win',
      winningCells,
      activeThreats: [],
    };
  }
  if (board.moveCount >= MAX_MOVES) {
    return {
      column: col,
      row,
      player,
      status: 'draw',
      activeThreats: [],
    };
  }
  return {
    column: col,
    row,
    player,
    status: 'ongoing',
    activeThreats: findActiveThreats(board),
  };
}

export function getCellOwner(board: BitboardState, col: number, row: number): PlayerId | 0 {
  if (col < 0 || col >= COLS || row < 0 || row >= ROWS) {
    return 0;
  }
  const bit = 1n << BigInt(col * BOARD_HEIGHT_STRIDE + row);
  if ((board.p1Mask & bit) !== 0n) return 1;
  if ((board.p2Mask & bit) !== 0n) return 2;
  return 0;
}

export function zobristHash(board: BitboardState): bigint {
  let hash = 0n;
  for (let col = 0; col < COLS; col++) {
    const height = board.heights[col];
    for (let row = 0; row < height; row++) {
      const idx = col * BOARD_HEIGHT_STRIDE + row;
      const bit = 1n << BigInt(idx);
      if ((board.p1Mask & bit) !== 0n) {
        hash ^= ZOBRIST_P1[idx];
      } else if ((board.p2Mask & bit) !== 0n) {
        hash ^= ZOBRIST_P2[idx];
      }
    }
  }
  return hash;
}
