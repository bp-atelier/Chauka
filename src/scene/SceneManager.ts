import {
  AbstractEngine,
  Color4,
  Engine,
  Scene,
  WebGPUEngine,
} from '@babylonjs/core';
import type { GraphicsQuality } from '../types/contracts';

const DEFAULT_CLEAR_COLOR = new Color4(0.55, 0.72, 0.9, 1.0);

export class SceneManager {
  private readonly canvas: HTMLCanvasElement;
  private engine: AbstractEngine | null = null;
  private scene: Scene | null = null;
  private rendererName: 'webgpu' | 'webgl2' = 'webgl2';
  private quality: GraphicsQuality = 'auto';
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  public async init(quality: GraphicsQuality): Promise<void> {
    if (this.engine) {
      this.setGraphicsQuality(quality);
      return;
    }

    this.quality = quality;
    const engine = await this.createEngine();
    if (this.disposed) {
      engine.dispose();
      return;
    }

    this.engine = engine;
    const scene = new Scene(engine);
    scene.clearColor = DEFAULT_CLEAR_COLOR.clone();
    scene.ambientColor.set(0.18, 0.2, 0.24);
    scene.autoClear = true;
    scene.autoClearDepthAndStencil = true;
    scene.skipPointerMovePicking = true;

    this.scene = scene;
    this.setGraphicsQuality(quality);
    this.onResize();
  }

  public getScene(): Scene {
    if (!this.scene) {
      throw new Error('SceneManager has not been initialized.');
    }
    return this.scene;
  }

  public getEngine(): AbstractEngine {
    if (!this.engine) {
      throw new Error('SceneManager has not been initialized.');
    }
    return this.engine;
  }

  public getRendererName(): 'webgpu' | 'webgl2' {
    return this.rendererName;
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.quality = quality;
    if (!this.engine) {
      return;
    }

    const dpr = Math.max(1, window.devicePixelRatio || 1);
    let effectiveScale = 1;

    switch (quality) {
      case 'high': {
        const cappedDpr = Math.min(dpr, 2.0);
        effectiveScale = 1 / cappedDpr;
        break;
      }
      case 'battery_saver': {
        effectiveScale = 1.15;
        break;
      }
      case 'auto':
      default: {
        const isSmallViewport = Math.min(window.innerWidth, window.innerHeight) <= 768;
        const cappedDpr = Math.min(dpr, isSmallViewport ? 1.5 : 1.75);
        effectiveScale = 1 / cappedDpr;
        break;
      }
    }

    this.engine.setHardwareScalingLevel(effectiveScale);
    if (this.scene) {
      this.scene.shadowsEnabled = quality !== 'battery_saver';
    }
  }

  public onResize(): void {
    if (!this.engine) {
      return;
    }
    this.setGraphicsQuality(this.quality);
    this.engine.resize();
  }

  public dispose(): void {
    this.disposed = true;
    if (this.scene) {
      this.scene.dispose();
      this.scene = null;
    }
    if (this.engine) {
      this.engine.dispose();
      this.engine = null;
    }
  }

  private async createEngine(): Promise<AbstractEngine> {
    const canTryWebGpu =
      typeof navigator !== 'undefined' &&
      'gpu' in navigator &&
      Boolean((navigator as Navigator & { gpu?: unknown }).gpu);

    if (canTryWebGpu) {
      try {
        const gpuEngine = new WebGPUEngine(this.canvas, {
          antialias: true,
          adaptToDeviceRatio: true,
          powerPreference: 'high-performance',
        });
        await gpuEngine.initAsync();
        this.rendererName = 'webgpu';
        return gpuEngine;
      } catch {
        // Gracefully fall back to WebGL2 when WebGPU adapter creation fails.
      }
    }

    this.rendererName = 'webgl2';
    return new Engine(this.canvas, true, {
      antialias: true,
      adaptToDeviceRatio: true,
      preserveDrawingBuffer: false,
      stencil: true,
      powerPreference: 'high-performance',
    });
  }
}
