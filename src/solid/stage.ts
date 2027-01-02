import * as THREE from 'three';
import type { Atlas } from './atlas';
import { WebGLPainter } from './painter';
import type { Painter } from './painter';
import { Same } from './same';
import { Pace } from '../pace';
import { dozing, picture, watch } from '../picture';

/** The camera as somebody's eyes. `yaw` 0 looks up the map, a quarter turn looks right; `pitch` goes up. */
export interface Eye { x: number; y: number; z: number; yaw: number; pitch: number; /** Degrees from top to bottom. */ fov: number; roll?: number }
/** The camera high above, without perspective. It looks at a place on the ground and shows `tall` units above and below it. */
export interface Raised { x: number; z: number; tall: number }
export interface Light {
  /** Light from the sky and from the ground, and how strong both are. */
  sky: string; ground: string; soft: number;
  sun: string; hard: number;
  /** Where the sun stands, seen from the middle of the lit area. */
  from: [x: number, y: number, z: number];
  /** The middle of the area that has shadows, and how far it reaches. */
  over: [x: number, z: number]; reach: number;
}

export interface StageOptions {
  /**
   * What is drawn goes to the screen without waiting for the rest of the page, where the browser can do that. Others take no
   * notice, and neither does WebGPU. The picture may tear. Try it on the devices you care about.
   */
  lowDelay?: boolean;
}

/**
 * The world with depth, its light and its camera. Games put things on it with `Shapes`, `Blocks`,
 * `Cards`, `Reliefs` and `Sheet`, say where the camera is, and call `render`.
 *
 * x goes right, z towards the camera of a raised view, y up. It draws with WebGL. Where the browser
 * has none, making one throws: catch it and tell the player. For WebGPU there is `openWebGPU`.
 */
export class Stage {
  /** @internal */ readonly scene = new THREE.Scene();
  /** @internal */ readonly same = new Same(this.scene);
  /** @internal */ readonly held = new THREE.Group();
  /** @internal */ readonly painter: Painter;
  private hands = new THREE.Scene();
  private handCam = new THREE.PerspectiveCamera(54, 1, 0.01, 10);
  private eyes = new THREE.PerspectiveCamera(70, 1, 0.05, 200);
  private above = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 160);
  private isEye = true;
  private w = 1;
  private h = 1;
  private soft = new THREE.HemisphereLight();
  private sun = new THREE.DirectionalLight();
  private v = new THREE.Vector3();
  /** How sharp it is drawn, as a share of what the screen can show. `ease` lowers it and never goes above what you have set. */
  sharp = 1;
  private pace = new Pace();
  /** What the game has set, and what `ease` has made of it. */
  private top = 1;
  private eased = 1;

  /** `slant` is the way from the ground to a raised camera, as height and distance towards the viewer. `shadows` is how fine they are, 0 for none. */
  constructor(canvas: HTMLCanvasElement, slant?: [up: number, back: number], shadows?: number, how?: StageOptions);
  /** @internal */ constructor(canvas: HTMLCanvasElement, slant?: [up: number, back: number], shadows?: number, how?: StageOptions, painter?: Painter);
  constructor(canvas: HTMLCanvasElement, private slant: [up: number, back: number] = [30, 21], shadows = 4096, how: StageOptions = {}, painter?: Painter) {
    watch.staged = true;
    this.painter = painter ?? new WebGLPainter(canvas, shadows > 0, how.lowDelay);
    // Only what stands still throws shadows, so they are worked out once and again when it changes.
    this.shadowsChanged();
    this.sun.castShadow = shadows > 0;
    this.sun.shadow.mapSize.set(shadows, shadows);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.soft, this.sun, this.sun.target);
    const lamp = new THREE.DirectionalLight('#fff', 1.6);
    lamp.position.set(2, 4, 3);
    this.hands.add(new THREE.HemisphereLight('#fff', '#aab', 2.6), lamp, this.held);
    this.held.visible = false;
  }
  /** What it draws with. */
  get api(): 'webgl' | 'webgpu' { return this.painter.api; }
  /** @internal */ get camera(): THREE.Camera { return this.isEye ? this.eyes : this.above; }

  light(l: Light): void {
    this.soft.color.set(l.sky);
    this.soft.groundColor.set(l.ground);
    this.soft.intensity = l.soft;
    this.sun.color.set(l.sun);
    this.sun.intensity = l.hard;
    this.sun.target.position.set(l.over[0], 0, l.over[1]);
    this.sun.position.set(l.over[0] + l.from[0], l.from[1], l.over[1] + l.from[2]);
    const r = l.reach;
    Object.assign(this.sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: Math.hypot(...l.from) + r * 2 });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.shadowsChanged();
  }
  /** The colour behind everything, and that of the haze between two distances, if there is any. */
  air(sky: string, haze?: [color: string, near: number, far: number]): void {
    // Changed and not made anew, so that a sky may change with every picture.
    if (this.scene.background instanceof THREE.Color) this.scene.background.set(sky); else this.scene.background = new THREE.Color(sky);
    const f = this.scene.fog;
    if (haze && f instanceof THREE.Fog) { f.color.set(haze[0]); f.near = haze[1]; f.far = haze[2]; }
    else this.scene.fog = haze ? new THREE.Fog(...haze) : null;
  }
  /** How near and how far somebody's eyes see. For a sea or a wide land; what is nearer than `near` is cut off, and the farther apart both are, the sooner flat things on the ground flicker. */
  reach(near: number, far: number): void { this.eyes.near = near; this.eyes.far = far; this.eyes.updateProjectionMatrix(); }
  /** Moves the area that has shadows, for a world too wide to have them everywhere. */
  follow(x: number, z: number): void {
    const { target, position } = this.sun, dx = x - target.position.x, dz = z - target.position.z;
    target.position.x = x; target.position.z = z; position.x += dx; position.z += dz;
    this.shadowsChanged();
  }
  shadowsChanged(): void { this.painter.shadowsChanged(this.sun); }

  /** The size of the window in its own units. */
  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.painter.size(w, h, picture.scale() * this.sharp);
    this.eyes.aspect = this.handCam.aspect = w / h;
    this.handCam.updateProjectionMatrix();
  }
  /**
   * Call for every picture with the time since the last one. Rather less sharp than slow, and sharp again when it can be: true when it
   * has just changed. Where fewer pixels do not help, such as on a phone that saves its battery and shows only 30 pictures a second, it stays sharp.
   */
  ease(ms: number, least = 0.5): boolean {
    if (this.sharp !== this.eased) { this.top = this.sharp; this.pace = new Pace(); this.eased = this.sharp; }
    // Few pictures because nobody is there say nothing about the device.
    if (dozing()) return false;
    if (!this.pace.tell(ms, picture.limit, this.top, least)) return false;
    this.sharp = this.eased = this.pace.share(this.top, least);
    this.resize(this.w, this.h);
    // Another size empties the canvas, and it would be shown empty for as long as one picture.
    this.render();
    return true;
  }

  look(e: Eye): void {
    this.isEye = true;
    this.eyes.position.set(e.x, e.y, e.z);
    this.eyes.rotation.set(e.pitch, -e.yaw, e.roll ?? 0, 'YXZ');
    this.eyes.fov = e.fov;
    this.eyes.updateProjectionMatrix();
    this.eyes.updateMatrixWorld();
  }
  lookDown(r: Raised): void {
    this.isEye = false;
    const [up, back] = this.slant, d = 60 / Math.hypot(up, back), k = r.tall, a = this.w / this.h;
    Object.assign(this.above, { left: -k * a, right: k * a, top: k, bottom: -k });
    this.above.updateProjectionMatrix();
    this.above.position.set(r.x, up * d, r.z + back * d);
    this.above.lookAt(r.x, 0, r.z);
    this.above.updateMatrixWorld();
  }
  /** Which place at the height `y` lies under a point of the window, from the raised camera. */
  under(px: number, py: number, y = 0): [x: number, z: number] {
    this.v.set((px / this.w) * 2 - 1, 1 - (py / this.h) * 2, -1).unproject(this.above);
    const t = (this.v.y - y) / this.slant[0];
    return [this.v.x, this.v.z - this.slant[1] * t];
  }
  /** Where a place is in the window, or null if it is behind the camera. */
  spot(x: number, y: number, z: number): [px: number, py: number] | null {
    this.v.set(x, y, z).project(this.camera);
    return this.v.z > 1 ? null : [((this.v.x + 1) / 2) * this.w, ((1 - this.v.y) / 2) * this.h];
  }
  /**
   * Like `spot`, but never null: what is behind the camera comes far outside the window, on the side on which it is.
   * For the arrow of `atEdge`, which needs to know where to point.
   */
  toward(x: number, y: number, z: number): [px: number, py: number] {
    this.v.set(x, y, z).applyMatrix4(this.camera.matrixWorldInverse);
    if (this.isEye && this.v.z > -1e-3) {
      // Exactly behind, either side will do.
      const side = this.v.x || 1e-6, k = (1e4 * (this.w + this.h)) / Math.hypot(side, this.v.y);
      return [this.w / 2 + side * k, this.h / 2 - this.v.y * k];
    }
    this.v.set(x, y, z).project(this.camera);
    return [((this.v.x + 1) / 2) * this.w, ((1 - this.v.y) / 2) * this.h];
  }

  render(): void { this.same.ready(this.camera); this.painter.render(this.scene, this.camera, this.isEye && this.held.visible ? [this.hands, this.handCam] : null); }
  /**
   * Draws everything there is once, also what is hidden now, so that the graphics card does not stop
   * to prepare it when it first shows in the middle of the game. It takes a moment: call it when all
   * is on the stage and the player still waits.
   */
  warm(): void {
    this.same.ready(this.camera);
    const back: (() => void)[] = [];
    for (const all of [this.scene, this.hands]) all.traverse((o) => {
      const { visible, frustumCulled } = o, crowd = o as THREE.InstancedMesh, count = crowd.isInstancedMesh ? crowd.count : null;
      back.push(() => { o.visible = visible; o.frustumCulled = frustumCulled; if (count !== null) crowd.count = count; });
      // What has no shape yet can not be drawn.
      o.visible = !(o as THREE.Mesh).isMesh || !!(o as THREE.Mesh).geometry.attributes.position;
      o.frustumCulled = false;
      if (count === 0) crowd.count = 1;
    });
    // With haze and without it are two different things to prepare, and a game that has two views often has both.
    const { fog } = this.scene;
    for (const f of [fog ? null : new THREE.Fog('#fff'), fog]) { this.scene.fog = f; this.painter.render(this.scene, this.camera, [this.hands, this.handCam]); }
    for (const f of back) f();
    // Nobody is to see that one.
    this.render();
  }
  /** What the last picture cost. */
  get cost(): { calls: number; triangles: number } { return this.painter.cost(); }
  /** Brings a picture to the graphics card now and not in the middle of the game. */
  ready(atlas: Atlas): void { this.painter.ready(atlas.map); }
}
