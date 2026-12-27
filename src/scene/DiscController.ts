import {
  Color3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Scene,
  Texture,
} from '@babylonjs/core';
import type { DiscFinishId, PlayerId } from '../types/contracts';

const DISC_DIAMETER = 0.88;
const DISC_THICKNESS = 0.24;
const GRAVITY = 42;
const RESTITUTION = 0.28;

interface ActiveDrop {
  mesh: Mesh;
  col: number;
  row: number;
  targetY: number;
  y: number;
  vy: number;
  bounces: number;
  onImpact?: (bounceIndex: number) => void;
  resolve: () => void;
}

interface WinningPulse {
  mesh: Mesh;
  baseScale: number;
  startDelay: number;
  elapsed: number;
  triggered: boolean;
  stepIndex: number;
  onStep?: (stepIndex: number) => void;
  mat: PBRMaterial;
}

interface PlacedDisc {
  key: string;
  mesh: Mesh;
  player: PlayerId;
  col: number;
  row: number;
  mat: PBRMaterial;
}

const P1_BASE_HEX = '#FF5A36';
const P2_BASE_HEX = '#00B4D8';

function createDiscTextures(
  scene: Scene,
  player: PlayerId,
): { albedo: DynamicTexture; normal: DynamicTexture } {
  const size = 256;
  const cx = size / 2;
  const cy = size / 2;

  const albedo = new DynamicTexture(`discAlbedo_${player}`, { width: size, height: size }, scene, false);
  const actx = albedo.getContext() as CanvasRenderingContext2D;
  actx.fillStyle = player === 1 ? P1_BASE_HEX : P2_BASE_HEX;
  actx.fillRect(0, 0, size, size);

  // Build heightfield canvas then convert gradients into a tangent-space normal map.
  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, size, size);

  if (player === 1) {
    // Player 1: concentric geometric rings
    const ringRadii = [108, 88, 68, 48, 28];
    ringRadii.forEach((r, idx) => {
      actx.beginPath();
      actx.arc(cx, cy, r, 0, Math.PI * 2);
      actx.strokeStyle = idx % 2 === 0 ? 'rgba(255,220,195,0.42)' : 'rgba(130,28,12,0.34)';
      actx.lineWidth = idx === 0 ? 10 : 7;
      actx.stroke();

      hctx.beginPath();
      hctx.arc(cx, cy, r, 0, Math.PI * 2);
      hctx.strokeStyle = idx % 2 === 0 ? '#e6e6e6' : '#323232';
      hctx.lineWidth = idx === 0 ? 12 : 9;
      hctx.stroke();
    });

    // Subtle radial ticks between outer rings
    actx.strokeStyle = 'rgba(255,235,215,0.28)';
    actx.lineWidth = 3;
    hctx.strokeStyle = '#d4d4d4';
    hctx.lineWidth = 4;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const x1 = cx + Math.cos(a) * 88;
      const y1 = cy + Math.sin(a) * 88;
      const x2 = cx + Math.cos(a) * 104;
      const y2 = cy + Math.sin(a) * 104;
      actx.beginPath();
      actx.moveTo(x1, y1);
      actx.lineTo(x2, y2);
      actx.stroke();

      hctx.beginPath();
      hctx.moveTo(x1, y1);
      hctx.lineTo(x2, y2);
      hctx.stroke();
    }
  } else {
    // Player 2: 8-point sunburst / star emblem
    actx.beginPath();
    actx.arc(cx, cy, 106, 0, Math.PI * 2);
    actx.strokeStyle = 'rgba(205,250,255,0.42)';
    actx.lineWidth = 9;
    actx.stroke();

    hctx.beginPath();
    hctx.arc(cx, cy, 106, 0, Math.PI * 2);
    hctx.strokeStyle = '#dcdcdc';
    hctx.lineWidth = 10;
    hctx.stroke();

    const drawStar = (ctx: CanvasRenderingContext2D, outerR: number, innerR: number, fill: string) => {
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * Math.PI * 2 - Math.PI / 2;
        const r = i % 2 === 0 ? outerR : innerR;
        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };

    drawStar(actx, 86, 38, 'rgba(0,72,96,0.34)');
    drawStar(actx, 68, 28, 'rgba(180,248,255,0.38)');
    drawStar(hctx, 86, 38, '#e8e8e8');
    drawStar(hctx, 56, 22, '#404040');

    actx.beginPath();
    actx.arc(cx, cy, 20, 0, Math.PI * 2);
    actx.fillStyle = 'rgba(230,252,255,0.48)';
    actx.fill();

    hctx.beginPath();
    hctx.arc(cx, cy, 20, 0, Math.PI * 2);
    hctx.fillStyle = '#f5f5f5';
    hctx.fill();
  }

  albedo.update();

  // Convert heightfield to tangent-space normal map
  const srcData = hctx.getImageData(0, 0, size, size).data;
  const normal = new DynamicTexture(`discNormal_${player}`, { width: size, height: size }, scene, false);
  const nctx = normal.getContext() as CanvasRenderingContext2D;
  const nImg = nctx.createImageData(size, size);
  const strength = 2.6;

  const sample = (x: number, y: number): number => {
    const cxp = (x + size) % size;
    const cyp = (y + size) % size;
    return srcData[(cyp * size + cxp) * 4] / 255;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, nz);
      const idx = (y * size + x) * 4;
      nImg.data[idx] = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round(((-dy * invLen) * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }
  nctx.putImageData(nImg, 0, 0);
  normal.update();
  normal.wrapU = Texture.CLAMP_ADDRESSMODE;
  normal.wrapV = Texture.CLAMP_ADDRESSMODE;

  return { albedo, normal };
}

function applyFinishToMaterial(mat: PBRMaterial, player: PlayerId, finish: DiscFinishId): void {
  const baseColor = Color3.FromHexString(player === 1 ? P1_BASE_HEX : P2_BASE_HEX);
  mat.emissiveColor = Color3.Black();
  mat.alpha = 1.0;
  mat.subSurface.isTranslucencyEnabled = false;

  switch (finish) {
    case 'carved_teak': {
      const woodTint = player === 1 ? new Color3(0.76, 0.36, 0.2) : new Color3(0.16, 0.52, 0.58);
      mat.albedoColor = Color3.Lerp(baseColor, woodTint, 0.55);
      mat.metallic = 0.05;
      mat.roughness = 0.68;
      break;
    }
    case 'brushed_brass': {
      const brass = new Color3(0.92, 0.74, 0.38);
      mat.albedoColor = Color3.Lerp(baseColor, brass, 0.42);
      mat.metallic = 0.9;
      mat.roughness = 0.26;
      break;
    }
    case 'frosted_glass': {
      mat.albedoColor = Color3.Lerp(baseColor, Color3.White(), 0.2);
      mat.metallic = 0.08;
      mat.roughness = 0.22;
      mat.alpha = 0.78;
      mat.emissiveColor = baseColor.scale(0.14);
      break;
    }
    case 'glowing_neon': {
      mat.albedoColor = baseColor.clone();
      mat.metallic = 0.15;
      mat.roughness = 0.18;
      mat.emissiveColor = baseColor.scale(0.65);
      break;
    }
    case 'classic_vibrant':
    default: {
      mat.albedoColor = baseColor.clone();
      mat.metallic = 0.14;
      mat.roughness = 0.32;
      break;
    }
  }
}

export class DiscController {
  private readonly scene: Scene;
  private readonly getColumnX: (col: number) => number;
  private readonly getSlotY: (row: number) => number;
  private readonly getHoverY: () => number;

  private readonly p1Tex: { albedo: DynamicTexture; normal: DynamicTexture };
  private readonly p2Tex: { albedo: DynamicTexture; normal: DynamicTexture };

  private currentFinish: DiscFinishId = 'classic_vibrant';
  private placedDiscs: PlacedDisc[] = [];
  private activeDrops: ActiveDrop[] = [];
  private winningPulses: WinningPulse[] = [];

  private hoverMesh: Mesh | null = null;
  private hoverMat: PBRMaterial | null = null;
  private hoverPlayer: PlayerId = 1;
  private hoverTargetX = 0;
  private hoverCurrentX = 0;
  private hoverVisible = false;
  private elapsed = 0;
  private discCounter = 0;

  constructor(
    scene: Scene,
    getColumnX: (c: number) => number,
    getSlotY: (r: number) => number,
    getHoverY: () => number,
  ) {
    this.scene = scene;
    this.getColumnX = getColumnX;
    this.getSlotY = getSlotY;
    this.getHoverY = getHoverY;

    this.p1Tex = createDiscTextures(scene, 1);
    this.p2Tex = createDiscTextures(scene, 2);
  }

  public setFinish(finish: DiscFinishId): void {
    this.currentFinish = finish;
    for (const disc of this.placedDiscs) {
      applyFinishToMaterial(disc.mat, disc.player, finish);
    }
    if (this.hoverMat) {
      applyFinishToMaterial(this.hoverMat, this.hoverPlayer, finish);
    }
  }

  public showHoverDisc(player: PlayerId, column: number): void {
    this.hoverPlayer = player;
    const x = this.getColumnX(column);

    if (!this.hoverMesh || !this.hoverMat) {
      this.hoverMesh = this.createDiscMesh('hoverDisc', player);
      this.hoverMat = this.hoverMesh.material as PBRMaterial;
      this.hoverCurrentX = x;
    } else {
      const tex = player === 1 ? this.p1Tex : this.p2Tex;
      this.hoverMat.albedoTexture = tex.albedo;
      this.hoverMat.bumpTexture = tex.normal;
      applyFinishToMaterial(this.hoverMat, player, this.currentFinish);
    }

    this.hoverTargetX = x;
    this.hoverMesh.position.set(this.hoverCurrentX, this.getHoverY(), 0);
    this.hoverMesh.setEnabled(true);
    this.hoverVisible = true;
  }

  public moveHoverDisc(column: number): void {
    this.hoverTargetX = this.getColumnX(column);
  }

  public hideHoverDisc(): void {
    this.hoverVisible = false;
    if (this.hoverMesh) {
      this.hoverMesh.setEnabled(false);
    }
  }

  public animateDrop(
    column: number,
    row: number,
    player: PlayerId,
    onImpact?: (bounceIndex: number) => void,
  ): Promise<void> {
    const startX = this.getColumnX(column);
    const startY = this.getHoverY();
    const targetY = this.getSlotY(row);

    const mesh = this.createDiscMesh(`disc_${this.discCounter++}`, player);
    mesh.position.set(startX, startY, 0);
    const mat = mesh.material as PBRMaterial;

    this.placedDiscs.push({
      key: `${column}_${row}`,
      mesh,
      player,
      col: column,
      row,
      mat,
    });

    return new Promise<void>((resolve) => {
      this.activeDrops.push({
        mesh,
        col: column,
        row,
        targetY,
        y: startY,
        vy: 0,
        bounces: 0,
        onImpact,
        resolve,
      });
    });
  }

  public async animateAiHoverSequence(
    columns: number[],
    decoyColumn: number | null,
    finalColumn: number,
    onStep?: (col: number) => void,
  ): Promise<void> {
    const sequence = columns.length > 0 ? [...columns] : [finalColumn];
    if (sequence[sequence.length - 1] !== finalColumn) {
      sequence.push(finalColumn);
    }

    const totalMs = Math.max(600, Math.min(1400, sequence.length * 165));
    const perStepMs = totalMs / Math.max(1, sequence.length);

    for (const col of sequence) {
      this.moveHoverDisc(col);
      onStep?.(col);
      await this.delay(perStepMs);

      if (decoyColumn !== null && col === decoyColumn && decoyColumn !== finalColumn) {
        await this.delay(250);
      }
    }

    this.moveHoverDisc(finalColumn);
    onStep?.(finalColumn);
    await this.delay(90);
  }

  public highlightWinningDiscs(
    cells: Array<[number, number]>,
    onStep?: (stepIndex: number) => void,
  ): Promise<void> {
    this.winningPulses = [];
    const delays = [0, 140, 280, 420];

    cells.forEach(([col, row], idx) => {
      const match = this.placedDiscs.find((d) => d.col === col && d.row === row);
      if (!match) {
        return;
      }
      this.winningPulses.push({
        mesh: match.mesh,
        baseScale: 1,
        startDelay: (delays[idx] ?? idx * 140) / 1000,
        elapsed: 0,
        triggered: false,
        stepIndex: idx,
        onStep,
        mat: match.mat,
      });
    });

    return this.delay(640);
  }

  public clearPlacedDiscs(): void {
    for (const drop of this.activeDrops) {
      drop.resolve();
    }
    this.activeDrops = [];
    this.winningPulses = [];

    for (const disc of this.placedDiscs) {
      disc.mesh.dispose(false, false);
      disc.mat.dispose(false, false);
    }
    this.placedDiscs = [];
  }

  public update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
    this.elapsed += safeDt;

    if (this.hoverVisible && this.hoverMesh) {
      this.hoverCurrentX += (this.hoverTargetX - this.hoverCurrentX) * (1 - Math.exp(-18 * safeDt));
      const bob = Math.sin(this.elapsed * 4.2) * 0.06;
      this.hoverMesh.position.set(this.hoverCurrentX, this.getHoverY() + bob, 0);
      this.hoverMesh.rotation.z = Math.sin(this.elapsed * 1.4) * 0.04;
    }

    // Physics drop simulation (g = 42, restitution = 0.28, 2–3 decaying micro-bounces)
    for (let i = this.activeDrops.length - 1; i >= 0; i--) {
      const d = this.activeDrops[i];
      d.vy -= GRAVITY * safeDt;
      d.y += d.vy * safeDt;

      if (d.y <= d.targetY) {
        d.y = d.targetY;
        const impactSpeed = Math.abs(d.vy);
        d.onImpact?.(d.bounces);
        d.bounces += 1;

        if (d.bounces >= 3 || impactSpeed < 2.2) {
          d.mesh.position.y = d.targetY;
          d.resolve();
          this.activeDrops.splice(i, 1);
          continue;
        }
        d.vy = impactSpeed * RESTITUTION;
      }

      d.mesh.position.y = d.y;
    }

    // Sequential glow + pulse for winning 4-in-a-row discs
    for (const pulse of this.winningPulses) {
      pulse.elapsed += safeDt;
      if (pulse.elapsed < pulse.startDelay) {
        continue;
      }
      if (!pulse.triggered) {
        pulse.triggered = true;
        pulse.onStep?.(pulse.stepIndex);
      }

      const activeTime = pulse.elapsed - pulse.startDelay;
      const wave = 0.5 + 0.5 * Math.sin(activeTime * 7.5);
      const scale = pulse.baseScale + 0.06 + wave * 0.07;
      pulse.mesh.scaling.set(scale, scale, scale);
      const baseGlow = pulse.mat.albedoColor.scale(0.65 + wave * 0.85);
      pulse.mat.emissiveColor = Color3.Lerp(baseGlow, Color3.White(), 0.25 + wave * 0.2);
    }
  }

  public dispose(): void {
    this.clearPlacedDiscs();
    this.hoverMesh?.dispose(false, false);
    this.hoverMesh = null;
    this.hoverMat?.dispose(false, false);
    this.hoverMat = null;

    this.p1Tex.albedo.dispose();
    this.p1Tex.normal.dispose();
    this.p2Tex.albedo.dispose();
    this.p2Tex.normal.dispose();
  }

  private createDiscMesh(name: string, player: PlayerId): Mesh {
    const mesh = MeshBuilder.CreateCylinder(
      name,
      {
        diameter: DISC_DIAMETER,
        height: DISC_THICKNESS,
        tessellation: 36,
      },
      this.scene,
    );
    // Rotate so flat circular emblem faces the camera along Z axis
    mesh.rotation.x = Math.PI / 2;

    const tex = player === 1 ? this.p1Tex : this.p2Tex;
    const mat = new PBRMaterial(`${name}_mat`, this.scene);
    mat.albedoTexture = tex.albedo;
    mat.bumpTexture = tex.normal;
    if (mat.bumpTexture) {
      mat.bumpTexture.level = 0.85;
    }
    applyFinishToMaterial(mat, player, this.currentFinish);

    mesh.material = mat;
    mesh.receiveShadows = true;
    mesh.isPickable = false;
    return mesh;
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => {
      window.setTimeout(resolve, ms);
    });
  }
}
