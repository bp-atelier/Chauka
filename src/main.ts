import { render, h } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import type { GameSettings, LocationId, PlayerId } from './types/contracts';
import { DEFAULT_COLUMN } from './engine/bitboard';
import type { AiMoveResponse } from './engine/ai';
import { MatchStateMachine } from './engine/stateMachine';
import type {
  AiWorkerRequestMessage,
  AiWorkerResponseMessage,
} from './workers/ai.worker';
import { SceneManager } from './scene/SceneManager';
import { CameraController } from './scene/CameraController';
import {
  BoardController,
  getColumnX,
  getHoverY,
  getSlotY,
} from './scene/BoardController';
import { DiscController } from './scene/DiscController';
import { EnvironmentLoader } from './scene/EnvironmentLoader';
import { EffectsController } from './scene/EffectsController';
import { InputManager } from './input/InputManager';
import { AudioManager } from './audio/AudioManager';
import { useGameStore } from './state/gameStore';
import { App } from './ui/App';

class ChaukaAppController {
  private readonly audio = new AudioManager();
  private stateMachine = new MatchStateMachine(useGameStore.getState().settings.player);
  private aiWorker: Worker | null = null;
  private aiRequestId = 0;
  private aiPending = new Map<number, (resp: AiMoveResponse) => void>();

  private sceneManager: SceneManager | null = null;
  private cameraController: CameraController | null = null;
  private boardController: BoardController | null = null;
  private discController: DiscController | null = null;
  private environmentLoader: EnvironmentLoader | null = null;
  private effectsController: EffectsController | null = null;
  private inputManager: InputManager | null = null;

  private initialized = false;
  private initializing = false;
  private currentLocation: LocationId | null = null;
  private currentSurfaceY = 0;
  private lastThreatCount = 0;
  private matchGeneration = 0;
  private lastFrameTime = performance.now();
  private resizeHandler: (() => void) | null = null;
  private updateSW: ((reloadPage?: boolean) => Promise<void>) | null = null;

  constructor() {
    this.setupServiceWorker();
    this.setupAudioUnlock();
  }

  private setupServiceWorker(): void {
    try {
      this.updateSW = registerSW({
        onNeedRefresh: () => {
          useGameStore.getState().setUpdateAvailable(true);
        },
        onOfflineReady: () => {
          useGameStore.getState().setToastMessage('Chauka is ready to play offline.');
        },
      });
    } catch {
      // Service worker registration skipped in unsupported environments.
    }
  }

  private setupAudioUnlock(): void {
    const unlockOnce = () => {
      void this.audio.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('touchstart', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('touchstart', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce, { passive: true });
  }

  private ensureAiWorker(): Worker | null {
    if (this.aiWorker) return this.aiWorker;
    try {
      const worker = new Worker(new URL('./workers/ai.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.addEventListener('message', (event: MessageEvent<AiWorkerResponseMessage>) => {
        const msg = event.data;
        if (!msg || msg.type !== 'move_result') return;
        const resolver = this.aiPending.get(msg.id);
        if (resolver) {
          this.aiPending.delete(msg.id);
          resolver(msg.payload);
        }
      });
      this.aiWorker = worker;
      return worker;
    } catch {
      return null;
    }
  }

  private computeAiMove(player: PlayerId): Promise<AiMoveResponse> {
    const state = this.stateMachine.getState();
    const { settings } = useGameStore.getState();
    const worker = this.ensureAiWorker();

    if (!worker) {
      const legal = this.stateMachine.getLegalMoves();
      const col = legal.includes(DEFAULT_COLUMN) ? DEFAULT_COLUMN : (legal[0] ?? 0);
      return Promise.resolve({
        column: col,
        decoyColumn: null,
        score: 0,
        depth: 1,
        nodes: 1,
        elapsedMs: 0,
      });
    }

    const id = ++this.aiRequestId;
    const req: AiWorkerRequestMessage = {
      id,
      type: 'compute_move',
      payload: {
        p1Mask: state.board.p1Mask.toString(),
        p2Mask: state.board.p2Mask.toString(),
        heights: [...state.board.heights],
        moveCount: state.board.moveCount,
        player,
        difficulty: settings.player.aiDifficulty,
        timeBudgetMs: 450,
      },
    };

    return new Promise((resolve) => {
      this.aiPending.set(id, resolve);
      worker.postMessage(req);
    });
  }

  public initScene = async (canvas: HTMLCanvasElement): Promise<void> => {
    if (this.initialized || this.initializing) return;
    this.initializing = true;

    try {
      const store = useGameStore.getState();
      this.audio.setSfxEnabled(store.settings.soundEffectsEnabled);
      void this.audio.setMusicTrack(store.settings.musicTrack);

      const sceneManager = new SceneManager(canvas);
      await sceneManager.init(store.settings.graphicsQuality);
      this.sceneManager = sceneManager;
      store.setRendererName(sceneManager.getRendererName());

      const scene = sceneManager.getScene();
      const cameraController = new CameraController(scene, canvas);
      const boardController = new BoardController(scene);
      const discController = new DiscController(scene, getColumnX, getSlotY, getHoverY);
      const environmentLoader = new EnvironmentLoader(scene);
      const effectsController = new EffectsController(scene);

      this.cameraController = cameraController;
      this.boardController = boardController;
      this.discController = discController;
      this.environmentLoader = environmentLoader;
      this.effectsController = effectsController;

      boardController.build();
      discController.setFinish(store.settings.discFinish);

      await this.applyLocation(store.settings.location);

      const inputManager = new InputManager(canvas, {
        pickColumn: (x, y) => boardController.pickColumnFromPointer(x, y),
        isInputEnabled: () => this.canHumanInteract(),
        getCurrentColumn: () => this.stateMachine.getState().selectedColumn,
        onHoverColumn: (col) => this.handleHoverColumn(col),
        onDropColumn: (col) => void this.handleHumanDrop(col),
        onZoom: (delta) => cameraController.zoomBy(delta),
        onParallax: (normX, normY) => cameraController.setParallaxOffset(normX, normY),
      });
      this.inputManager = inputManager;

      this.resizeHandler = () => {
        sceneManager.onResize();
        cameraController.applyResponsiveFraming(window.innerWidth, window.innerHeight);
      };
      window.addEventListener('resize', this.resizeHandler);
      cameraController.applyResponsiveFraming(window.innerWidth, window.innerHeight);

      this.lastFrameTime = performance.now();
      scene.onBeforeRenderObservable.add(() => {
        const now = performance.now();
        const dt = Math.min((now - this.lastFrameTime) / 1000, 0.05);
        this.lastFrameTime = now;

        cameraController.update(dt);
        boardController.update(dt);
        discController.update(dt);
        environmentLoader.update(dt);
        effectsController.update(dt);
      });

      sceneManager.getEngine().runRenderLoop(() => {
        scene.render();
      });

      this.initialized = true;
      this.startFreshMatch();
    } catch (error) {
      console.error('Failed to initialize Chauka 3D scene:', error);
      useGameStore.getState().setToastMessage('Could not start 3D renderer on this device.');
    } finally {
      this.initializing = false;
    }
  };

  private canHumanInteract(): boolean {
    const store = useGameStore.getState();
    if (store.activeModal !== 'none') return false;
    const state = this.stateMachine.getState();
    if (state.phase !== 'IDLE_TURN') return false;
    return !this.stateMachine.isAiTurn(store.settings.player);
  }

  private async applyLocation(location: LocationId): Promise<void> {
    if (!this.environmentLoader || !this.boardController) return;
    if (this.currentLocation === location) return;
    this.currentLocation = location;
    const { surfaceY } = await this.environmentLoader.loadLocation(location);
    this.currentSurfaceY = surfaceY;
    this.boardController.setSurfaceY(surfaceY);
    this.boardController.applyLocationMaterial(location);
  }

  private handleHoverColumn(col: number): void {
    if (!this.canHumanInteract()) return;
    const prev = this.stateMachine.getState().selectedColumn;
    if (prev === col) return;
    if (!this.stateMachine.selectColumn(col)) return;
    useGameStore.getState().setSelectedColumn(col);
    this.boardController?.setHighlightedColumn(col);
    this.discController?.moveHoverDisc(col);
    this.audio.playColumnTick();
    this.inputManager?.triggerHaptic(8);
  }

  private async handleHumanDrop(col: number): Promise<void> {
    void this.audio.unlock();
    if (!this.canHumanInteract()) return;
    this.handleHoverColumn(col);
    await this.executeDrop(col, this.matchGeneration);
  }

  private async executeDrop(col: number, gen: number): Promise<void> {
    if (gen !== this.matchGeneration) return;
    const dropInfo = this.stateMachine.beginDrop(col);
    if (!dropInfo) return;

    const store = useGameStore.getState();
    store.setPhase('DISC_DROPPING');
    store.setSelectedColumn(col);
    this.boardController?.setHighlightedColumn(col);
    this.discController?.hideHoverDisc();

    let soundPlayed = false;
    await this.discController?.animateDrop(
      col,
      dropInfo.row,
      dropInfo.player,
      (bounceIndex) => {
        if (gen !== this.matchGeneration) return;
        if (bounceIndex === 0 && !soundPlayed) {
          soundPlayed = true;
          this.audio.playDiscDrop(dropInfo.row, 2);
          this.boardController?.triggerMicroShake();
          this.inputManager?.triggerHaptic(18);
        }
      },
    );

    if (gen !== this.matchGeneration) return;

    const result = this.stateMachine.completeDrop(col, dropInfo.row, dropInfo.player);
    const hasThreats = result.activeThreats.length > 0 && result.status === 'ongoing';
    this.effectsController?.setTensionActive(hasThreats);
    if (hasThreats && result.activeThreats.length > this.lastThreatCount) {
      this.audio.playTensionSwell();
    }
    this.lastThreatCount = result.activeThreats.length;

    if (result.status === 'win' && result.winningCells) {
      this.effectsController?.setTensionActive(false);
      this.environmentLoader?.setDimmed(true);
      this.cameraController?.playVictoryOrbit(true);
      this.effectsController?.spawnConfetti(this.currentSurfaceY, 1.0);
      await this.discController?.highlightWinningDiscs(result.winningCells, (step) => {
        if (gen !== this.matchGeneration) return;
        this.audio.playWinChimeStep(step);
      });
      if (gen !== this.matchGeneration) return;
      this.audio.playWinFanfare();
      useGameStore.getState().recordMatchOutcome({ winner: dropInfo.player });
      return;
    }

    if (result.status === 'draw') {
      this.effectsController?.setTensionActive(false);
      this.audio.playDraw();
      useGameStore.getState().recordMatchOutcome({ winner: null });
      return;
    }

    // Ongoing turn transition: reset highlight to Column D.
    const nextState = this.stateMachine.getState();
    store.setPhase('IDLE_TURN');
    store.setActivePlayer(nextState.activePlayer);
    store.setSelectedColumn(DEFAULT_COLUMN);
    this.boardController?.setHighlightedColumn(DEFAULT_COLUMN);
    this.discController?.showHoverDisc(nextState.activePlayer, DEFAULT_COLUMN);

    if (nextState.activePlayer === 2) {
      this.audio.playP2TurnWhoosh();
    }

    if (this.stateMachine.isAiTurn(useGameStore.getState().settings.player)) {
      await this.runAiTurn(gen);
    }
  }

  private async runAiTurn(gen: number): Promise<void> {
    if (gen !== this.matchGeneration) return;
    if (!this.stateMachine.beginAiThinking()) return;
    useGameStore.getState().setPhase('AI_THINKING');

    const startedAt = performance.now();
    const aiResp = await this.computeAiMove(2);
    if (gen !== this.matchGeneration) return;

    const legal = this.stateMachine.getLegalMoves();
    const tour: number[] = [];
    if (legal.length > 1) {
      const pick = () => legal[Math.floor(Math.random() * legal.length)] ?? aiResp.column;
      tour.push(pick());
      if (Math.random() < 0.7) {
        const second = pick();
        if (second !== tour[0]) tour.push(second);
      }
    }

    await this.discController?.animateAiHoverSequence(
      tour,
      aiResp.decoyColumn,
      aiResp.column,
      (col) => {
        if (gen !== this.matchGeneration) return;
        this.boardController?.setHighlightedColumn(col);
        useGameStore.getState().setSelectedColumn(col);
        this.audio.playColumnTick();
      },
    );

    // Ensure at least ~600ms of visual thinking feel.
    const elapsed = performance.now() - startedAt;
    if (elapsed < 600) {
      await new Promise((r) => window.setTimeout(r, 600 - elapsed));
    }

    if (gen !== this.matchGeneration) return;
    await this.executeDrop(aiResp.column, gen);
  }

  public startFreshMatch = (): void => {
    this.matchGeneration += 1;
    const gen = this.matchGeneration;
    const store = useGameStore.getState();
    const nextState = this.stateMachine.reset(store.settings.player);

    this.lastThreatCount = 0;
    this.discController?.clearPlacedDiscs();
    this.effectsController?.clearEffects();
    this.environmentLoader?.setDimmed(false);
    this.cameraController?.playVictoryOrbit(false);

    this.boardController?.setHighlightedColumn(DEFAULT_COLUMN);
    this.discController?.showHoverDisc(nextState.activePlayer, DEFAULT_COLUMN);

    store.resetMatchState(nextState.activePlayer);
    if (nextState.activePlayer === 2) {
      this.audio.playP2TurnWhoosh();
    }

    if (this.stateMachine.isAiTurn(store.settings.player)) {
      void this.runAiTurn(gen);
    }
  };

  public handleSettingsChange = (next: GameSettings): void => {
    this.audio.setSfxEnabled(next.soundEffectsEnabled);
    void this.audio.unlock().then(() => this.audio.setMusicTrack(next.musicTrack));
    this.sceneManager?.setGraphicsQuality(next.graphicsQuality);
    this.discController?.setFinish(next.discFinish);
    void this.applyLocation(next.location);
  };

  public handleZoomIn = (): void => {
    this.audio.playUiClick();
    this.cameraController?.zoomBy(-1.4);
  };

  public handleZoomOut = (): void => {
    this.audio.playUiClick();
    this.cameraController?.zoomBy(1.4);
  };

  public handleResetView = (): void => {
    this.audio.playUiClick();
    this.cameraController?.resetView();
  };

  public handleApplyUpdate = (): void => {
    void this.updateSW?.(true);
  };

  public handleClearCache = async (): Promise<void> => {
    await useGameStore.getState().clearCachedThemes();
  };

  public dispose(): void {
    this.matchGeneration += 1;
    if (this.resizeHandler) {
      window.removeEventListener('resize', this.resizeHandler);
    }
    this.aiWorker?.terminate();
    this.inputManager?.dispose();
    this.effectsController?.dispose();
    this.discController?.dispose();
    this.boardController?.dispose();
    this.environmentLoader?.dispose();
    this.cameraController?.dispose();
    this.sceneManager?.dispose();
    this.audio.dispose();
  }
}

const controller = new ChaukaAppController();

const root = document.getElementById('app');
if (root) {
  render(
    h(App, {
      onCanvasReady: (canvas) => void controller.initScene(canvas),
      onRematch: controller.startFreshMatch,
      onRestartMatch: controller.startFreshMatch,
      onZoomIn: controller.handleZoomIn,
      onZoomOut: controller.handleZoomOut,
      onResetView: controller.handleResetView,
      onSettingsChange: controller.handleSettingsChange,
      onApplyUpdate: controller.handleApplyUpdate,
      onClearCache: controller.handleClearCache,
    }),
    root,
  );
}
