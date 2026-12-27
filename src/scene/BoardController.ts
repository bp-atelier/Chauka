import {
  Color3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Plane,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import type { LocationId } from '../types/contracts';

export const BOARD_COLUMNS = 7;
export const BOARD_ROWS = 6;
export const COLUMN_SPACING = 1.08;
export const ROW_SPACING = 1.04;
export const BOARD_BASE_Y = 0.28;
export const BOARD_WIDTH = BOARD_COLUMNS * COLUMN_SPACING + 0.68;
export const BOARD_HEIGHT = BOARD_ROWS * ROW_SPACING + 0.64;

const SLOT_OFFSET_FROM_BASE = 0.54;
const BOARD_DEPTH = 0.54;
const RAIL_COLOR = new Color3(1.0, 0.72, 0.36);

let currentSurfaceY = 0;

export function getSurfaceY(): number {
  return currentSurfaceY;
}

export function getColumnX(col: number): number {
  return (col - 3) * COLUMN_SPACING;
}

export function getSlotY(row: number): number {
  return currentSurfaceY + BOARD_BASE_Y + SLOT_OFFSET_FROM_BASE + row * ROW_SPACING;
}

export function getHoverY(): number {
  return getSlotY(BOARD_ROWS - 1) + 1.08;
}

interface BoardTheme {
  frameAlbedo: Color3;
  trimAlbedo: Color3;
  innerAlbedo: Color3;
  metallic: number;
  roughness: number;
  trimMetallic: number;
  trimRoughness: number;
  alpha: number;
  railColor: Color3;
  emissiveTrim: Color3;
}

const BOARD_THEMES: Record<LocationId, BoardTheme> = {
  park: {
    frameAlbedo: new Color3(0.56, 0.37, 0.22),
    trimAlbedo: new Color3(0.32, 0.21, 0.13),
    innerAlbedo: new Color3(0.24, 0.16, 0.1),
    metallic: 0.04,
    roughness: 0.62,
    trimMetallic: 0.28,
    trimRoughness: 0.44,
    alpha: 1.0,
    railColor: new Color3(1.0, 0.74, 0.34),
    emissiveTrim: new Color3(0.0, 0.0, 0.0),
  },
  cafe: {
    frameAlbedo: new Color3(0.31, 0.18, 0.12),
    trimAlbedo: new Color3(0.84, 0.66, 0.34),
    innerAlbedo: new Color3(0.18, 0.11, 0.08),
    metallic: 0.08,
    roughness: 0.42,
    trimMetallic: 0.92,
    trimRoughness: 0.24,
    alpha: 1.0,
    railColor: new Color3(1.0, 0.82, 0.42),
    emissiveTrim: new Color3(0.05, 0.03, 0.0),
  },
  living_room: {
    frameAlbedo: new Color3(0.14, 0.17, 0.24),
    trimAlbedo: new Color3(0.72, 0.74, 0.78),
    innerAlbedo: new Color3(0.09, 0.11, 0.16),
    metallic: 0.22,
    roughness: 0.36,
    trimMetallic: 0.82,
    trimRoughness: 0.26,
    alpha: 1.0,
    railColor: new Color3(0.4, 0.86, 1.0),
    emissiveTrim: new Color3(0.02, 0.05, 0.08),
  },
  conference_hall: {
    frameAlbedo: new Color3(0.66, 0.7, 0.74),
    trimAlbedo: new Color3(0.24, 0.28, 0.32),
    innerAlbedo: new Color3(0.38, 0.42, 0.48),
    metallic: 0.88,
    roughness: 0.28,
    trimMetallic: 0.75,
    trimRoughness: 0.32,
    alpha: 0.94,
    railColor: new Color3(0.55, 0.88, 1.0),
    emissiveTrim: new Color3(0.01, 0.03, 0.05),
  },
  stadium: {
    frameAlbedo: new Color3(0.1, 0.13, 0.18),
    trimAlbedo: new Color3(0.18, 0.88, 1.0),
    innerAlbedo: new Color3(0.06, 0.09, 0.14),
    metallic: 0.45,
    roughness: 0.18,
    trimMetallic: 0.3,
    trimRoughness: 0.2,
    alpha: 0.86,
    railColor: new Color3(0.15, 0.95, 1.0),
    emissiveTrim: new Color3(0.06, 0.34, 0.44),
  },
};

export class BoardController {
  private readonly scene: Scene;
  private root: TransformNode;
  private frameMat: PBRMaterial | null = null;
  private trimMat: PBRMaterial | null = null;
  private innerMat: PBRMaterial | null = null;
  private railMat: StandardMaterial | null = null;
  private railGlowMat: StandardMaterial | null = null;
  private railGroup: TransformNode | null = null;
  private railSweepBar: Mesh | null = null;
  private woodBumpTex: DynamicTexture | null = null;
  private meshes: Mesh[] = [];
  private highlightedColumn = 3;
  private targetRailX = getColumnX(3);
  private currentRailX = getColumnX(3);
  private surfaceY = 0;
  private shakeTime = -1;
  private elapsed = 0;
  private currentLocation: LocationId = 'park';

  constructor(scene: Scene) {
    this.scene = scene;
    this.root = new TransformNode('chaukaBoardRoot', scene);
  }

  public build(): void {
    this.disposeGeometry();

    this.woodBumpTex = this.createGrainTexture();
    this.frameMat = new PBRMaterial('boardFrameMat', this.scene);
    this.frameMat.bumpTexture = this.woodBumpTex;
    this.frameMat.bumpTexture.level = 0.28;

    this.trimMat = new PBRMaterial('boardTrimMat', this.scene);
    this.innerMat = new PBRMaterial('boardInnerMat', this.scene);

    this.railMat = new StandardMaterial('columnRailMat', this.scene);
    this.railMat.emissiveColor = RAIL_COLOR.clone();
    this.railMat.diffuseColor = RAIL_COLOR.clone();
    this.railMat.disableLighting = true;
    this.railMat.alpha = 0.2;

    this.railGlowMat = new StandardMaterial('columnRailSweepMat', this.scene);
    this.railGlowMat.emissiveColor = new Color3(1.0, 0.94, 0.78);
    this.railGlowMat.diffuseColor = new Color3(1.0, 0.94, 0.78);
    this.railGlowMat.disableLighting = true;
    this.railGlowMat.alpha = 0.72;

    const halfW = BOARD_WIDTH / 2;
    const faceZ = BOARD_DEPTH / 2;
    const boardBottom = BOARD_BASE_Y;
    const boardTop = boardBottom + BOARD_HEIGHT;
    const boardMidY = boardBottom + BOARD_HEIGHT / 2;

    // Grounded plinth and bevelled side feet
    const basePlinth = MeshBuilder.CreateBox(
      'boardPlinth',
      { width: BOARD_WIDTH + 0.44, height: BOARD_BASE_Y, depth: 1.24 },
      this.scene,
    );
    basePlinth.position.set(0, BOARD_BASE_Y / 2, 0);
    basePlinth.material = this.trimMat;
    this.registerMesh(basePlinth);

    const footCap = MeshBuilder.CreateBox(
      'boardFootCap',
      { width: BOARD_WIDTH + 0.14, height: 0.1, depth: 0.88 },
      this.scene,
    );
    footCap.position.set(0, BOARD_BASE_Y + 0.04, 0);
    footCap.material = this.trimMat;
    this.registerMesh(footCap);

    for (const side of [-1, 1]) {
      const pillar = MeshBuilder.CreateBox(
        side < 0 ? 'boardLeftPillar' : 'boardRightPillar',
        { width: 0.42, height: BOARD_HEIGHT + 0.16, depth: BOARD_DEPTH + 0.18 },
        this.scene,
      );
      pillar.position.set(side * (halfW - 0.18), boardMidY, 0);
      pillar.material = this.frameMat;
      this.registerMesh(pillar);

      const trimStrip = MeshBuilder.CreateCylinder(
        side < 0 ? 'boardLeftTrim' : 'boardRightTrim',
        { height: BOARD_HEIGHT + 0.18, diameter: 0.16, tessellation: 14 },
        this.scene,
      );
      trimStrip.position.set(side * (halfW + 0.03), boardMidY, 0);
      trimStrip.material = this.trimMat;
      this.registerMesh(trimStrip);

      const sideButtress = MeshBuilder.CreateBox(
        side < 0 ? 'boardLeftFoot' : 'boardRightFoot',
        { width: 0.48, height: 0.95, depth: 1.38 },
        this.scene,
      );
      sideButtress.position.set(side * (halfW - 0.16), BOARD_BASE_Y + 0.42, 0);
      sideButtress.material = this.trimMat;
      this.registerMesh(sideButtress);
    }

    // Top and bottom beveled rails
    const topRail = MeshBuilder.CreateBox(
      'boardTopRail',
      { width: BOARD_WIDTH + 0.1, height: 0.34, depth: BOARD_DEPTH + 0.18 },
      this.scene,
    );
    topRail.position.set(0, boardTop - 0.12, 0);
    topRail.material = this.frameMat;
    this.registerMesh(topRail);

    const topAccent = MeshBuilder.CreateBox(
      'boardTopAccent',
      { width: BOARD_WIDTH + 0.16, height: 0.08, depth: BOARD_DEPTH + 0.24 },
      this.scene,
    );
    topAccent.position.set(0, boardTop + 0.06, 0);
    topAccent.material = this.trimMat;
    this.registerMesh(topAccent);

    const bottomRail = MeshBuilder.CreateBox(
      'boardBottomRail',
      { width: BOARD_WIDTH + 0.08, height: 0.26, depth: BOARD_DEPTH + 0.18 },
      this.scene,
    );
    bottomRail.position.set(0, boardBottom + 0.1, 0);
    bottomRail.material = this.frameMat;
    this.registerMesh(bottomRail);

    // Inner vertical column dividers & slot rings for all 7x6 cells
    for (let col = 0; col <= BOARD_COLUMNS; col++) {
      const dividerX = getColumnX(col) - COLUMN_SPACING / 2;
      const divider = MeshBuilder.CreateBox(
        `boardDivider_${col}`,
        { width: 0.12, height: BOARD_HEIGHT - 0.22, depth: BOARD_DEPTH + 0.04 },
        this.scene,
      );
      divider.position.set(dividerX, boardMidY, 0);
      divider.material = this.frameMat;
      this.registerMesh(divider);
    }

    for (let row = 0; row <= BOARD_ROWS; row++) {
      const barY = BOARD_BASE_Y + SLOT_OFFSET_FROM_BASE + row * ROW_SPACING - ROW_SPACING / 2;
      const rowBar = MeshBuilder.CreateBox(
        `boardRowBar_${row}`,
        { width: BOARD_WIDTH - 0.44, height: 0.1, depth: BOARD_DEPTH + 0.06 },
        this.scene,
      );
      rowBar.position.set(0, barY, 0);
      rowBar.material = this.frameMat;
      this.registerMesh(rowBar);
    }

    // Slot rims front & back so openings read crisply against any backdrop
    for (let col = 0; col < BOARD_COLUMNS; col++) {
      const x = getColumnX(col);
      for (let row = 0; row < BOARD_ROWS; row++) {
        const y = BOARD_BASE_Y + SLOT_OFFSET_FROM_BASE + row * ROW_SPACING;
        for (const zDir of [-1, 1]) {
          const rim = MeshBuilder.CreateTorus(
            `slotRim_${col}_${row}_${zDir > 0 ? 'b' : 'f'}`,
            { diameter: 0.9, thickness: 0.065, tessellation: 28 },
            this.scene,
          );
          rim.rotation.x = Math.PI / 2;
          rim.position.set(x, y, zDir * (faceZ - 0.02));
          rim.material = this.innerMat;
          this.registerMesh(rim);
        }
      }
    }

    // Subtle column label markers (A..G) on the top rail
    for (let col = 0; col < BOARD_COLUMNS; col++) {
      const letter = String.fromCharCode(65 + col);
      const labelMesh = MeshBuilder.CreatePlane(
        `colLabel_${letter}`,
        { width: 0.42, height: 0.24 },
        this.scene,
      );
      labelMesh.position.set(getColumnX(col), boardTop - 0.12, -faceZ - 0.105);
      labelMesh.material = this.createColumnLabelMaterial(letter);
      this.registerMesh(labelMesh);
    }

    // Animated vertical light-sweep emissive rail highlighting selected column
    this.railGroup = new TransformNode('columnHighlightRail', this.scene);
    this.railGroup.parent = this.root;
    this.railGroup.position.set(this.currentRailX, boardMidY, -faceZ - 0.11);

    const railBackdrop = MeshBuilder.CreateBox(
      'columnRailBackdrop',
      { width: COLUMN_SPACING * 0.92, height: BOARD_HEIGHT + 0.15, depth: 0.02 },
      this.scene,
    );
    railBackdrop.material = this.railMat;
    railBackdrop.isPickable = false;
    railBackdrop.parent = this.railGroup;
    this.meshes.push(railBackdrop);

    for (const side of [-1, 1]) {
      const railEdge = MeshBuilder.CreateBox(
        `columnRailEdge_${side}`,
        { width: 0.04, height: BOARD_HEIGHT + 0.22, depth: 0.03 },
        this.scene,
      );
      railEdge.position.set(side * (COLUMN_SPACING * 0.46), 0, -0.01);
      railEdge.material = this.railGlowMat;
      railEdge.isPickable = false;
      railEdge.parent = this.railGroup;
      this.meshes.push(railEdge);
    }

    this.railSweepBar = MeshBuilder.CreateBox(
      'columnRailSweep',
      { width: COLUMN_SPACING * 0.92, height: 0.42, depth: 0.035 },
      this.scene,
    );
    this.railSweepBar.position.set(0, 0, -0.015);
    this.railSweepBar.material = this.railGlowMat;
    this.railSweepBar.isPickable = false;
    this.railSweepBar.parent = this.railGroup;
    this.meshes.push(this.railSweepBar);

    this.applyLocationMaterial(this.currentLocation);
    this.setSurfaceY(this.surfaceY);
  }

  public applyLocationMaterial(location: LocationId): void {
    this.currentLocation = location;
    const theme = BOARD_THEMES[location];

    if (this.frameMat) {
      this.frameMat.albedoColor = theme.frameAlbedo.clone();
      this.frameMat.metallic = theme.metallic;
      this.frameMat.roughness = theme.roughness;
      this.frameMat.alpha = theme.alpha;
    }

    if (this.trimMat) {
      this.trimMat.albedoColor = theme.trimAlbedo.clone();
      this.trimMat.metallic = theme.trimMetallic;
      this.trimMat.roughness = theme.trimRoughness;
      this.trimMat.emissiveColor = theme.emissiveTrim.clone();
    }

    if (this.innerMat) {
      this.innerMat.albedoColor = theme.innerAlbedo.clone();
      this.innerMat.metallic = theme.trimMetallic * 0.55;
      this.innerMat.roughness = Math.min(0.65, theme.roughness + 0.12);
    }

    if (this.railMat) {
      this.railMat.emissiveColor = theme.railColor.clone();
      this.railMat.diffuseColor = theme.railColor.clone();
    }
    if (this.railGlowMat) {
      this.railGlowMat.emissiveColor = Color3.Lerp(theme.railColor, Color3.White(), 0.45);
      this.railGlowMat.diffuseColor = this.railGlowMat.emissiveColor.clone();
    }
  }

  public setHighlightedColumn(col: number): void {
    const clamped = Math.max(0, Math.min(BOARD_COLUMNS - 1, Math.round(col)));
    this.highlightedColumn = clamped;
    this.targetRailX = getColumnX(clamped);
  }

  public setSurfaceY(y: number): void {
    this.surfaceY = y;
    currentSurfaceY = y;
    this.root.position.y = y;
  }

  public triggerMicroShake(): void {
    this.shakeTime = 0;
  }

  public pickColumnFromPointer(screenX: number, screenY: number): number | null {
    const ray = this.scene.createPickingRay(screenX, screenY, null, this.scene.activeCamera);
    const boardPlane = Plane.FromPositionAndNormal(
      new Vector3(0, this.surfaceY + BOARD_BASE_Y + BOARD_HEIGHT / 2, 0),
      new Vector3(0, 0, -1),
    );
    const distance = ray.intersectsPlane(boardPlane);
    if (distance === null || distance < 0) {
      return null;
    }

    const hit = ray.origin.add(ray.direction.scale(distance));
    const minY = this.surfaceY + BOARD_BASE_Y - 0.15;
    const maxY = getHoverY() + 1.05;
    const halfSpan = (BOARD_COLUMNS * COLUMN_SPACING) / 2;

    if (hit.y < minY || hit.y > maxY) {
      return null;
    }
    if (hit.x < -halfSpan || hit.x > halfSpan) {
      return null;
    }

    const col = Math.floor((hit.x + halfSpan) / COLUMN_SPACING);
    return Math.max(0, Math.min(BOARD_COLUMNS - 1, col));
  }

  public getHighlightedColumn(): number {
    return this.highlightedColumn;
  }

  public update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    this.elapsed += safeDt;

    // Smoothly glide highlight rail
    this.currentRailX += (this.targetRailX - this.currentRailX) * (1 - Math.exp(-16 * safeDt));
    if (this.railGroup) {
      this.railGroup.position.x = this.currentRailX;
    }

    // Animated light sweep traveling vertically down the active column rail
    if (this.railSweepBar) {
      const cycle = (this.elapsed * 0.85) % 1;
      const halfTravel = BOARD_HEIGHT * 0.48;
      this.railSweepBar.position.y = halfTravel - cycle * (halfTravel * 2);
      const fade = Math.sin(cycle * Math.PI);
      if (this.railGlowMat) {
        this.railGlowMat.alpha = 0.28 + fade * 0.56;
      }
    }

    // Damped vertical impulse micro-shake on disc impact
    let shakeOffsetY = 0;
    if (this.shakeTime >= 0) {
      this.shakeTime += safeDt;
      const duration = 0.26;
      if (this.shakeTime >= duration) {
        this.shakeTime = -1;
      } else {
        const decay = Math.exp(-14 * this.shakeTime);
        shakeOffsetY = -0.095 * decay * Math.sin(this.shakeTime * 48);
      }
    }
    this.root.position.y = this.surfaceY + shakeOffsetY;
  }

  public dispose(): void {
    this.disposeGeometry();
    this.root.dispose();
  }

  private registerMesh(mesh: Mesh): void {
    mesh.parent = this.root;
    mesh.receiveShadows = true;
    this.meshes.push(mesh);
  }

  private createGrainTexture(): DynamicTexture {
    const tex = new DynamicTexture('boardGrainTex', { width: 256, height: 256 }, this.scene, false);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);

    for (let y = 0; y < 256; y += 2) {
      const wave = Math.sin(y * 0.11) * 18 + Math.sin(y * 0.37) * 9;
      const shade = Math.max(92, Math.min(168, Math.round(128 + wave)));
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, 256, 2);
    }
    tex.update();
    return tex;
  }

  private createColumnLabelMaterial(letter: string): StandardMaterial {
    const tex = new DynamicTexture(`colLabelTex_${letter}`, { width: 128, height: 64 }, this.scene, false);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, 128, 64);
    ctx.fillStyle = 'rgba(255, 250, 240, 0.9)';
    ctx.font = 'bold 40px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter, 64, 34);
    tex.hasAlpha = true;
    tex.update();

    const mat = new StandardMaterial(`colLabelMat_${letter}`, this.scene);
    mat.diffuseTexture = tex;
    mat.emissiveTexture = tex;
    mat.opacityTexture = tex;
    mat.disableLighting = true;
    mat.useAlphaFromDiffuseTexture = true;
    return mat;
  }

  private disposeGeometry(): void {
    for (const mesh of this.meshes) {
      const mat = mesh.material;
      mesh.dispose(false, false);
      if (
        mat &&
        mat !== this.frameMat &&
        mat !== this.trimMat &&
        mat !== this.innerMat &&
        mat !== this.railMat &&
        mat !== this.railGlowMat
      ) {
        if (mat instanceof StandardMaterial) {
          mat.diffuseTexture?.dispose();
          mat.emissiveTexture?.dispose();
          mat.opacityTexture?.dispose();
        }
        mat.dispose();
      }
    }
    this.meshes = [];

    this.railGroup?.dispose();
    this.railGroup = null;
    this.railSweepBar = null;

    this.frameMat?.dispose();
    this.frameMat = null;
    this.trimMat?.dispose();
    this.trimMat = null;
    this.innerMat?.dispose();
    this.innerMat = null;
    this.railMat?.dispose();
    this.railMat = null;
    this.railGlowMat?.dispose();
    this.railGlowMat = null;
    this.woodBumpTex?.dispose();
    this.woodBumpTex = null;
  }
}
