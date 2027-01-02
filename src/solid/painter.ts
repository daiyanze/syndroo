import * as THREE from 'three';

/** What a crowd is made of, whichever way it is drawn. */
export type Look = THREE.MeshLambertMaterialParameters & THREE.MeshBasicMaterialParameters;

/** What stands between a `Stage` and the graphics card. There is one for WebGL and one for WebGPU, and all that differs between them is in here. */
export interface Painter {
  readonly api: 'webgl' | 'webgpu';
  size(w: number, h: number, ratio: number): void;
  /** The shadows of this light are worked out anew for the next picture. */
  shadowsChanged(sun: THREE.DirectionalLight): void;
  /** One picture. What is `over` it hides all of it. */
  render(scene: THREE.Scene, camera: THREE.Camera, over: [scene: THREE.Scene, camera: THREE.Camera] | null): void;
  cost(): { calls: number; triangles: number };
  ready(map: THREE.Texture): void;
  /** Shows a part of its picture: `spot` says which, and `look` how solid it is and how much white is in it. `cut` ones have hard rims. */
  cards(o: Look & { map: THREE.Texture }, lit: boolean, cut: boolean): THREE.Material;
  /** Each one has a `fade` of its own. */
  fading(o: Look, lit: boolean): THREE.Material;
}

/** What came of trying a solid canvas. It is kept: when it was given back at once, the next stage brought the whole page to a stop in that same emulator. */
let trial: { gl: WebGL2RenderingContext | null; solid: boolean } | null = null;

/**
 * WebGL with low delay, which three.js has no word for. The canvas keeps its picture, or the screen may catch it just after the
 * browser has emptied it. And it should be solid, as Chrome asks for nothing of the page to lie over one that is not. But Chrome in the
 * Android emulator draws nothing at all on a solid one and reports no error, so that is tried out on another canvas first.
 */
function soon(canvas: HTMLCanvasElement, how: WebGLContextAttributes): WebGL2RenderingContext | null {
  const make = (c: HTMLCanvasElement, alpha: boolean) => c.getContext('webgl2', { ...how, alpha, depth: true, stencil: false, preserveDrawingBuffer: true, desynchronized: true } as WebGLContextAttributes) as WebGL2RenderingContext | null;
  if (!trial) {
    const c = document.createElement('canvas'), dot = new Uint8Array(4);
    c.width = c.height = 4;
    const gl = make(c, false);
    if (gl) {
      gl.clearColor(1, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.readPixels(1, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot);
    }
    trial = { gl, solid: dot[0]! > 200 };
  }
  return make(canvas, !trial.solid);
}

export class WebGLPainter implements Painter {
  readonly api = 'webgl';
  private gl: THREE.WebGLRenderer;
  /** Which version of each picture the graphics card has. */
  private sent = new WeakMap<THREE.Texture, number>();

  constructor(canvas: HTMLCanvasElement, shadows: boolean, lowDelay = false) {
    const how = { antialias: true, powerPreference: 'high-performance' } as const;
    const context = lowDelay ? soon(canvas, how) : null;
    this.gl = new THREE.WebGLRenderer({ canvas, ...how, ...(context && { context, preserveDrawingBuffer: true }) });
    this.gl.autoClear = false;
    this.gl.info.autoReset = false;
    this.gl.shadowMap.enabled = shadows;
    this.gl.shadowMap.autoUpdate = false;
  }
  size(w: number, h: number, ratio: number): void { this.gl.setPixelRatio(ratio); this.gl.setSize(w, h, false); }
  shadowsChanged(): void { this.gl.shadowMap.needsUpdate = true; }
  render(scene: THREE.Scene, camera: THREE.Camera, over: [THREE.Scene, THREE.Camera] | null): void {
    const { gl, sent } = this;
    gl.info.reset();
    // Pictures go to the card before anything is drawn, and three.js empties the canvas itself, after
    // the shadows. Once a picture is begun, whatever else the card is given makes it put away all
    // that is drawn and fetch it again, which on a large screen took as long as the drawing.
    scene.traverseVisible((o) => {
      const map = ((o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined)?.map;
      if (map && sent.get(map) !== map.version) { gl.initTexture(map); sent.set(map, map.version); }
    });
    gl.autoClear = true;
    gl.render(scene, camera);
    gl.autoClear = false;
    if (!over) return;
    gl.clearDepth();
    gl.render(...over);
  }
  cost(): { calls: number; triangles: number } { const { calls, triangles } = this.gl.info.render; return { calls, triangles }; }
  ready(map: THREE.Texture): void { this.gl.initTexture(map); }

  cards(o: Look, lit: boolean, cut: boolean): THREE.Material {
    const mat = lit ? new THREE.MeshLambertMaterial(o) : new THREE.MeshBasicMaterial(o);
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 spot; attribute vec2 look; varying vec2 vSpot; varying vec2 vLook;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvSpot = vec2(mix(spot.x, spot.z, uv.x), 1.0 - mix(spot.w, spot.y, uv.y)); vLook = look;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSpot; varying vec2 vLook;')
        .replace('#include <map_fragment>', `vec4 texel = texture2D(map, vSpot); ${cut ? 'if (texel.a < 0.5) discard; texel.a = 1.0;' : ''} texel.rgb = mix(texel.rgb, vec3(1.0), vLook.y); diffuseColor *= texel; diffuseColor.a *= vLook.x;`);
    };
    mat.customProgramCacheKey = () => `cards ${cut}`;
    return mat;
  }
  fading(o: Look, lit: boolean): THREE.Material {
    const mat = lit ? new THREE.MeshLambertMaterial(o) : new THREE.MeshBasicMaterial(o);
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float fade; varying float vFade;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = fade;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFade;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vFade;');
    };
    mat.customProgramCacheKey = () => 'fading blocks';
    return mat;
  }
}
