import {
  ArcRotateCamera,
  Scene,
  Vector3,
} from '@babylonjs/core';
import { BOARD_BASE_Y, BOARD_HEIGHT, getSurfaceY } from './BoardController';

const BASE_ALPHA = -Math.PI / 2;
const BASE_BETA = Math.PI / 2 - 0.14;
const MAX_PARALLAX_RAD = (3 * Math.PI) / 180;
const VICTORY_ALPHA_OFFSET = (18 * Math.PI) / 180;
const VICTORY_BETA_OFFSET = (-6 * Math.PI) / 180;
const MIN_RADIUS = 8.2;
const MAX_RADIUS = 20.5;

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export class CameraController {
  private readonly camera: ArcRotateCamera;
  private baseRadius = 13.8;
  private userZoomOffset = 0;
  private targetAlpha = BASE_ALPHA;
  private targetBeta = BASE_BETA;
  private parallaxAlpha = 0;
  private parallaxBeta = 0;
  private victoryOrbitActive = false;
  private baseTarget = new Vector3(0, 3.85, 0);
  private portraitOffsetY = 0;
  private currentTarget = new Vector3(0, 3.85, 0);

  constructor(scene: Scene, canvas: HTMLCanvasElement) {
    this.camera = new ArcRotateCamera(
      'chaukaCamera',
      BASE_ALPHA,
      BASE_BETA,
      this.baseRadius,
      this.baseTarget.clone(),
      scene,
    );

    this.camera.lowerBetaLimit = 0.65;
    this.camera.upperBetaLimit = Math.PI / 2 + 0.08;
    this.camera.lowerRadiusLimit = MIN_RADIUS;
    this.camera.upperRadiusLimit = MAX_RADIUS;
    this.camera.minZ = 0.1;
    this.camera.maxZ = 220;
    this.camera.fov = 0.72;
    this.camera.wheelPrecision = 0;
    this.camera.panningSensibility = 0;

    // InputManager handles pointer/touch/wheel interactions deterministically.
    this.camera.inputs.clear();
    if (canvas.width > 0 && canvas.height > 0) {
      this.applyResponsiveFraming(canvas.width, canvas.height);
    } else {
      this.applyResponsiveFraming(window.innerWidth || 1280, window.innerHeight || 720);
    }
  }

  public applyResponsiveFraming(width: number, height: number): void {
    const safeHeight = Math.max(1, height);
    const aspect = width / safeHeight;
    const isPortrait = aspect < 0.92;
    const boardCenterY = getSurfaceY() + BOARD_BASE_Y + BOARD_HEIGHT * 0.5;

    if (isPortrait) {
      // Shift target upward so the board sits in the lower-middle third for thumb reach,
      // revealing sky/environment context above.
      this.portraitOffsetY = 1.45;
      const dist = clamp(12.2 / Math.max(aspect, 0.44), 14.5, 19.8);
      this.baseRadius = dist;
      this.targetBeta = BASE_BETA - 0.04;
      this.camera.fov = 0.78;
    } else if (aspect < 1.35) {
      this.portraitOffsetY = 0.55;
      this.baseRadius = 14.0;
      this.targetBeta = BASE_BETA;
      this.camera.fov = 0.73;
    } else {
      this.portraitOffsetY = 0.25;
      this.baseRadius = clamp(12.4 + (aspect - 1.35) * 0.5, 12.2, 14.4);
      this.targetBeta = BASE_BETA;
      this.camera.fov = 0.68;
    }

    this.baseTarget.set(0, boardCenterY + this.portraitOffsetY, 0);
    this.camera.target.copyFrom(this.currentTarget);
  }

  public setParallaxOffset(normX: number, normY: number): void {
    const nx = clamp(normX, -1, 1);
    const ny = clamp(normY, -1, 1);
    this.parallaxAlpha = nx * MAX_PARALLAX_RAD;
    this.parallaxBeta = -ny * MAX_PARALLAX_RAD;
  }

  public zoomBy(delta: number): void {
    this.userZoomOffset = clamp(this.userZoomOffset + delta, -4.5, 5.5);
  }

  public resetView(): void {
    this.userZoomOffset = 0;
    this.parallaxAlpha = 0;
    this.parallaxBeta = 0;
    this.victoryOrbitActive = false;
    this.targetAlpha = BASE_ALPHA;
    this.targetBeta = BASE_BETA;
  }

  public playVictoryOrbit(active: boolean): void {
    this.victoryOrbitActive = active;
  }

  public update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    const boardCenterY = getSurfaceY() + BOARD_BASE_Y + BOARD_HEIGHT * 0.5;
    this.baseTarget.set(0, boardCenterY + this.portraitOffsetY, 0);

    const alphaOffset = this.victoryOrbitActive ? VICTORY_ALPHA_OFFSET : 0;
    const betaOffset = this.victoryOrbitActive ? VICTORY_BETA_OFFSET : 0;
    const radiusOffset = this.victoryOrbitActive ? -1.15 : 0;

    const desiredAlpha = this.targetAlpha + alphaOffset + this.parallaxAlpha;
    const desiredBeta = clamp(
      this.targetBeta + betaOffset + this.parallaxBeta,
      this.camera.lowerBetaLimit ?? 0.65,
      this.camera.upperBetaLimit ?? Math.PI / 2 + 0.08,
    );
    const desiredRadius = clamp(
      this.baseRadius + this.userZoomOffset + radiusOffset,
      MIN_RADIUS,
      MAX_RADIUS,
    );

    const lambda = this.victoryOrbitActive ? 3.2 : 6.5;
    this.camera.alpha = damp(this.camera.alpha, desiredAlpha, lambda, safeDt);
    this.camera.beta = damp(this.camera.beta, desiredBeta, lambda, safeDt);
    this.camera.radius = damp(this.camera.radius, desiredRadius, lambda, safeDt);

    this.currentTarget.x = damp(this.currentTarget.x, this.baseTarget.x, 5.5, safeDt);
    this.currentTarget.y = damp(this.currentTarget.y, this.baseTarget.y, 5.5, safeDt);
    this.currentTarget.z = damp(this.currentTarget.z, this.baseTarget.z, 5.5, safeDt);
    this.camera.target.copyFrom(this.currentTarget);
  }

  public dispose(): void {
    this.camera.dispose();
  }
}
