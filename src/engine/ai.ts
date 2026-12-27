import type { AiDifficulty, PlayerId } from '../types/contracts';
import {
  BOARD_HEIGHT_STRIDE,
  COLS,
  MAX_MOVES,
  ROWS,
  ZOBRIST_P1,
  ZOBRIST_P2,
  checkWinMask,
  getLegalMoves,
  zobristHash,
  type BitboardState,
} from './bitboard';

export interface AiMoveRequest {
  board: BitboardState;
  player: PlayerId;
  difficulty: AiDifficulty;
  timeBudgetMs?: number;
}

export interface AiMoveResponse {
  column: number;
  decoyColumn: number | null;
  score: number;
  depth: number;
  nodes: number;
  elapsedMs: number;
}

interface TTEntry {
  depth: number;
  score: number;
  flag: 0 | 1 | 2; // 0 = EXACT, 1 = LOWERBOUND, 2 = UPPERBOUND
  bestCol: number;
}

const CENTER_ORDER: readonly number[] = [3, 2, 4, 1, 5, 0, 6];
const WIN_SCORE = 100_000;
const TT_MAX_SIZE = 200_000;
const SIDE_TO_MOVE_KEY = 0x517cc1b727220a95n;

// Precompute column bitmasks and center weights for fast heuristic evaluation.
const CENTER_MASK: bigint = (() => {
  let m = 0n;
  for (let row = 0; row < ROWS; row++) {
    m |= 1n << BigInt(3 * BOARD_HEIGHT_STRIDE + row);
  }
  return m;
})();

const NEAR_CENTER_MASK: bigint = (() => {
  let m = 0n;
  for (const col of [2, 4]) {
    for (let row = 0; row < ROWS; row++) {
      m |= 1n << BigInt(col * BOARD_HEIGHT_STRIDE + row);
    }
  }
  return m;
})();

// All 69 winning 4-in-a-row line masks.
const WIN_LINES: readonly bigint[] = (() => {
  const lines: bigint[] = [];
  // Horizontal
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col <= COLS - 4; col++) {
      let m = 0n;
      for (let i = 0; i < 4; i++) {
        m |= 1n << BigInt((col + i) * BOARD_HEIGHT_STRIDE + row);
      }
      lines.push(m);
    }
  }
  // Vertical
  for (let col = 0; col < COLS; col++) {
    for (let row = 0; row <= ROWS - 4; row++) {
      let m = 0n;
      for (let i = 0; i < 4; i++) {
        m |= 1n << BigInt(col * BOARD_HEIGHT_STRIDE + (row + i));
      }
      lines.push(m);
    }
  }
  // Diagonal /
  for (let col = 0; col <= COLS - 4; col++) {
    for (let row = 0; row <= ROWS - 4; row++) {
      let m = 0n;
      for (let i = 0; i < 4; i++) {
        m |= 1n << BigInt((col + i) * BOARD_HEIGHT_STRIDE + (row + i));
      }
      lines.push(m);
    }
  }
  // Diagonal \
  for (let col = 0; col <= COLS - 4; col++) {
    for (let row = 3; row < ROWS; row++) {
      let m = 0n;
      for (let i = 0; i < 4; i++) {
        m |= 1n << BigInt((col + i) * BOARD_HEIGHT_STRIDE + (row - i));
      }
      lines.push(m);
    }
  }
  return lines;
})();

// Precompute bitmask for each row (useful if needed) and popcount for small patterns.
function popcount64(x: bigint): number {
  let count = 0;
  let v = x;
  while (v !== 0n) {
    v &= v - 1n;
    count++;
  }
  return count;
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function opponentOf(player: PlayerId): PlayerId {
  return player === 1 ? 2 : 1;
}

function evaluateMaskPosition(myMask: bigint, oppMask: bigint): number {
  let score = 0;

  // Center column preference
  score += popcount64(myMask & CENTER_MASK) * 14;
  score -= popcount64(oppMask & CENTER_MASK) * 14;
  score += popcount64(myMask & NEAR_CENTER_MASK) * 5;
  score -= popcount64(oppMask & NEAR_CENTER_MASK) * 5;

  // Score all 69 potential 4-in-a-row windows
  let myThreats = 0;
  let oppThreats = 0;
  for (let i = 0; i < WIN_LINES.length; i++) {
    const line = WIN_LINES[i];
    const myHits = myMask & line;
    const oppHits = oppMask & line;
    if (myHits !== 0n && oppHits !== 0n) {
      continue;
    }
    if (myHits !== 0n) {
      const count = popcount64(myHits);
      if (count === 3) {
        score += 45;
        myThreats++;
      } else if (count === 2) {
        score += 9;
      } else {
        score += 1;
      }
    } else if (oppHits !== 0n) {
      const count = popcount64(oppHits);
      if (count === 3) {
        score -= 48;
        oppThreats++;
      } else if (count === 2) {
        score -= 9;
      } else {
        score -= 1;
      }
    }
  }

  // Strong bonus for double threats
  if (myThreats >= 2) {
    score += 120 * (myThreats - 1);
  }
  if (oppThreats >= 2) {
    score -= 130 * (oppThreats - 1);
  }

  return score;
}

function findImmediateWinCol(mask: bigint, heights: number[]): number {
  for (let i = 0; i < CENTER_ORDER.length; i++) {
    const col = CENTER_ORDER[i];
    const row = heights[col];
    if (row >= ROWS) continue;
    const bit = 1n << BigInt(col * BOARD_HEIGHT_STRIDE + row);
    if (checkWinMask(mask | bit)) {
      return col;
    }
  }
  return -1;
}

function givesOpponentImmediateWin(
  myMask: bigint,
  oppMask: bigint,
  heights: number[],
  col: number,
): boolean {
  const row = heights[col];
  if (row >= ROWS) return false;
  const nextRow = row + 1;
  if (nextRow >= ROWS) return false;
  const nextBit = 1n << BigInt(col * BOARD_HEIGHT_STRIDE + nextRow);
  void myMask;
  return checkWinMask(oppMask | nextBit);
}

interface SearchContext {
  heights: number[];
  p1Mask: bigint;
  p2Mask: bigint;
  moveCount: number;
  hash: bigint;
  nodes: number;
  deadline: number;
  aborted: boolean;
  tt: Map<bigint, TTEntry>;
}

function negamax(
  ctx: SearchContext,
  depth: number,
  alpha: number,
  beta: number,
  player: PlayerId,
  ply: number,
): number {
  ctx.nodes++;
  if ((ctx.nodes & 1023) === 0 && nowMs() >= ctx.deadline) {
    ctx.aborted = true;
    return 0;
  }

  if (ctx.moveCount >= MAX_MOVES) {
    return 0;
  }

  const myMask = player === 1 ? ctx.p1Mask : ctx.p2Mask;
  const oppMask = player === 1 ? ctx.p2Mask : ctx.p1Mask;

  // Immediate win check
  for (let i = 0; i < CENTER_ORDER.length; i++) {
    const col = CENTER_ORDER[i];
    const row = ctx.heights[col];
    if (row >= ROWS) continue;
    const bit = 1n << BigInt(col * BOARD_HEIGHT_STRIDE + row);
    if (checkWinMask(myMask | bit)) {
      return WIN_SCORE - ply;
    }
  }

  if (depth === 0) {
    return evaluateMaskPosition(myMask, oppMask);
  }

  const origAlpha = alpha;
  const key = player === 1 ? ctx.hash : ctx.hash ^ SIDE_TO_MOVE_KEY;
  const ttEntry = ctx.tt.get(key);
  let ttBestCol = -1;
  if (ttEntry !== undefined) {
    ttBestCol = ttEntry.bestCol;
    if (ttEntry.depth >= depth) {
      if (ttEntry.flag === 0) return ttEntry.score;
      if (ttEntry.flag === 1 && ttEntry.score > alpha) alpha = ttEntry.score;
      else if (ttEntry.flag === 2 && ttEntry.score < beta) beta = ttEntry.score;
      if (alpha >= beta) return ttEntry.score;
    }
  }

  // Order moves: TT best move first, then center-first order
  const moves: number[] = [];
  if (ttBestCol >= 0 && ctx.heights[ttBestCol] < ROWS) {
    moves.push(ttBestCol);
  }
  for (let i = 0; i < CENTER_ORDER.length; i++) {
    const c = CENTER_ORDER[i];
    if (c !== ttBestCol && ctx.heights[c] < ROWS) {
      moves.push(c);
    }
  }

  let bestScore = -Infinity;
  let bestCol = moves[0];
  const nextPlayer = opponentOf(player);
  const zobrist = player === 1 ? ZOBRIST_P1 : ZOBRIST_P2;

  for (let i = 0; i < moves.length; i++) {
    const col = moves[i];
    const row = ctx.heights[col];
    const idx = col * BOARD_HEIGHT_STRIDE + row;
    const bit = 1n << BigInt(idx);

    if (player === 1) ctx.p1Mask |= bit;
    else ctx.p2Mask |= bit;
    ctx.heights[col] = row + 1;
    ctx.moveCount++;
    ctx.hash ^= zobrist[idx];

    const score = -negamax(ctx, depth - 1, -beta, -alpha, nextPlayer, ply + 1);

    ctx.hash ^= zobrist[idx];
    ctx.moveCount--;
    ctx.heights[col] = row;
    if (player === 1) ctx.p1Mask ^= bit;
    else ctx.p2Mask ^= bit;

    if (ctx.aborted) {
      return 0;
    }

    if (score > bestScore) {
      bestScore = score;
      bestCol = col;
    }
    if (score > alpha) {
      alpha = score;
    }
    if (alpha >= beta) {
      break;
    }
  }

  let flag: 0 | 1 | 2 = 0;
  if (bestScore <= origAlpha) flag = 2;
  else if (bestScore >= beta) flag = 1;

  if (ctx.tt.size < TT_MAX_SIZE) {
    ctx.tt.set(key, { depth, score: bestScore, flag, bestCol });
  }

  return bestScore;
}

function scoreRootMoves(
  ctx: SearchContext,
  depth: number,
  player: PlayerId,
): Array<{ col: number; score: number }> {
  const results: Array<{ col: number; score: number }> = [];
  const nextPlayer = opponentOf(player);
  const zobrist = player === 1 ? ZOBRIST_P1 : ZOBRIST_P2;

  for (let i = 0; i < CENTER_ORDER.length; i++) {
    const col = CENTER_ORDER[i];
    const row = ctx.heights[col];
    if (row >= ROWS) continue;

    const idx = col * BOARD_HEIGHT_STRIDE + row;
    const bit = 1n << BigInt(idx);

    if (player === 1) ctx.p1Mask |= bit;
    else ctx.p2Mask |= bit;
    ctx.heights[col] = row + 1;
    ctx.moveCount++;
    ctx.hash ^= zobrist[idx];

    const score = -negamax(ctx, depth - 1, -WIN_SCORE * 2, WIN_SCORE * 2, nextPlayer, 1);

    ctx.hash ^= zobrist[idx];
    ctx.moveCount--;
    ctx.heights[col] = row;
    if (player === 1) ctx.p1Mask ^= bit;
    else ctx.p2Mask ^= bit;

    if (ctx.aborted) {
      return results;
    }
    results.push({ col, score });
  }

  results.sort((a, b) => b.score - a.score);
  return results;
}

function pickDecoyColumn(legalMoves: number[], chosenCol: number): number | null {
  const others = legalMoves.filter((c) => c !== chosenCol);
  if (others.length === 0) return null;
  return others[Math.floor(Math.random() * others.length)];
}

export function chooseAiMove(req: AiMoveRequest): AiMoveResponse {
  const start = nowMs();
  const { board, player, difficulty } = req;
  const legalMoves = getLegalMoves(board);

  if (legalMoves.length === 0) {
    return {
      column: -1,
      decoyColumn: null,
      score: 0,
      depth: 0,
      nodes: 0,
      elapsedMs: nowMs() - start,
    };
  }

  const myMask = player === 1 ? board.p1Mask : board.p2Mask;
  const oppMask = player === 1 ? board.p2Mask : board.p1Mask;

  // 1. Always take an immediate winning move.
  const winCol = findImmediateWinCol(myMask, board.heights);
  if (winCol !== -1) {
    return {
      column: winCol,
      decoyColumn: null,
      score: WIN_SCORE,
      depth: 1,
      nodes: legalMoves.length,
      elapsedMs: nowMs() - start,
    };
  }

  // 2. Check immediate opponent threats.
  const blockCol = findImmediateWinCol(oppMask, board.heights);

  if (difficulty === 'easy') {
    if (blockCol !== -1 && Math.random() < 0.5) {
      return {
        column: blockCol,
        decoyColumn: null,
        score: 0,
        depth: 1,
        nodes: legalMoves.length,
        elapsedMs: nowMs() - start,
      };
    }

    // 30% chance to pick a random valid non-losing move.
    if (Math.random() < 0.3) {
      const safeMoves = legalMoves.filter(
        (c) => !givesOpponentImmediateWin(myMask, oppMask, board.heights, c),
      );
      const pool = safeMoves.length > 0 ? safeMoves : legalMoves;
      const col = pool[Math.floor(Math.random() * pool.length)];
      return {
        column: col,
        decoyColumn: null,
        score: 0,
        depth: 2,
        nodes: legalMoves.length,
        elapsedMs: nowMs() - start,
      };
    }

    const ctx: SearchContext = {
      heights: [...board.heights],
      p1Mask: board.p1Mask,
      p2Mask: board.p2Mask,
      moveCount: board.moveCount,
      hash: zobristHash(board),
      nodes: 0,
      deadline: start + (req.timeBudgetMs ?? 200),
      aborted: false,
      tt: new Map<bigint, TTEntry>(),
    };
    const scored = scoreRootMoves(ctx, 2, player);
    const best = scored[0] ?? { col: legalMoves[0], score: 0 };
    return {
      column: best.col,
      decoyColumn: null,
      score: best.score,
      depth: 2,
      nodes: ctx.nodes,
      elapsedMs: nowMs() - start,
    };
  }

  // Normal and Hard always block immediate 1-move losses.
  if (blockCol !== -1) {
    const decoy =
      difficulty === 'hard' && Math.random() < 0.4
        ? pickDecoyColumn(legalMoves, blockCol)
        : null;
    return {
      column: blockCol,
      decoyColumn: decoy,
      score: -50,
      depth: 1,
      nodes: legalMoves.length,
      elapsedMs: nowMs() - start,
    };
  }

  const ctx: SearchContext = {
    heights: [...board.heights],
    p1Mask: board.p1Mask,
    p2Mask: board.p2Mask,
    moveCount: board.moveCount,
    hash: zobristHash(board),
    nodes: 0,
    deadline: start + (req.timeBudgetMs ?? (difficulty === 'hard' ? 450 : 300)),
    aborted: false,
    tt: new Map<bigint, TTEntry>(),
  };

  if (difficulty === 'normal') {
    const targetDepth = Math.min(5, MAX_MOVES - board.moveCount);
    const scored = scoreRootMoves(ctx, targetDepth, player);
    if (scored.length === 0) {
      return {
        column: CENTER_ORDER.find((c) => board.heights[c] < ROWS) ?? legalMoves[0],
        decoyColumn: null,
        score: 0,
        depth: 0,
        nodes: ctx.nodes,
        elapsedMs: nowMs() - start,
      };
    }

    // Slight jitter among near-equal moves (within 10 points).
    const topScore = scored[0].score;
    const nearEqual = scored.filter((m) => topScore - m.score <= 10);
    const chosen = nearEqual[Math.floor(Math.random() * nearEqual.length)];
    return {
      column: chosen.col,
      decoyColumn: null,
      score: chosen.score,
      depth: targetDepth,
      nodes: ctx.nodes,
      elapsedMs: nowMs() - start,
    };
  }

  // Hard: iterative deepening up to depth 10, strictly capped by timeBudgetMs (default 450ms).
  const maxDepth = Math.min(10, MAX_MOVES - board.moveCount);
  let bestCol = CENTER_ORDER.find((c) => board.heights[c] < ROWS) ?? legalMoves[0];
  let bestScore = 0;
  let completedDepth = 0;

  for (let d = 1; d <= maxDepth; d++) {
    if (nowMs() >= ctx.deadline) break;
    const scored = scoreRootMoves(ctx, d, player);
    if (ctx.aborted || scored.length === 0) {
      break;
    }
    bestCol = scored[0].col;
    bestScore = scored[0].score;
    completedDepth = d;
    if (bestScore >= WIN_SCORE - 20) {
      break;
    }
  }

  const isTactical = Math.abs(bestScore) >= 40;
  const decoyColumn =
    isTactical && Math.random() < 0.4 ? pickDecoyColumn(legalMoves, bestCol) : null;

  return {
    column: bestCol,
    decoyColumn,
    score: bestScore,
    depth: completedDepth,
    nodes: ctx.nodes,
    elapsedMs: nowMs() - start,
  };
}

export function getBestHintColumn(board: BitboardState, player: PlayerId): number {
  const legalMoves = getLegalMoves(board);
  if (legalMoves.length === 0) {
    return -1;
  }

  const myMask = player === 1 ? board.p1Mask : board.p2Mask;
  const oppMask = player === 1 ? board.p2Mask : board.p1Mask;

  const winCol = findImmediateWinCol(myMask, board.heights);
  if (winCol !== -1) return winCol;

  const blockCol = findImmediateWinCol(oppMask, board.heights);
  if (blockCol !== -1) return blockCol;

  const ctx: SearchContext = {
    heights: [...board.heights],
    p1Mask: board.p1Mask,
    p2Mask: board.p2Mask,
    moveCount: board.moveCount,
    hash: zobristHash(board),
    nodes: 0,
    deadline: nowMs() + 250,
    aborted: false,
    tt: new Map<bigint, TTEntry>(),
  };

  const depth = Math.min(5, MAX_MOVES - board.moveCount);
  const scored = scoreRootMoves(ctx, depth, player);
  return scored[0]?.col ?? CENTER_ORDER.find((c) => board.heights[c] < ROWS) ?? legalMoves[0];
}
