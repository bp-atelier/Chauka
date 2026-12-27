export interface InputCallbacks {
  pickColumn: (x: number, y: number) => number | null;
  isInputEnabled: () => boolean;
  getCurrentColumn: () => number;
  onHoverColumn: (col: number) => void;
  onDropColumn: (col: number) => void;
  onZoom: (delta: number) => void;
  onParallax: (normX: number, normY: number) => void;
}

const DRAG_CANCEL_THRESHOLD_PX = 60;
const DRAG_START_THRESHOLD_PX = 12;
const TOP_STRIP_RATIO = 0.34;

export class InputManager {
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: InputCallbacks;
  private readonly activePointers = new Map<number, { x: number; y: number; type: string }>();

  private activeTouchId: number | null = null;
  private touchStartX = 0;
  private touchStartY = 0;
  private touchStartCol: number | null = null;
  private isDragging = false;
  private dragCancelled = false;
  private lastAimedColumn: number | null = null;
  private lastPinchDistance: number | null = null;
  private orientationActive = false;

  constructor(canvas: HTMLCanvasElement, callbacks: InputCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.canvas.style.touchAction = 'none';
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerCancel);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    window.addEventListener('deviceorientation', this.handleDeviceOrientation);
  }

  public triggerHaptic(ms = 18): void {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(ms);
      }
    } catch {
      // Ignore vibration failures on restricted browsers.
    }
  }

  public dispose(): void {
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerCancel);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('deviceorientation', this.handleDeviceOrientation);
    this.activePointers.clear();
  }

  private getLocalCoords(e: PointerEvent): { x: number; y: number; rect: DOMRect } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      rect,
    };
  }

  private updateParallaxFromPointer(x: number, y: number, rect: DOMRect): void {
    if (this.orientationActive || rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const normX = (x / rect.width) * 2 - 1;
    const normY = (y / rect.height) * 2 - 1;
    this.callbacks.onParallax(normX, normY);
  }

  private computePinchDistance(): number | null {
    if (this.activePointers.size < 2) {
      return null;
    }
    const pts = Array.from(this.activePointers.values());
    const dx = pts[0].x - pts[1].x;
    const dy = pts[0].y - pts[1].y;
    return Math.hypot(dx, dy);
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    const { x, y } = this.getLocalCoords(e);
    this.activePointers.set(e.pointerId, { x, y, type: e.pointerType });

    if (this.activePointers.size === 2) {
      this.lastPinchDistance = this.computePinchDistance();
      this.activeTouchId = null;
      this.isDragging = false;
      this.dragCancelled = true;
      return;
    }

    if (!this.callbacks.isInputEnabled()) {
      return;
    }

    if (e.pointerType === 'mouse') {
      if (e.button !== 0) {
        return;
      }
      const col = this.callbacks.pickColumn(x, y);
      if (col !== null) {
        this.callbacks.onHoverColumn(col);
        this.triggerHaptic(12);
        this.callbacks.onDropColumn(col);
      }
      return;
    }

    // Touch / pen flow
    this.activeTouchId = e.pointerId;
    this.touchStartX = x;
    this.touchStartY = y;
    this.touchStartCol = this.callbacks.pickColumn(x, y);
    this.isDragging = false;
    this.dragCancelled = false;

    if (this.touchStartCol !== null && this.touchStartCol !== this.callbacks.getCurrentColumn()) {
      this.callbacks.onHoverColumn(this.touchStartCol);
      this.triggerHaptic(10);
    }
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    const { x, y, rect } = this.getLocalCoords(e);
    this.activePointers.set(e.pointerId, { x, y, type: e.pointerType });

    if (this.activePointers.size >= 2) {
      const dist = this.computePinchDistance();
      if (dist !== null && this.lastPinchDistance !== null) {
        const delta = (this.lastPinchDistance - dist) * 0.035;
        this.callbacks.onZoom(delta);
      }
      this.lastPinchDistance = dist;
      return;
    }

    this.updateParallaxFromPointer(x, y, rect);

    if (!this.callbacks.isInputEnabled()) {
      return;
    }

    if (e.pointerType === 'mouse') {
      const col = this.callbacks.pickColumn(x, y);
      if (col !== null && col !== this.callbacks.getCurrentColumn()) {
        this.callbacks.onHoverColumn(col);
      }
      return;
    }

    if (e.pointerId !== this.activeTouchId) {
      return;
    }

    const dx = x - this.touchStartX;
    const dy = y - this.touchStartY;

    if (dy > DRAG_CANCEL_THRESHOLD_PX) {
      this.dragCancelled = true;
      return;
    }

    if (!this.isDragging && Math.abs(dx) > DRAG_START_THRESHOLD_PX) {
      this.isDragging = true;
    }

    if (this.isDragging && !this.dragCancelled) {
      const col = this.callbacks.pickColumn(x, y);
      if (col !== null && col !== this.callbacks.getCurrentColumn()) {
        this.callbacks.onHoverColumn(col);
        this.triggerHaptic(10);
      }
    }
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    const { x, y, rect } = this.getLocalCoords(e);
    this.activePointers.delete(e.pointerId);

    if (this.activePointers.size < 2) {
      this.lastPinchDistance = null;
    }

    if (e.pointerType === 'mouse' || e.pointerId !== this.activeTouchId) {
      return;
    }

    this.activeTouchId = null;

    if (!this.callbacks.isInputEnabled() || this.dragCancelled) {
      this.isDragging = false;
      this.dragCancelled = false;
      return;
    }

    const pickedCol = this.callbacks.pickColumn(x, y);
    if (this.isDragging) {
      const finalCol = pickedCol ?? this.callbacks.getCurrentColumn();
      this.callbacks.onHoverColumn(finalCol);
      this.triggerHaptic(18);
      this.callbacks.onDropColumn(finalCol);
      this.lastAimedColumn = finalCol;
      this.isDragging = false;
      return;
    }

    if (pickedCol === null) {
      return;
    }

    const isTopStrip = y <= rect.height * TOP_STRIP_RATIO;
    if (isTopStrip || pickedCol === this.lastAimedColumn) {
      this.callbacks.onHoverColumn(pickedCol);
      this.triggerHaptic(18);
      this.callbacks.onDropColumn(pickedCol);
      this.lastAimedColumn = pickedCol;
    } else {
      // First tap on a grid column aims it; tapping the same column again drops.
      this.callbacks.onHoverColumn(pickedCol);
      this.triggerHaptic(12);
      this.lastAimedColumn = pickedCol;
    }
  };

  private readonly handlePointerCancel = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size < 2) {
      this.lastPinchDistance = null;
    }
    if (e.pointerId === this.activeTouchId) {
      this.activeTouchId = null;
      this.isDragging = false;
      this.dragCancelled = false;
    }
  };

  private readonly handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const delta = Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY) * 0.012, 1.2);
    this.callbacks.onZoom(delta);
  };

  private readonly handleDeviceOrientation = (e: DeviceOrientationEvent): void => {
    if (e.gamma === null || e.beta === null) {
      return;
    }
    this.orientationActive = true;
    const normX = Math.max(-1, Math.min(1, e.gamma / 30));
    const normY = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
    this.callbacks.onParallax(normX, normY);
  };
}
