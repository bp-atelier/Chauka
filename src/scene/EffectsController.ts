import {
  Color3,
  Mesh,
  MeshBuilder,
  Scene,
  StandardMaterial,
} from '@babylonjs/core';
import { BOARD_BASE_Y, BOARD_HEIGHT, BOARD_WIDTH, getSurfaceY } from './BoardController';

interface ConfettiPiece {
  mesh: Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  surfaceY: number;
  settled: boolean;
}

const CONFETTI_COLORS = [
  new Color3(1.0, 0.35, 0.21), // Amber/Coral
  new Color3(0.0, 0.71, 0.85), // Teal/Cyan
  new Color3(1.0, 0.82, 0.26), // Gold
  new Color3(0.98, 0.95, 0.9), // Cream
  new Color3(0.45, 0.92, 0.56), // Mint
];

export class EffectsController {
  private readonly scene: Scene;
  private tensionActive = false;
  private tensionRing: Mesh | null = null;
  private tensionMat: StandardMaterial | null = null;
  private confetti: ConfettiPiece[] = [];
  private confettiMaterials: StandardMaterial[] = [];
  private elapsed = 0;

  constructor(scene: Scene) {
    this.scene = scene;
    this.createTensionFrame();
  }

  public setTensionActive(active: boolean): void {
    this.tensionActive = active;
    if (this.tensionRing) {
      this.tensionRing.setEnabled(active);
      if (active) {
        const y = getSurfaceY() + BOARD_BASE_Y + BOARD_HEIGHT / 2;
        this.tensionRing.position.set(0, y, -0.34);
      }
    }
  }

  public spawnConfetti(surfaceY: number, intensity = 1): void {
    const count = Math.max(24, Math.min(110, Math.round(64 * intensity)));
    this.ensureConfettiMaterials();

    for (let i = 0; i < count; i++) {
      const mat = this.confettiMaterials[i % this.confettiMaterials.length];
      const ribbon = MeshBuilder.CreatePlane(
        `confetti_${i}_${Math.round(this.elapsed * 100)}`,
        { width: 0.24, height: 0.12 },
        this.scene,
      );
      ribbon.material = mat;
      ribbon.isPickable = false;

      const spread = BOARD_WIDTH * 0.72;
      const startX = (Math.random() - 0.5) * spread;
      const startY = surfaceY + BOARD_BASE_Y + BOARD_HEIGHT + 0.6 + Math.random() * 2.2;
      const startZ = (Math.random() - 0.5) * 2.8;
      ribbon.position.set(startX, startY, startZ);

      this.confetti.push({
        mesh: ribbon,
        vx: (Math.random() - 0.5) * 6.5,
        vy: 3.5 + Math.random() * 5.8,
        vz: (Math.random() - 0.5) * 5.2,
        rx: (Math.random() - 0.5) * 9,
        ry: (Math.random() - 0.5) * 9,
        rz: (Math.random() - 0.5) * 9,
        surfaceY: surfaceY + 0.04,
        settled: false,
      });
    }
  }

  public clearEffects(): void {
    this.setTensionActive(false);
    for (const c of this.confetti) {
      c.mesh.dispose(false, false);
    }
    this.confetti = [];
  }

  public update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
    this.elapsed += safeDt;

    if (this.tensionActive && this.tensionRing && this.tensionMat) {
      const y = getSurfaceY() + BOARD_BASE_Y + BOARD_HEIGHT / 2;
      this.tensionRing.position.y = y;
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 6.2);
      this.tensionMat.alpha = 0.14 + pulse * 0.24;
      const scale = 1.0 + pulse * 0.025;
      this.tensionRing.scaling.set(scale, scale, 1);
    }

    for (const c of this.confetti) {
      if (c.settled) {
        continue;
      }

      c.vy -= 14.5 * safeDt;
      c.vx *= 1 - 0.4 * safeDt;
      c.vz *= 1 - 0.4 * safeDt;

      c.mesh.position.x += c.vx * safeDt;
      c.mesh.position.y += c.vy * safeDt;
      c.mesh.position.z += c.vz * safeDt;

      c.mesh.rotation.x += c.rx * safeDt;
      c.mesh.rotation.y += c.ry * safeDt;
      c.mesh.rotation.z += c.rz * safeDt;

      if (c.mesh.position.y <= c.surfaceY) {
        c.mesh.position.y = c.surfaceY;
        if (Math.abs(c.vy) < 1.1) {
          c.settled = true;
          c.mesh.rotation.x = Math.PI / 2;
        } else {
          c.vy = Math.abs(c.vy) * 0.34;
          c.vx *= 0.65;
          c.vz *= 0.65;
        }
      }
    }
  }

  public dispose(): void {
    this.clearEffects();
    this.tensionRing?.dispose(false, false);
    this.tensionRing = null;
    this.tensionMat?.dispose();
    this.tensionMat = null;
    for (const mat of this.confettiMaterials) {
      mat.dispose();
    }
    this.confettiMaterials = [];
  }

  private createTensionFrame(): void {
    this.tensionMat = new StandardMaterial('tensionRimMat', this.scene);
    this.tensionMat.emissiveColor = new Color3(1.0, 0.38, 0.16);
    this.tensionMat.diffuseColor = new Color3(1.0, 0.38, 0.16);
    this.tensionMat.disableLighting = true;
    this.tensionMat.alpha = 0.22;

    this.tensionRing = MeshBuilder.CreateBox(
      'tensionRimFrame',
      {
        width: BOARD_WIDTH + 0.56,
        height: BOARD_HEIGHT + 0.56,
        depth: 0.08,
      },
      this.scene,
    );
    this.tensionRing.material = this.tensionMat;
    this.tensionRing.isPickable = false;
    this.tensionRing.setEnabled(false);
  }

  private ensureConfettiMaterials(): void {
    if (this.confettiMaterials.length > 0) {
      return;
    }
    for (let i = 0; i < CONFETTI_COLORS.length; i++) {
      const mat = new StandardMaterial(`confettiMat_${i}`, this.scene);
      mat.diffuseColor = CONFETTI_COLORS[i].clone();
      mat.emissiveColor = CONFETTI_COLORS[i].scale(0.55);
      mat.backFaceCulling = false;
      this.confettiMaterials.push(mat);
    }
  }
}
