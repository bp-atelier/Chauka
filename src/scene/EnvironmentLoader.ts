import {
  AssetContainer,
  Color3,
  Color4,
  DirectionalLight,
  DynamicTexture,
  HemisphericLight,
  Light,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  PointLight,
  Scene,
  SceneLoader,
  StandardMaterial,
  Texture,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF';
import type { LocationId } from '../types/contracts';

interface AnimatedItem {
  update: (elapsed: number, dt: number) => void;
}

interface ManagedEnvironment {
  root: TransformNode;
  meshes: Mesh[];
  materials: Array<PBRMaterial | StandardMaterial>;
  textures: Texture[];
  lights: Light[];
  baseIntensities: Map<Light, number>;
  animated: AnimatedItem[];
  container: AssetContainer | null;
  surfaceY: number;
}

const LOCATION_SURFACE_Y: Record<LocationId, number> = {
  park: 0.0,
  cafe: 0.0,
  living_room: 0.0,
  conference_hall: 0.0,
  stadium: 0.12,
};

export class EnvironmentLoader {
  private readonly scene: Scene;
  private readonly externalGlbUrls = new Map<LocationId, string>();
  private current: ManagedEnvironment | null = null;
  private dimmed = false;
  private dimFactor = 1.0;
  private targetDimFactor = 1.0;
  private elapsed = 0;

  constructor(scene: Scene) {
    this.scene = scene;
  }

  public setExternalGlbUrl(location: LocationId, url: string): void {
    this.externalGlbUrls.set(location, url);
  }

  public async loadLocation(location: LocationId): Promise<{ surfaceY: number }> {
    this.disposeCurrent();

    const surfaceY = LOCATION_SURFACE_Y[location];
    const root = new TransformNode(`envRoot_${location}`, this.scene);
    const env: ManagedEnvironment = {
      root,
      meshes: [],
      materials: [],
      textures: [],
      lights: [],
      baseIntensities: new Map(),
      animated: [],
      container: null,
      surfaceY,
    };

    const customUrl = this.externalGlbUrls.get(location);
    if (customUrl) {
      try {
        const container = await SceneLoader.LoadAssetContainerAsync('', customUrl, this.scene);
        container.addAllToScene();
        env.container = container;
        this.addDefaultLights(env, location);
        this.current = env;
        this.applyDimmingImmediate();
        return { surfaceY };
      } catch {
        // Fall back to procedural environment when optional GLB pack is unavailable.
      }
    }

    switch (location) {
      case 'park':
        this.buildPark(env);
        break;
      case 'cafe':
        this.buildCafe(env);
        break;
      case 'living_room':
        this.buildLivingRoom(env);
        break;
      case 'conference_hall':
        this.buildConferenceHall(env);
        break;
      case 'stadium':
        this.buildStadium(env);
        break;
    }

    this.current = env;
    this.applyDimmingImmediate();
    return { surfaceY: env.surfaceY };
  }

  public setDimmed(dimmed: boolean): void {
    this.dimmed = dimmed;
    this.targetDimFactor = dimmed ? 0.65 : 1.0;
  }

  public update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    this.elapsed += safeDt;

    if (!this.current) {
      return;
    }

    this.dimFactor += (this.targetDimFactor - this.dimFactor) * (1 - Math.exp(-5 * safeDt));
    for (const light of this.current.lights) {
      const base = this.current.baseIntensities.get(light) ?? 1;
      light.intensity = base * this.dimFactor;
    }

    for (const item of this.current.animated) {
      item.update(this.elapsed, safeDt);
    }
  }

  public dispose(): void {
    this.disposeCurrent();
  }

  private applyDimmingImmediate(): void {
    this.targetDimFactor = this.dimmed ? 0.65 : 1.0;
    this.dimFactor = this.targetDimFactor;
    if (!this.current) {
      return;
    }
    for (const light of this.current.lights) {
      const base = this.current.baseIntensities.get(light) ?? 1;
      light.intensity = base * this.dimFactor;
    }
  }

  private registerMesh(env: ManagedEnvironment, mesh: Mesh, mat: PBRMaterial | StandardMaterial): Mesh {
    mesh.parent = env.root;
    mesh.material = mat;
    mesh.receiveShadows = true;
    mesh.isPickable = false;
    env.meshes.push(mesh);
    return mesh;
  }

  private createPbrMat(
    env: ManagedEnvironment,
    name: string,
    color: Color3,
    roughness = 0.55,
    metallic = 0.05,
  ): PBRMaterial {
    const mat = new PBRMaterial(name, this.scene);
    mat.albedoColor = color;
    mat.roughness = roughness;
    mat.metallic = metallic;
    env.materials.push(mat);
    return mat;
  }

  private createStdMat(
    env: ManagedEnvironment,
    name: string,
    diffuse: Color3,
    emissive?: Color3,
  ): StandardMaterial {
    const mat = new StandardMaterial(name, this.scene);
    mat.diffuseColor = diffuse;
    if (emissive) {
      mat.emissiveColor = emissive;
    }
    env.materials.push(mat);
    return mat;
  }

  private registerLight(env: ManagedEnvironment, light: Light, intensity: number): void {
    light.intensity = intensity;
    env.lights.push(light);
    env.baseIntensities.set(light, intensity);
  }

  private addSkyDome(env: ManagedEnvironment, topHex: string, midHex: string, bottomHex: string): void {
    const tex = new DynamicTexture('envSkyTex', { width: 64, height: 256 }, this.scene, false);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, topHex);
    grad.addColorStop(0.55, midHex);
    grad.addColorStop(1.0, bottomHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 256);
    tex.update();
    env.textures.push(tex);

    const skyMat = new StandardMaterial('envSkyMat', this.scene);
    skyMat.emissiveTexture = tex;
    skyMat.disableLighting = true;
    skyMat.backFaceCulling = false;
    env.materials.push(skyMat);

    const dome = MeshBuilder.CreateSphere('envSkyDome', { diameter: 140, segments: 20 }, this.scene);
    dome.position.y = 4;
    this.registerMesh(env, dome, skyMat);
  }

  private addDefaultLights(env: ManagedEnvironment, location: LocationId): void {
    const hemi = new HemisphericLight(`envHemi_${location}`, new Vector3(0, 1, -0.4), this.scene);
    hemi.groundColor = new Color3(0.25, 0.22, 0.2);
    this.registerLight(env, hemi, 0.85);

    const key = new DirectionalLight(`envKey_${location}`, new Vector3(-0.45, -0.82, 0.55), this.scene);
    key.position.set(10, 18, -12);
    this.registerLight(env, key, 1.35);
  }

  // ---------------------------------------------------------------------------
  // 1. PARK (default): sunlit slatted timber bench, trees, gliding birds, walkers
  // ---------------------------------------------------------------------------
  private buildPark(env: ManagedEnvironment): void {
    this.scene.clearColor = new Color4(0.56, 0.78, 0.96, 1.0);
    this.addSkyDome(env, '#3D82C4', '#8ECAE6', '#DCEEF5');

    const hemi = new HemisphericLight('parkHemi', new Vector3(0, 1, -0.3), this.scene);
    hemi.diffuse = new Color3(0.95, 0.97, 1.0);
    hemi.groundColor = new Color3(0.32, 0.42, 0.22);
    this.registerLight(env, hemi, 0.92);

    const sun = new DirectionalLight('parkSun', new Vector3(-0.5, -0.78, 0.48), this.scene);
    sun.diffuse = new Color3(1.0, 0.93, 0.78);
    sun.position.set(14, 22, -12);
    this.registerLight(env, sun, 1.55);

    const timberMat = this.createPbrMat(env, 'parkTimberMat', new Color3(0.58, 0.38, 0.22), 0.72, 0.04);
    const ironMat = this.createPbrMat(env, 'parkIronMat', new Color3(0.14, 0.16, 0.18), 0.48, 0.78);
    const grassMat = this.createPbrMat(env, 'parkGrassMat', new Color3(0.28, 0.5, 0.22), 0.9, 0.0);
    const pathMat = this.createPbrMat(env, 'parkPathMat', new Color3(0.68, 0.63, 0.54), 0.92, 0.0);
    const barkMat = this.createPbrMat(env, 'parkBarkMat', new Color3(0.32, 0.22, 0.14), 0.88, 0.0);
    const leafMat = this.createPbrMat(env, 'parkLeafMat', new Color3(0.26, 0.56, 0.24), 0.78, 0.0);
    const warmLeafMat = this.createPbrMat(env, 'parkWarmLeafMat', new Color3(0.84, 0.56, 0.22), 0.78, 0.0);

    // Slatted timber park bench surface right at y = 0
    for (let i = 0; i < 5; i++) {
      const slat = MeshBuilder.CreateBox(`benchSlat_${i}`, { width: 13.8, height: 0.26, depth: 0.72 }, this.scene);
      slat.position.set(0, -0.13, -1.55 + i * 0.8);
      this.registerMesh(env, slat, timberMat);
    }

    // Cast-iron armrests & legs
    for (const side of [-1, 1]) {
      const arm = MeshBuilder.CreateBox(`benchArm_${side}`, { width: 0.24, height: 0.2, depth: 3.6 }, this.scene);
      arm.position.set(side * 6.5, 0.92, 0.05);
      this.registerMesh(env, arm, ironMat);

      for (const z of [-1.4, 1.5]) {
        const leg = MeshBuilder.CreateBox(`benchLeg_${side}_${z}`, { width: 0.28, height: 2.3, depth: 0.3 }, this.scene);
        leg.position.set(side * 6.2, -1.25, z);
        this.registerMesh(env, leg, ironMat);
      }
    }

    // Scattered autumn leaves on bench top
    for (let i = 0; i < 9; i++) {
      const leaf = MeshBuilder.CreateDisc(`parkLeaf_${i}`, { radius: 0.16 + (i % 3) * 0.04, tessellation: 6 }, this.scene);
      leaf.rotation.x = Math.PI / 2;
      leaf.rotation.y = i * 0.75;
      leaf.position.set(-5.2 + i * 1.32, 0.02, -0.8 + ((i * 3) % 5) * 0.35);
      this.registerMesh(env, leaf, i % 2 === 0 ? warmLeafMat : leafMat);
    }

    // Distant lawn & walking path
    const lawn = MeshBuilder.CreateGround('parkLawn', { width: 96, height: 96 }, this.scene);
    lawn.position.set(0, -2.4, 24);
    this.registerMesh(env, lawn, grassMat);

    const path = MeshBuilder.CreateBox('parkWalkPath', { width: 96, height: 0.08, depth: 4.2 }, this.scene);
    path.position.set(0, -2.35, 16);
    this.registerMesh(env, path, pathMat);

    // Swaying canopy trees
    const treePositions = [
      new Vector3(-13, -2.4, 11),
      new Vector3(-7.5, -2.4, 20),
      new Vector3(9.5, -2.4, 19),
      new Vector3(14, -2.4, 10),
    ];
    treePositions.forEach((pos, idx) => {
      const trunk = MeshBuilder.CreateCylinder(`treeTrunk_${idx}`, { height: 7.2, diameterTop: 0.55, diameterBottom: 0.95 }, this.scene);
      trunk.position.set(pos.x, pos.y + 3.6, pos.z);
      this.registerMesh(env, trunk, barkMat);

      const canopy = MeshBuilder.CreateSphere(`treeCanopy_${idx}`, { diameter: 5.4 + (idx % 2) * 1.2, segments: 12 }, this.scene);
      canopy.position.set(pos.x, pos.y + 8.0, pos.z);
      this.registerMesh(env, canopy, idx % 2 === 0 ? leafMat : warmLeafMat);

      env.animated.push({
        update: (t) => {
          canopy.position.x = pos.x + Math.sin(t * 0.9 + idx * 1.5) * 0.14;
          canopy.rotation.z = Math.sin(t * 0.7 + idx) * 0.03;
        },
      });
    });

    // Gliding distant birds
    const birdMat = this.createStdMat(env, 'birdMat', new Color3(0.18, 0.2, 0.24));
    for (let i = 0; i < 3; i++) {
      const bird = MeshBuilder.CreateBox(`parkBird_${i}`, { width: 0.95, height: 0.08, depth: 0.2 }, this.scene);
      const baseZ = 28 + i * 6;
      const baseY = 12 + i * 2.2;
      this.registerMesh(env, bird, birdMat);
      env.animated.push({
        update: (t) => {
          bird.position.x = ((t * (1.8 + i * 0.4) + i * 16) % 52) - 26;
          bird.position.y = baseY + Math.sin(t * 3.8 + i) * 0.35;
          bird.position.z = baseZ;
          bird.rotation.z = Math.sin(t * 6.0 + i) * 0.22;
        },
      });
    }

    // Gently animated distant figures walking along path
    const walkerMat = this.createPbrMat(env, 'walkerMat', new Color3(0.28, 0.34, 0.44), 0.8, 0.0);
    for (let i = 0; i < 2; i++) {
      const dir = i === 0 ? 1 : -1;
      const walker = MeshBuilder.CreateCapsule(`walker_${i}`, { height: 2.2, radius: 0.32 }, this.scene);
      this.registerMesh(env, walker, walkerMat);
      env.animated.push({
        update: (t) => {
          const span = 44;
          const x = ((t * 1.15 * dir + i * 22) % span + span) % span - span / 2;
          walker.position.set(x, -1.25 + Math.abs(Math.sin(t * 4.5 + i)) * 0.08, 15.2 + i * 1.6);
        },
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 2. CAFE: marble/walnut bistro table, coffee cup + steam, pastries, pendants
  // ---------------------------------------------------------------------------
  private buildCafe(env: ManagedEnvironment): void {
    this.scene.clearColor = new Color4(0.22, 0.16, 0.13, 1.0);
    this.addSkyDome(env, '#2B1F1B', '#5A3A28', '#8F5B3C');

    const hemi = new HemisphericLight('cafeHemi', new Vector3(0, 1, 0), this.scene);
    hemi.diffuse = new Color3(1.0, 0.86, 0.68);
    hemi.groundColor = new Color3(0.26, 0.16, 0.12);
    this.registerLight(env, hemi, 0.78);

    const key = new PointLight('cafePendantLight', new Vector3(0, 10.5, -2.5), this.scene);
    key.diffuse = new Color3(1.0, 0.82, 0.56);
    this.registerLight(env, key, 1.85);

    const fill = new DirectionalLight('cafeWindowFill', new Vector3(0.65, -0.45, 0.6), this.scene);
    fill.diffuse = new Color3(1.0, 0.76, 0.54);
    this.registerLight(env, fill, 0.9);

    const marbleMat = this.createPbrMat(env, 'cafeMarbleMat', new Color3(0.9, 0.87, 0.82), 0.24, 0.05);
    const walnutMat = this.createPbrMat(env, 'cafeWalnutMat', new Color3(0.28, 0.17, 0.11), 0.42, 0.08);
    const brassMat = this.createPbrMat(env, 'cafeBrassMat', new Color3(0.86, 0.68, 0.34), 0.24, 0.92);
    const ceramicMat = this.createPbrMat(env, 'cafeCeramicMat', new Color3(0.95, 0.92, 0.88), 0.22, 0.05);
    const glassMat = this.createPbrMat(env, 'cafeGlassMat', new Color3(0.75, 0.88, 0.86), 0.12, 0.05);
    glassMat.alpha = 0.55;

    // Bistro marble tabletop with walnut trim
    const tabletop = MeshBuilder.CreateBox('cafeTableTop', { width: 15.2, height: 0.36, depth: 7.4 }, this.scene);
    tabletop.position.set(0, -0.18, 0);
    this.registerMesh(env, tabletop, marbleMat);

    const trim = MeshBuilder.CreateBox('cafeTableTrim', { width: 15.46, height: 0.22, depth: 7.66 }, this.scene);
    trim.position.set(0, -0.34, 0);
    this.registerMesh(env, trim, walnutMat);

    // Coffee cup & saucer
    const saucer = MeshBuilder.CreateCylinder('coffeeSaucer', { diameter: 1.4, height: 0.12, tessellation: 24 }, this.scene);
    saucer.position.set(-5.8, 0.06, -0.8);
    this.registerMesh(env, saucer, ceramicMat);

    const cup = MeshBuilder.CreateCylinder('coffeeCup', { diameterTop: 0.88, diameterBottom: 0.66, height: 0.72, tessellation: 24 }, this.scene);
    cup.position.set(-5.8, 0.44, -0.8);
    this.registerMesh(env, cup, ceramicMat);

    // Rising steam wisps (simple translucent animated spheres)
    const steamMat = this.createStdMat(env, 'cafeSteamMat', new Color3(1, 0.96, 0.92), new Color3(0.6, 0.55, 0.5));
    steamMat.alpha = 0.22;
    for (let i = 0; i < 4; i++) {
      const puff = MeshBuilder.CreateSphere(`steamPuff_${i}`, { diameter: 0.26, segments: 8 }, this.scene);
      this.registerMesh(env, puff, steamMat);
      env.animated.push({
        update: (t) => {
          const cycle = (t * 0.45 + i * 0.25) % 1;
          puff.position.set(-5.8 + Math.sin(t * 2.2 + i) * 0.14, 0.9 + cycle * 2.2, -0.8);
          const s = 0.6 + cycle * 1.1;
          puff.scaling.set(s, s, s);
        },
      });
    }

    // Pastries plate & glass vase
    const plate = MeshBuilder.CreateCylinder('pastryPlate', { diameter: 1.8, height: 0.12, tessellation: 24 }, this.scene);
    plate.position.set(5.9, 0.06, -0.6);
    this.registerMesh(env, plate, ceramicMat);

    const pastryMat = this.createPbrMat(env, 'pastryMat', new Color3(0.76, 0.5, 0.24), 0.72, 0.0);
    const croissant = MeshBuilder.CreateTorus('pastryCroissant', { diameter: 0.85, thickness: 0.28, tessellation: 18 }, this.scene);
    croissant.position.set(5.9, 0.28, -0.6);
    croissant.rotation.x = 0.1;
    this.registerMesh(env, croissant, pastryMat);

    const vase = MeshBuilder.CreateCylinder('cafeVase', { diameterTop: 0.46, diameterBottom: 0.68, height: 1.45, tessellation: 18 }, this.scene);
    vase.position.set(5.2, 0.72, 1.5);
    this.registerMesh(env, vase, glassMat);

    // Warm pendant lights overhead
    const bulbMat = this.createStdMat(env, 'pendantBulbMat', new Color3(1, 0.9, 0.65), new Color3(1.0, 0.82, 0.45));
    for (const x of [-4.6, 0, 4.6]) {
      const shade = MeshBuilder.CreateCylinder(`pendantShade_${x}`, { diameterTop: 0.45, diameterBottom: 1.55, height: 0.75, tessellation: 20 }, this.scene);
      shade.position.set(x, 10.6, 3.6);
      this.registerMesh(env, shade, brassMat);

      const bulb = MeshBuilder.CreateSphere(`pendantBulb_${x}`, { diameter: 0.4, segments: 12 }, this.scene);
      bulb.position.set(x, 10.18, 3.6);
      this.registerMesh(env, bulb, bulbMat);
    }

    // Back wall with warm street window glow
    const wall = MeshBuilder.CreateBox('cafeBackWall', { width: 42, height: 20, depth: 0.6 }, this.scene);
    wall.position.set(0, 6.5, 14);
    this.registerMesh(env, wall, walnutMat);

    const winMat = this.createStdMat(env, 'cafeWindowMat', new Color3(0.95, 0.72, 0.46), new Color3(0.55, 0.34, 0.18));
    for (const x of [-8.5, 0, 8.5]) {
      const pane = MeshBuilder.CreatePlane(`cafeWindow_${x}`, { width: 6.2, height: 8.5 }, this.scene);
      pane.position.set(x, 6.2, 13.65);
      this.registerMesh(env, pane, winMat);
    }
  }

  // ---------------------------------------------------------------------------
  // 3. LIVING ROOM: coffee table, smart TV (DynamicTexture), ticking clock, art
  // ---------------------------------------------------------------------------
  private buildLivingRoom(env: ManagedEnvironment): void {
    this.scene.clearColor = new Color4(0.14, 0.16, 0.22, 1.0);
    this.addSkyDome(env, '#151A24', '#273042', '#1B202C');

    const hemi = new HemisphericLight('livingHemi', new Vector3(0, 1, -0.3), this.scene);
    hemi.diffuse = new Color3(0.94, 0.9, 0.84);
    hemi.groundColor = new Color3(0.22, 0.2, 0.24);
    this.registerLight(env, hemi, 0.8);

    const key = new DirectionalLight('livingKey', new Vector3(-0.35, -0.78, 0.55), this.scene);
    key.diffuse = new Color3(1.0, 0.92, 0.8);
    key.position.set(6, 16, -10);
    this.registerLight(env, key, 1.35);

    const oakMat = this.createPbrMat(env, 'livingOakMat', new Color3(0.46, 0.34, 0.24), 0.48, 0.06);
    const wallMat = this.createPbrMat(env, 'livingWallMat', new Color3(0.24, 0.27, 0.34), 0.85, 0.0);
    const slateMat = this.createPbrMat(env, 'livingSlateMat', new Color3(0.12, 0.14, 0.18), 0.38, 0.4);
    const magMat = this.createPbrMat(env, 'livingMagMat', new Color3(0.86, 0.8, 0.72), 0.55, 0.0);

    // Modern coffee table
    const table = MeshBuilder.CreateBox('coffeeTableTop', { width: 15.6, height: 0.38, depth: 6.8 }, this.scene);
    table.position.set(0, -0.19, 0);
    this.registerMesh(env, table, oakMat);

    // Props: wireless controller, remote, magazine stack
    const controller = MeshBuilder.CreateBox('gameController', { width: 1.35, height: 0.28, depth: 0.85 }, this.scene);
    controller.position.set(-5.7, 0.14, -0.5);
    controller.rotation.y = 0.28;
    this.registerMesh(env, controller, slateMat);

    const remote = MeshBuilder.CreateBox('tvRemote', { width: 0.45, height: 0.12, depth: 1.5 }, this.scene);
    remote.position.set(5.5, 0.06, -0.7);
    remote.rotation.y = -0.22;
    this.registerMesh(env, remote, slateMat);

    const magazine = MeshBuilder.CreateBox('magazineStack', { width: 1.75, height: 0.16, depth: 2.3 }, this.scene);
    magazine.position.set(6.0, 0.08, 1.3);
    magazine.rotation.y = 0.12;
    this.registerMesh(env, magazine, magMat);

    // Back wall
    const wall = MeshBuilder.CreateBox('livingBackWall', { width: 44, height: 22, depth: 0.6 }, this.scene);
    wall.position.set(0, 7.5, 14.5);
    this.registerMesh(env, wall, wallMat);

    // Wall-mounted smart TV with animated DynamicTexture loop
    const tvFrame = MeshBuilder.CreateBox('smartTvFrame', { width: 10.6, height: 6.0, depth: 0.32 }, this.scene);
    tvFrame.position.set(0, 6.2, 13.95);
    this.registerMesh(env, tvFrame, slateMat);

    const tvTex = new DynamicTexture('smartTvTex', { width: 256, height: 144 }, this.scene, false);
    env.textures.push(tvTex);
    const tvMat = new StandardMaterial('smartTvScreenMat', this.scene);
    tvMat.emissiveTexture = tvTex;
    tvMat.disableLighting = true;
    env.materials.push(tvMat);

    const tvScreen = MeshBuilder.CreatePlane('smartTvScreen', { width: 10.0, height: 5.5 }, this.scene);
    tvScreen.position.set(0, 6.2, 13.76);
    this.registerMesh(env, tvScreen, tvMat);

    const tvCtx = tvTex.getContext() as CanvasRenderingContext2D;
    let tvLastUpdate = -1;
    env.animated.push({
      update: (t) => {
        if (t - tvLastUpdate < 0.12) return;
        tvLastUpdate = t;
        const grad = tvCtx.createLinearGradient(0, 0, 256, 144);
        grad.addColorStop(0, `hsl(${(t * 18) % 360}, 62%, 34%)`);
        grad.addColorStop(1, `hsl(${(t * 18 + 90) % 360}, 65%, 20%)`);
        tvCtx.fillStyle = grad;
        tvCtx.fillRect(0, 0, 256, 144);
        tvCtx.fillStyle = 'rgba(255,255,255,0.18)';
        for (let i = 0; i < 4; i++) {
          const x = ((t * 28 + i * 70) % 290) - 20;
          tvCtx.beginPath();
          tvCtx.arc(x, 72 + Math.sin(t + i) * 26, 20, 0, Math.PI * 2);
          tvCtx.fill();
        }
        tvTex.update();
      },
    });

    // Wall clock with ticking second hand
    const clockFace = MeshBuilder.CreateCylinder('wallClockFace', { diameter: 2.3, height: 0.16, tessellation: 28 }, this.scene);
    clockFace.rotation.x = Math.PI / 2;
    clockFace.position.set(-10.5, 8.2, 14.0);
    this.registerMesh(env, clockFace, magMat);

    const secHandPivot = new TransformNode('clockSecondPivot', this.scene);
    secHandPivot.parent = env.root;
    secHandPivot.position.set(-10.5, 8.2, 13.86);
    const secHand = MeshBuilder.CreateBox('clockSecondHand', { width: 0.06, height: 0.92, depth: 0.04 }, this.scene);
    secHand.position.y = 0.42;
    secHand.parent = secHandPivot;
    secHand.material = this.createStdMat(env, 'clockHandMat', new Color3(0.95, 0.35, 0.2), new Color3(0.4, 0.1, 0.05));
    env.meshes.push(secHand);

    env.animated.push({
      update: (t) => {
        const tick = Math.floor(t);
        secHandPivot.rotation.z = -(tick / 60) * Math.PI * 2;
      },
    });

    // Framed art on right side
    const artFrame = MeshBuilder.CreateBox('framedArtFrame', { width: 3.4, height: 4.4, depth: 0.18 }, this.scene);
    artFrame.position.set(10.5, 7.6, 14.0);
    this.registerMesh(env, artFrame, oakMat);

    const artCanvas = MeshBuilder.CreatePlane('framedArtCanvas', { width: 2.9, height: 3.9 }, this.scene);
    artCanvas.position.set(10.5, 7.6, 13.88);
    this.registerMesh(env, artCanvas, this.createStdMat(env, 'artMat', new Color3(0.86, 0.44, 0.3), new Color3(0.18, 0.07, 0.04)));
  }

  // ---------------------------------------------------------------------------
  // 4. CONFERENCE HALL: boardroom table, gooseneck mics, leather folders, skyline
  // ---------------------------------------------------------------------------
  private buildConferenceHall(env: ManagedEnvironment): void {
    this.scene.clearColor = new Color4(0.62, 0.72, 0.82, 1.0);
    this.addSkyDome(env, '#486581', '#829AB1', '#BCCCDC');

    const hemi = new HemisphericLight('confHemi', new Vector3(0, 1, 0), this.scene);
    hemi.diffuse = new Color3(0.96, 0.98, 1.0);
    hemi.groundColor = new Color3(0.32, 0.36, 0.4);
    this.registerLight(env, hemi, 0.95);

    const key = new DirectionalLight('confKey', new Vector3(-0.4, -0.8, 0.48), this.scene);
    key.diffuse = new Color3(0.98, 0.98, 1.0);
    key.position.set(8, 18, -10);
    this.registerLight(env, key, 1.45);

    const tableMat = this.createPbrMat(env, 'confTableMat', new Color3(0.76, 0.78, 0.8), 0.24, 0.28);
    const metalMat = this.createPbrMat(env, 'confMetalMat', new Color3(0.26, 0.3, 0.34), 0.28, 0.86);
    const leatherMat = this.createPbrMat(env, 'confLeatherMat', new Color3(0.16, 0.14, 0.13), 0.56, 0.04);
    const skylineMat = this.createPbrMat(env, 'confSkylineMat', new Color3(0.42, 0.5, 0.58), 0.65, 0.2);

    // Polished boardroom table
    const tabletop = MeshBuilder.CreateBox('confTableTop', { width: 16.4, height: 0.34, depth: 7.6 }, this.scene);
    tabletop.position.set(0, -0.17, 0);
    this.registerMesh(env, tabletop, tableMat);

    // Gooseneck microphones & leather folders
    for (const side of [-1, 1]) {
      const folder = MeshBuilder.CreateBox(`confFolder_${side}`, { width: 2.1, height: 0.08, depth: 2.8 }, this.scene);
      folder.position.set(side * 5.8, 0.04, 0.2);
      folder.rotation.y = side * -0.18;
      this.registerMesh(env, folder, leatherMat);

      const micBase = MeshBuilder.CreateBox(`micBase_${side}`, { width: 0.48, height: 0.1, depth: 0.68 }, this.scene);
      micBase.position.set(side * 5.3, 0.05, -1.5);
      this.registerMesh(env, micBase, metalMat);

      const micStem = MeshBuilder.CreateCylinder(`micStem_${side}`, { height: 1.45, diameter: 0.06, tessellation: 10 }, this.scene);
      micStem.position.set(side * 5.3, 0.72, -1.4);
      micStem.rotation.x = 0.22;
      this.registerMesh(env, micStem, metalMat);

      // Ergonomic chair silhouettes behind table
      const chair = MeshBuilder.CreateBox(`confChair_${side}`, { width: 2.2, height: 3.8, depth: 0.35 }, this.scene);
      chair.position.set(side * 6.8, 1.4, 5.2);
      this.registerMesh(env, chair, leatherMat);
    }

    // Blurred office skyline behind architectural glass wall
    for (let i = 0; i < 9; i++) {
      const h = 10 + ((i * 7) % 14);
      const bldg = MeshBuilder.CreateBox(`skylineBldg_${i}`, { width: 4.8, height: h, depth: 4.2 }, this.scene);
      bldg.position.set(-22 + i * 5.5, h / 2 - 4, 28 + (i % 3) * 4);
      this.registerMesh(env, bldg, skylineMat);
    }
  }

  // ---------------------------------------------------------------------------
  // 5. STADIUM: center-field pedestal, floodlights, cheering crowd, flashes
  // ---------------------------------------------------------------------------
  private buildStadium(env: ManagedEnvironment): void {
    this.scene.clearColor = new Color4(0.05, 0.08, 0.15, 1.0);
    this.addSkyDome(env, '#050A18', '#0E1C36', '#1B3358');

    const hemi = new HemisphericLight('stadiumHemi', new Vector3(0, 1, 0), this.scene);
    hemi.diffuse = new Color3(0.76, 0.88, 1.0);
    hemi.groundColor = new Color3(0.12, 0.26, 0.14);
    this.registerLight(env, hemi, 0.76);

    const key = new DirectionalLight('stadiumKey', new Vector3(-0.35, -0.82, 0.45), this.scene);
    key.diffuse = new Color3(0.92, 0.96, 1.0);
    key.position.set(0, 26, -12);
    this.registerLight(env, key, 1.65);

    const turfMat = this.createPbrMat(env, 'stadiumTurfMat', new Color3(0.14, 0.44, 0.2), 0.9, 0.0);
    const pedestalMat = this.createPbrMat(env, 'stadiumPedestalMat', new Color3(0.14, 0.18, 0.24), 0.3, 0.72);
    const ledMat = this.createStdMat(env, 'stadiumLedMat', new Color3(0.2, 0.92, 1.0), new Color3(0.15, 0.85, 1.0));
    const floodMat = this.createStdMat(env, 'stadiumFloodMat', new Color3(1, 1, 1), new Color3(0.92, 0.96, 1.0));

    // Illuminated center-field pedestal (top surface = 0.12)
    env.surfaceY = LOCATION_SURFACE_Y.stadium;
    const pedestal = MeshBuilder.CreateCylinder('stadiumPedestal', { diameter: 14.5, height: 1.4, tessellation: 40 }, this.scene);
    pedestal.position.set(0, env.surfaceY - 0.7, 0);
    this.registerMesh(env, pedestal, pedestalMat);

    const ledRing = MeshBuilder.CreateTorus('stadiumLedRing', { diameter: 14.6, thickness: 0.14, tessellation: 48 }, this.scene);
    ledRing.position.set(0, env.surfaceY - 0.04, 0);
    this.registerMesh(env, ledRing, ledMat);

    // Turf field below
    const field = MeshBuilder.CreateGround('stadiumField', { width: 96, height: 96 }, this.scene);
    field.position.set(0, -1.25, 14);
    this.registerMesh(env, field, turfMat);

    // Floodlight towers
    for (const side of [-1, 1]) {
      const pole = MeshBuilder.CreateCylinder(`floodPole_${side}`, { height: 22, diameter: 0.85 }, this.scene);
      pole.position.set(side * 21, 9.5, 22);
      this.registerMesh(env, pole, pedestalMat);

      const bank = MeshBuilder.CreateBox(`floodBank_${side}`, { width: 5.5, height: 2.2, depth: 0.6 }, this.scene);
      bank.position.set(side * 21, 20.5, 21.4);
      bank.rotation.y = side * -0.45;
      this.registerMesh(env, bank, floodMat);
    }

    // Tiered crowd silhouettes & sporadic bright camera flashes
    const crowdMat = this.createStdMat(env, 'crowdMat', new Color3(0.28, 0.34, 0.44), new Color3(0.08, 0.12, 0.2));
    for (let row = 0; row < 3; row++) {
      const tier = MeshBuilder.CreateBox(`stadiumTier_${row}`, { width: 58, height: 2.6, depth: 2.6 }, this.scene);
      tier.position.set(0, 1.5 + row * 3.1, 20 + row * 3.5);
      this.registerMesh(env, tier, crowdMat);
    }

    const flashMat = this.createStdMat(env, 'cameraFlashMat', new Color3(1, 1, 1), new Color3(1, 1, 1));
    for (let i = 0; i < 6; i++) {
      const flash = MeshBuilder.CreateSphere(`crowdFlash_${i}`, { diameter: 0.48, segments: 6 }, this.scene);
      const baseX = -20 + i * 8 + (i % 2) * 1.5;
      const baseY = 2.6 + (i % 3) * 3.1;
      const baseZ = 18.8 + (i % 3) * 3.5;
      flash.position.set(baseX, baseY, baseZ);
      this.registerMesh(env, flash, flashMat);
      env.animated.push({
        update: (t) => {
          const pulse = Math.sin(t * (2.6 + i * 0.7) + i * 2.1);
          const visible = pulse > 0.94;
          flash.setEnabled(visible);
        },
      });
    }
  }

  private disposeCurrent(): void {
    if (!this.current) {
      return;
    }

    const env = this.current;
    this.current = null;

    if (env.container) {
      env.container.removeAllFromScene();
      env.container.dispose();
    }

    for (const mesh of env.meshes) {
      mesh.dispose(false, false);
    }
    for (const mat of env.materials) {
      mat.dispose(false, false);
    }
    for (const tex of env.textures) {
      tex.dispose();
    }
    for (const light of env.lights) {
      light.dispose();
    }
    env.root.dispose();
  }
}
