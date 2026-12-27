import type { MatchPhase, MoveResult, PlayerId, PlayerSettings } from '../types/contracts';
import {
  DEFAULT_COLUMN,
  createEmptyBoard,
  dropDisc,
  evaluateMoveResult,
  getLegalMoves as getBoardLegalMoves,
  getNextRow,
  isValidColumn,
  type BitboardState,
} from './bitboard';

export interface MatchState {
  board: BitboardState;
  phase: MatchPhase;
  activePlayer: PlayerId;
  selectedColumn: number;
  winner: PlayerId | null;
  winningCells: Array<[number, number]>;
  activeThreats: Array<{ player: PlayerId; column: number; row: number }>;
  moveHistory: MoveResult[];
}

function createInitialState(startingPlayer: PlayerId): MatchState {
  return {
    board: createEmptyBoard(),
    phase: 'IDLE_TURN',
    activePlayer: startingPlayer,
    selectedColumn: DEFAULT_COLUMN,
    winner: null,
    winningCells: [],
    activeThreats: [],
    moveHistory: [],
  };
}

export class MatchStateMachine {
  private state: MatchState;

  constructor(settings?: PlayerSettings) {
    const startingPlayer = settings ? this.getStartingPlayer(settings) : 1;
    this.state = createInitialState(startingPlayer);
  }

  getStartingPlayer(settings: PlayerSettings): PlayerId {
    if (settings.p2Type === 'ai' && settings.aiTurnOrder === 'first') {
      return 2;
    }
    return 1;
  }

  reset(settings: PlayerSettings): MatchState {
    const startingPlayer = this.getStartingPlayer(settings);
    this.state = createInitialState(startingPlayer);
    return this.getState();
  }

  getState(): MatchState {
    return {
      ...this.state,
      board: {
        ...this.state.board,
        heights: [...this.state.board.heights],
        lastMove: this.state.board.lastMove ? { ...this.state.board.lastMove } : null,
      },
      winningCells: this.state.winningCells.map(([c, r]) => [c, r] as [number, number]),
      activeThreats: this.state.activeThreats.map((t) => ({ ...t })),
      moveHistory: [...this.state.moveHistory],
    };
  }

  isAiTurn(settings: PlayerSettings): boolean {
    return (
      settings.p2Type === 'ai' &&
      this.state.activePlayer === 2 &&
      (this.state.phase === 'IDLE_TURN' || this.state.phase === 'AI_THINKING')
    );
  }

  selectColumn(col: number): boolean {
    if (this.state.phase !== 'IDLE_TURN' && this.state.phase !== 'AI_THINKING') {
      return false;
    }
    if (!isValidColumn(this.state.board, col)) {
      return false;
    }
    this.state.selectedColumn = col;
    return true;
  }

  beginAiThinking(): boolean {
    if (this.state.phase !== 'IDLE_TURN') {
      return false;
    }
    this.state.phase = 'AI_THINKING';
    return true;
  }

  beginDrop(col: number): { row: number; player: PlayerId } | null {
    if (this.state.phase !== 'IDLE_TURN' && this.state.phase !== 'AI_THINKING') {
      return null;
    }
    const row = getNextRow(this.state.board, col);
    if (row === -1) {
      return null;
    }
    this.state.selectedColumn = col;
    this.state.phase = 'DISC_DROPPING';
    return { row, player: this.state.activePlayer };
  }

  completeDrop(col: number, row: number, player: PlayerId): MoveResult {
    const { board: nextBoard, row: actualRow } = dropDisc(this.state.board, col, player);
    if (actualRow !== row) {
      throw new Error(`Row mismatch on completeDrop: expected ${row}, got ${actualRow}`);
    }
    const result = evaluateMoveResult(nextBoard, col, actualRow, player);
    this.state.board = nextBoard;
    this.state.moveHistory.push(result);
    this.state.activeThreats = result.activeThreats;

    if (result.status === 'win') {
      this.state.phase = 'MATCH_WON';
      this.state.winner = player;
      this.state.winningCells = result.winningCells ?? [];
    } else if (result.status === 'draw') {
      this.state.phase = 'MATCH_DRAW';
      this.state.winner = null;
      this.state.winningCells = [];
    } else {
      this.state.phase = 'IDLE_TURN';
      this.state.activePlayer = player === 1 ? 2 : 1;
      // Enforce Column D (index 3) default at the start of every turn.
      this.state.selectedColumn = DEFAULT_COLUMN;
    }

    return result;
  }

  getLegalMoves(): number[] {
    return getBoardLegalMoves(this.state.board);
  }
}
