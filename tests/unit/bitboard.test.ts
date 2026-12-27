import { describe, expect, it } from 'vitest';
import {
  BOARD_HEIGHT_STRIDE,
  COLS,
  DEFAULT_COLUMN,
  ROWS,
  checkWinMask,
  cloneBoard,
  createEmptyBoard,
  dropDisc,
  evaluateMoveResult,
  findActiveThreats,
  findWinningCells,
  getCellOwner,
  getLegalMoves,
  getNextRow,
  isDraw,
  isValidColumn,
  zobristHash,
} from '../../src/engine/bitboard';

describe('bitboard', () => {
  it('exports expected board constants and initializes an empty board', () => {
    expect(COLS).toBe(7);
    expect(ROWS).toBe(6);
    expect(BOARD_HEIGHT_STRIDE).toBe(7);
    expect(DEFAULT_COLUMN).toBe(3);

    const board = createEmptyBoard();
    expect(board.p1Mask).toBe(0n);
    expect(board.p2Mask).toBe(0n);
    expect(board.heights).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(board.moveCount).toBe(0);
    expect(board.lastMove).toBeNull();
    expect(getLegalMoves(board)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(isDraw(board)).toBe(false);
  });

  it('drops discs immutably and rejects full or out-of-range columns', () => {
    let board = createEmptyBoard();
    const copy = cloneBoard(board);

    for (let r = 0; r < ROWS; r++) {
      expect(getNextRow(board, 2)).toBe(r);
      expect(isValidColumn(board, 2)).toBe(true);
      const res = dropDisc(board, 2, r % 2 === 0 ? 1 : 2);
      expect(res.row).toBe(r);
      board = res.board;
    }

    // Original clone must remain untouched
    expect(copy.moveCount).toBe(0);
    expect(copy.heights[2]).toBe(0);

    expect(getNextRow(board, 2)).toBe(-1);
    expect(isValidColumn(board, 2)).toBe(false);
    expect(isValidColumn(board, -1)).toBe(false);
    expect(isValidColumn(board, 7)).toBe(false);
    expect(getLegalMoves(board)).toEqual([0, 1, 3, 4, 5, 6]);
    expect(() => dropDisc(board, 2, 1)).toThrow();
    expect(getCellOwner(board, 2, 0)).toBe(1);
    expect(getCellOwner(board, 2, 1)).toBe(2);
    expect(getCellOwner(board, 0, 0)).toBe(0);
  });

  it('detects horizontal wins and returns exact 4 winning cells', () => {
    let board = createEmptyBoard();
    for (const col of [1, 2, 3, 4]) {
      board = dropDisc(board, col, 1).board;
    }
    expect(checkWinMask(board.p1Mask)).toBe(true);
    expect(checkWinMask(board.p2Mask)).toBe(false);
    const cells = findWinningCells(board.p1Mask);
    expect(cells).toEqual([
      [1, 0],
      [2, 0],
      [3, 0],
      [4, 0],
    ]);
  });

  it('detects vertical wins and returns exact 4 winning cells', () => {
    let board = createEmptyBoard();
    for (let i = 0; i < 4; i++) {
      board = dropDisc(board, 3, 2).board;
    }
    expect(checkWinMask(board.p2Mask)).toBe(true);
    const cells = findWinningCells(board.p2Mask);
    expect(cells).toEqual([
      [3, 0],
      [3, 1],
      [3, 2],
      [3, 3],
    ]);
  });

  it('detects / diagonal wins and returns exact 4 winning cells', () => {
    let board = createEmptyBoard();
    // Build (0,0), (1,1), (2,2), (3,3) for Player 1
    board = dropDisc(board, 0, 1).board;

    board = dropDisc(board, 1, 2).board;
    board = dropDisc(board, 1, 1).board;

    board = dropDisc(board, 2, 2).board;
    board = dropDisc(board, 2, 2).board;
    board = dropDisc(board, 2, 1).board;

    board = dropDisc(board, 3, 2).board;
    board = dropDisc(board, 3, 2).board;
    board = dropDisc(board, 3, 2).board;
    const { board: finalBoard, row } = dropDisc(board, 3, 1);

    expect(row).toBe(3);
    expect(checkWinMask(finalBoard.p1Mask)).toBe(true);
    expect(findWinningCells(finalBoard.p1Mask)).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 3],
    ]);
    const evalRes = evaluateMoveResult(finalBoard, 3, 3, 1);
    expect(evalRes.status).toBe('win');
    expect(evalRes.winningCells).toHaveLength(4);
  });

  it('detects \\ diagonal wins and returns exact 4 winning cells', () => {
    let board = createEmptyBoard();
    // Build (0,3), (1,2), (2,1), (3,0) for Player 2
    board = dropDisc(board, 3, 2).board;

    board = dropDisc(board, 2, 1).board;
    board = dropDisc(board, 2, 2).board;

    board = dropDisc(board, 1, 1).board;
    board = dropDisc(board, 1, 1).board;
    board = dropDisc(board, 1, 2).board;

    board = dropDisc(board, 0, 1).board;
    board = dropDisc(board, 0, 1).board;
    board = dropDisc(board, 0, 1).board;
    const { board: finalBoard, row } = dropDisc(board, 0, 2);

    expect(row).toBe(3);
    expect(checkWinMask(finalBoard.p2Mask)).toBe(true);
    expect(findWinningCells(finalBoard.p2Mask)).toEqual([
      [0, 3],
      [1, 2],
      [2, 1],
      [3, 0],
    ]);
  });

  it('does not falsely wrap wins across sentinel boundaries', () => {
    // Fill top of col 0 (row 5) and bottom of col 1 (rows 0, 1, 2)
    let board = createEmptyBoard();
    for (let r = 0; r < 5; r++) {
      board = dropDisc(board, 0, 2).board;
    }
    board = dropDisc(board, 0, 1).board; // (0, 5)
    board = dropDisc(board, 1, 1).board; // (1, 0)
    board = dropDisc(board, 1, 1).board; // (1, 1)
    board = dropDisc(board, 1, 1).board; // (1, 2)
    expect(checkWinMask(board.p1Mask)).toBe(false);
  });

  it('detects a full-board draw accurately', () => {
    // Classic non-winning 7x6 pattern (pairs of rows alternate offsets)
    const rows: Array<Array<1 | 2>> = [
      [1, 1, 2, 2, 1, 1, 2],
      [2, 2, 1, 1, 2, 2, 1],
      [1, 1, 2, 2, 1, 1, 2],
      [2, 2, 1, 1, 2, 2, 1],
      [1, 1, 2, 2, 1, 1, 2],
      [2, 2, 1, 1, 2, 2, 1],
    ];
    let board = createEmptyBoard();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        board = dropDisc(board, c, rows[r][c]).board;
      }
    }
    expect(board.moveCount).toBe(42);
    expect(checkWinMask(board.p1Mask)).toBe(false);
    expect(checkWinMask(board.p2Mask)).toBe(false);
    expect(isDraw(board)).toBe(true);
    expect(getLegalMoves(board)).toEqual([]);
    const evalRes = evaluateMoveResult(board, 6, 5, 1);
    expect(evalRes.status).toBe('draw');
    expect(evalRes.activeThreats).toEqual([]);
  });

  it('detects active threats for both players across legal landing slots', () => {
    let board = createEmptyBoard();
    // P1 has 3 in a row horizontally at cols 0,1,2 row 0 -> threat at (3,0)
    board = dropDisc(board, 0, 1).board;
    board = dropDisc(board, 1, 1).board;
    board = dropDisc(board, 2, 1).board;

    // P2 has 3 in a row vertically at col 6 rows 0,1,2 -> threat at (6,3)
    board = dropDisc(board, 6, 2).board;
    board = dropDisc(board, 6, 2).board;
    board = dropDisc(board, 6, 2).board;

    const threats = findActiveThreats(board);
    expect(threats).toContainEqual({ player: 1, column: 3, row: 0 });
    expect(threats).toContainEqual({ player: 2, column: 6, row: 3 });
  });

  it('computes deterministic Zobrist hashes independent of move order', () => {
    let b1 = createEmptyBoard();
    b1 = dropDisc(b1, 0, 1).board;
    b1 = dropDisc(b1, 3, 2).board;

    let b2 = createEmptyBoard();
    b2 = dropDisc(b2, 3, 2).board;
    b2 = dropDisc(b2, 0, 1).board;

    expect(zobristHash(b1)).toBe(zobristHash(b2));
    expect(zobristHash(b1)).not.toBe(zobristHash(createEmptyBoard()));
  });
});
