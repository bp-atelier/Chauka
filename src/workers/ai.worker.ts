import type { AiDifficulty, PlayerId } from '../types/contracts';
import { chooseAiMove, type AiMoveResponse } from '../engine/ai';
import type { BitboardState } from '../engine/bitboard';

export interface AiWorkerRequestMessage {
  id: number;
  type: 'compute_move';
  payload: {
    p1Mask: string;
    p2Mask: string;
    heights: number[];
    moveCount: number;
    player: PlayerId;
    difficulty: AiDifficulty;
    timeBudgetMs?: number;
  };
}

export interface AiWorkerResponseMessage {
  id: number;
  type: 'move_result';
  payload: AiMoveResponse;
}

self.addEventListener('message', (event: MessageEvent<AiWorkerRequestMessage>) => {
  const data = event.data;
  if (!data || data.type !== 'compute_move') {
    return;
  }

  const board: BitboardState = {
    p1Mask: BigInt(data.payload.p1Mask),
    p2Mask: BigInt(data.payload.p2Mask),
    heights: [...data.payload.heights],
    moveCount: data.payload.moveCount,
    lastMove: null,
  };

  const result = chooseAiMove({
    board,
    player: data.payload.player,
    difficulty: data.payload.difficulty,
    timeBudgetMs: data.payload.timeBudgetMs,
  });

  const response: AiWorkerResponseMessage = {
    id: data.id,
    type: 'move_result',
    payload: result,
  };

  self.postMessage(response);
});
