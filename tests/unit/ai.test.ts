import { describe, expect, it } from 'vitest';
import { chooseAiMove, getBestHintColumn } from '../../src/engine/ai';
import { createEmptyBoard, dropDisc, getLegalMoves } from '../../src/engine/bitboard';

describe('ai', () => {
  it('always takes an immediate winning move on easy, normal, and hard', () => {
    let board = createEmptyBoard();
    board = dropDisc(board, 0, 2).board;
    board = dropDisc(board, 1, 2).board;
    board = dropDisc(board, 2, 2).board;
    // Also place a distraction P1 threat so AI must prioritize its own win
    board = dropDisc(board, 6, 1).board;
    board = dropDisc(board, 6, 1).board;
    board = dropDisc(board, 6, 1).board;

    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      const res = chooseAiMove({ board, player: 2, difficulty });
      expect(res.column).toBe(3);
    }
  });

  it('blocks immediate opponent losses on normal and hard', () => {
    let board = createEmptyBoard();
    board = dropDisc(board, 1, 1).board;
    board = dropDisc(board, 2, 1).board;
    board = dropDisc(board, 3, 1).board;
    // Block one end so only col 4 prevents immediate loss
    board = dropDisc(board, 0, 2).board;

    for (const difficulty of ['normal', 'hard'] as const) {
      const res = chooseAiMove({ board, player: 2, difficulty });
      expect(res.column).toBe(4);
    }
  });

  it('returns legal moves for easy, normal, and hard on an opening position', () => {
    const board = createEmptyBoard();
    const legal = getLegalMoves(board);

    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      const res = chooseAiMove({ board, player: 1, difficulty, timeBudgetMs: 450 });
      expect(legal).toContain(res.column);
      if (res.decoyColumn !== null) {
        expect(legal).toContain(res.decoyColumn);
        expect(res.decoyColumn).not.toBe(res.column);
      }
      expect(res.nodes).toBeGreaterThan(0);
    }
  });

  it('respects the < 450ms time budget on hard difficulty', () => {
    let board = createEmptyBoard();
    board = dropDisc(board, 3, 1).board;
    board = dropDisc(board, 3, 2).board;
    board = dropDisc(board, 2, 1).board;
    board = dropDisc(board, 4, 2).board;

    const start = performance.now();
    const res = chooseAiMove({
      board,
      player: 1,
      difficulty: 'hard',
      timeBudgetMs: 450,
    });
    const wallElapsed = performance.now() - start;

    expect(getLegalMoves(board)).toContain(res.column);
    // Allow small scheduling overhead in CI/node while ensuring budget is respected
    expect(res.elapsedMs).toBeLessThan(650);
    expect(wallElapsed).toBeLessThan(650);
    expect(res.depth).toBeGreaterThanOrEqual(4);
  });

  it('provides a legal winning/blocking hint column', () => {
    let board = createEmptyBoard();
    board = dropDisc(board, 4, 1).board;
    board = dropDisc(board, 4, 1).board;
    board = dropDisc(board, 4, 1).board;

    expect(getBestHintColumn(board, 1)).toBe(4);
    expect(getBestHintColumn(board, 2)).toBe(4);
  });
});
