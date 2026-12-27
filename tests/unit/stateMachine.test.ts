import { describe, expect, it } from 'vitest';
import { MatchStateMachine } from '../../src/engine/stateMachine';
import { DEFAULT_COLUMN } from '../../src/engine/bitboard';
import type { PlayerSettings } from '../../src/types/contracts';

const humanSettings: PlayerSettings = {
  p1Name: 'Player 1',
  p2Name: 'Player 2',
  p2Type: 'human',
  aiDifficulty: 'normal',
  aiTurnOrder: 'after',
};

const aiFirstSettings: PlayerSettings = {
  p1Name: 'Player 1',
  p2Name: 'Chauka AI',
  p2Type: 'ai',
  aiDifficulty: 'hard',
  aiTurnOrder: 'first',
};

const aiAfterSettings: PlayerSettings = {
  p1Name: 'Player 1',
  p2Name: 'Chauka AI',
  p2Type: 'ai',
  aiDifficulty: 'normal',
  aiTurnOrder: 'after',
};

describe('MatchStateMachine', () => {
  it('starts on Column D and resets selectedColumn to Column D after every turn', () => {
    const sm = new MatchStateMachine(humanSettings);
    expect(sm.getState().phase).toBe('IDLE_TURN');
    expect(sm.getState().activePlayer).toBe(1);
    expect(sm.getState().selectedColumn).toBe(DEFAULT_COLUMN);

    expect(sm.selectColumn(1)).toBe(true);
    expect(sm.getState().selectedColumn).toBe(1);

    const drop = sm.beginDrop(1);
    expect(drop).toEqual({ row: 0, player: 1 });
    expect(sm.getState().phase).toBe('DISC_DROPPING');

    // Locked during drop
    expect(sm.selectColumn(5)).toBe(false);
    expect(sm.beginDrop(5)).toBeNull();

    const result = sm.completeDrop(1, 0, 1);
    expect(result.status).toBe('ongoing');
    expect(sm.getState().phase).toBe('IDLE_TURN');
    expect(sm.getState().activePlayer).toBe(2);
    expect(sm.getState().selectedColumn).toBe(DEFAULT_COLUMN);
  });

  it('transitions to MATCH_WON and locks further drops', () => {
    const sm = new MatchStateMachine(humanSettings);
    // P1: 0, 1, 2, 3 (bottom row) | P2: 0, 1, 2 (row 1)
    const sequence = [0, 0, 1, 1, 2, 2, 3];
    for (let i = 0; i < sequence.length; i++) {
      const col = sequence[i];
      const drop = sm.beginDrop(col);
      expect(drop).not.toBeNull();
      const res = sm.completeDrop(col, drop!.row, drop!.player);
      if (i < sequence.length - 1) {
        expect(res.status).toBe('ongoing');
      } else {
        expect(res.status).toBe('win');
        expect(res.winningCells).toHaveLength(4);
      }
    }

    expect(sm.getState().phase).toBe('MATCH_WON');
    expect(sm.getState().winner).toBe(1);
    expect(sm.getState().winningCells).toHaveLength(4);
    expect(sm.beginDrop(4)).toBeNull();
  });

  it('transitions to MATCH_DRAW when board fills without a winner', () => {
    const sm = new MatchStateMachine(humanSettings);
    // Play row-by-row pairs where pattern alternates cleanly
    const pattern: Array<Array<1 | 2>> = [
      [1, 1, 2, 2, 1, 1, 2],
      [2, 2, 1, 1, 2, 2, 1],
      [1, 1, 2, 2, 1, 1, 2],
      [2, 2, 1, 1, 2, 2, 1],
      [1, 1, 2, 2, 1, 1, 2],
      [2, 2, 1, 1, 2, 2, 1],
    ];
    const p1Queue: number[] = [];
    const p2Queue: number[] = [];
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 7; c++) {
        if (pattern[r][c] === 1) p1Queue.push(c);
        else p2Queue.push(c);
      }
    }

    for (let turn = 0; turn < 42; turn++) {
      const player = sm.getState().activePlayer;
      const col = player === 1 ? p1Queue.shift()! : p2Queue.shift()!;
      const drop = sm.beginDrop(col);
      expect(drop).not.toBeNull();
      sm.completeDrop(col, drop!.row, drop!.player);
    }

    expect(sm.getState().phase).toBe('MATCH_DRAW');
    expect(sm.getState().winner).toBeNull();
    expect(sm.getState().winningCells).toEqual([]);
  });

  it('respects AI turn order first vs after', () => {
    const smFirst = new MatchStateMachine(aiFirstSettings);
    expect(smFirst.getStartingPlayer(aiFirstSettings)).toBe(2);
    expect(smFirst.getState().activePlayer).toBe(2);
    expect(smFirst.isAiTurn(aiFirstSettings)).toBe(true);
    expect(smFirst.beginAiThinking()).toBe(true);
    expect(smFirst.getState().phase).toBe('AI_THINKING');

    const drop = smFirst.beginDrop(3);
    expect(drop).toEqual({ row: 0, player: 2 });
    smFirst.completeDrop(3, 0, 2);
    expect(smFirst.isAiTurn(aiFirstSettings)).toBe(false);
    expect(smFirst.getState().activePlayer).toBe(1);

    const smAfter = new MatchStateMachine(aiAfterSettings);
    expect(smAfter.getStartingPlayer(aiAfterSettings)).toBe(1);
    expect(smAfter.getState().activePlayer).toBe(1);
    expect(smAfter.isAiTurn(aiAfterSettings)).toBe(false);

    smAfter.reset(aiFirstSettings);
    expect(smAfter.getState().activePlayer).toBe(2);
    expect(smAfter.isAiTurn(aiFirstSettings)).toBe(true);
  });
});
