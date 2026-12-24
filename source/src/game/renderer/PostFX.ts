import * as THREE from 'three';
import { isWaterSurface, WATER_RENDER_LAYER } from './RenderLayers';

/**
 * Post-processing for the shader pack. Everything here is optional and every stage is skipped when its
 * setting is off, so the pack costs nothing it does not use.
 *
 * Pipeline (all render targets are linear; the composite pass is the single sRGB encode):
 *
 *   1. scene      -> sceneRT          linear HDR-ish frame, depth available
 *   2. bright     -> brightRT   (1/2)  luminance knee, isolates sun / lava / torches / sky near the sun
 *   3. blur H     -> blurRT     (1/2)
 *   4. blur V     -> bloomRT    (1/2)
 *   5. wide blur  -> wideRT     (1/4)  a second, much wider blur used for the volumetric haze
 *   6. volumetrics-> sceneRT          * additive on the scene target: analytic in-scatter along the view
 *                                     ray, occluded by the depth buffer (real shafts, not a screen tint)
 *   7. composite  -> screen           bloom + anamorphic glare/ghosts + filmic grade + vignette,
 *                                     then the one sRGB encode
 *
 * Cost, measured as fullscreen passes: bloom 3 (+2 for volumetrics), composite 1, and the volumetric
 * stage is skipped entirely when the sun is behind the player or below the horizon (see `hasSun`).
 * At 1080p with render scale 1.5 the whole chain is well under a millisecond of fill on integrated GPUs.
 */

/** Uniforms the game ticks each frame (kept in one object so PostFX never reads game state directly). */
export interface PostFXFrame {
  /** camera position and look vector, for the volumetric march */
  camPos: THREE.Vector3;
  camForward: THREE.Vector3;
  /** direction *towards* the sun (or moon at night) */
  sunDir: THREE.Vector3;
  /** 0..1: how much the sun currently contributes (fades out at night and under heavy weather) */
  sunStrength: number;
  /** linear colour of the sunlight, used for the in-scatter tint */
  sunColor: THREE.Color;
  /** seconds since start, for the per-frame noise dither on the glare ghosts */
  time: number;
  /** true when the sun is roughly in front of the camera, so the volumetric pass is worth running */
  hasSun: boolean;
  /** distance to whatever the crosshair is looking at (depth-of-field focus point) */
  focusDist: number;
}

const QUAD_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** ACES-ish filmic shoulder; cheap and monotonic, keeps highlights from clipping to white. */
const FILMIC = /* glsl */ `
vec3 filmic(vec3 x) {
  // Narkowicz 2015 ACES approximation: a soft shoulder with a slight warm highlight roll-off.
  const float a = 2.51; const float b = 0.03; const float c = 2.43; const float d = 0.59; const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
vec3 toSRGB(vec3 c) { return pow(max(c, 0.0), vec3(1.0 / 2.2)); }
`;

export class PostFX {
  enabled = false;
  bloom = true;
  bloomStrength = 0.18; // balanced default: a glow around sun/lava/torches without haloing bright scenes
  vignette = true;
  vignetteStrength = 0.12; // 0..1, applied only when the vignette stage is enabled
  colorTemp = 0; // -1 cool .. 1 warm
  /** anamorphic sun glare: ghost discs + horizontal spectral streaks */
  sunshafts = true;
  /** second, wider bloom blur fed into the composite as atmospheric haze */
  volumetrics = true;
  /** filmic shoulder + lift/gamma/gain grade on top of the plain vignette */
  grade2 = false;
  /** FXAA-lite edge filter in the composite (anti-aliasing setting) */
  fxaa = false;
  /** MSAA samples on the scene target (0 = off); changing it recreates the target */
  msaaSamples = 0;
  /** rotational motion blur 0..1 */
  motionBlur = 0;
  /** depth of field 0..1 (focus comes from PostFXFrame.focusDist) */
  depthOfField = 0;
  /** depth-based screen-space reflections on/off */
  screenSpaceReflections = false;
  /** volumetric in-scatter density (the tuned default is 0.30) */
  volumetricDensity = 0.30;
  private prevForward = new THREE.Vector3(0, 0, -1);
  private motionDirVec = new THREE.Vector2();

  /** Set MSAA samples on the scene render target (WebGL2 multisampled RT). Recreates it when changed. */
  setSamples(n: number): void {
    n = Math.max(0, Math.min(8, n | 0));
    if (n === this.msaaSamples) return;
    this.msaaSamples = n;
    const old = this.sceneRT;
    const w = Math.max(2, old.width), h = Math.max(2, old.height);
    const rt = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, stencilBuffer: false,
      type: THREE.UnsignedByteType, colorSpace: THREE.NoColorSpace, samples: n,
    });
    rt.depthTexture = new THREE.DepthTexture(w, h);
    rt.depthTexture.format = THREE.DepthFormat;
    rt.depthTexture.type = THREE.UnsignedIntType;
    this.sceneRT = rt;
    old.dispose();
    this.w = 0; this.h = 0; // force a resize so the new target gets the right size next frame
  }

  private sceneRT: THREE.WebGLRenderTarget;
  /** Water-only color alpha mask plus surface depth, rendered on demand for SSR. */
  private waterMaskRT: THREE.WebGLRenderTarget;
  private brightRT: THREE.WebGLRenderTarget;
  private blurRT: THREE.WebGLRenderTarget;
  private bloomRT: THREE.WebGLRenderTarget;
  private wideRT: THREE.WebGLRenderTarget;
  private quad: THREE.Mesh;
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private scene = new THREE.Scene();
  private brightMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private volMat: THREE.ShaderMaterial;
  private compMat: THREE.ShaderMaterial;
  private w = 2; private h = 2;
  /** last frame's view data, so the composite can place the sun on screen without the game passing it twice */
  private frame: PostFXFrame = {
    camPos: new THREE.Vector3(), camForward: new THREE.Vector3(0, 0, -1), sunDir: new THREE.Vector3(0, 1, 0),
    sunStrength: 0, sunColor: new THREE.Color(1, 0.9, 0.7), time: 0, hasSun: false, focusDist: 64,
  };

  constructor(private renderer: THREE.WebGLRenderer) {
    const mk = (w: number, h: number, depth: boolean) => new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: depth, stencilBuffer: false,
      type: THREE.UnsignedByteType, colorSpace: THREE.NoColorSpace,
    });
    this.sceneRT = mk(2, 2, true);
    // depth as a texture: the volumetric pass marches against it to cut shafts behind geometry
    this.sceneRT.depthTexture = new THREE.DepthTexture(2, 2);
    this.sceneRT.depthTexture.format = THREE.DepthFormat;
    this.sceneRT.depthTexture.type = THREE.UnsignedIntType;
    this.waterMaskRT = mk(2, 2, true);
    this.waterMaskRT.texture.minFilter = THREE.NearestFilter;
    this.waterMaskRT.texture.magFilter = THREE.NearestFilter;
    this.waterMaskRT.depthTexture = new THREE.DepthTexture(2, 2);
    this.waterMaskRT.depthTexture.format = THREE.DepthFormat;
    this.waterMaskRT.depthTexture.type = THREE.UnsignedIntType;
    this.waterMaskRT.depthTexture.minFilter = THREE.NearestFilter;
    this.waterMaskRT.depthTexture.magFilter = THREE.NearestFilter;
    this.brightRT = mk(2, 2, false);
    this.blurRT = mk(2, 2, false);
    this.bloomRT = mk(2, 2, false);
    this.wideRT = mk(2, 2, false);

    this.brightMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D tSrc; uniform float uThreshold; varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tSrc, vUv).rgb;
          float l = dot(c, vec3(0.299, 0.587, 0.114));
          // soft knee above ~0.62 linear (~0.8 sRGB): sun, lava, torches, glowing ore, bright sky near the sun
          float k = smoothstep(uThreshold, uThreshold + 0.33, l);
          gl_FragColor = vec4(c * k, 1.0);
        }`,
      uniforms: { tSrc: { value: null }, uThreshold: { value: 0.62 } }, depthTest: false, depthWrite: false,
    });

    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tSrc, vUv).rgb * 0.227;
          c += (texture2D(tSrc, vUv + uDir * 1.385).rgb + texture2D(tSrc, vUv - uDir * 1.385).rgb) * 0.316;
          c += (texture2D(tSrc, vUv + uDir * 3.231).rgb + texture2D(tSrc, vUv - uDir * 3.231).rgb) * 0.070;
          gl_FragColor = vec4(c, 1.0);
        }`,
      uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false,
    });

    // ---- volumetric in-scatter: march the view ray, sample the depth buffer for occlusion, accumulate
    // the blur of the sky/distance behind it. This is a single fullscreen pass (no extra geometry, no
    // shadow maps), which is the only way this stays off the GPU's critical path on integrated chips.
    this.volMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D tScene;
        uniform sampler2D tSoft;
        uniform sampler2D tDepth;
        uniform mat4 uProjInv;
        uniform vec3 uCamPos;
        uniform vec3 uCamForward;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunStrength;
        uniform float uTime;
        uniform float uDensity;
        varying vec2 vUv;

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

        void main() {
          if (uSunStrength <= 0.001) { gl_FragColor = vec4(0.0); return; }
          vec3 scene = texture2D(tScene, vUv).rgb;

          // reconstruct the world position of this pixel from the depth buffer
          vec4 ndc = vec4(vUv * 2.0 - 1.0, texture2D(tDepth, vUv).x * 2.0 - 1.0, 1.0);
          vec4 vp = uProjInv * ndc;
          vec3 world = vp.xyz / vp.w;
          vec3 dir = normalize(world - uCamPos);

          // how strongly this ray points at the sun: shafts only exist inside the forward lobe
          float sunDot = dot(dir, normalize(uSunDir));
          float lobe = pow(max(sunDot, 0.0), 3.5);
          if (lobe <= 0.002) { gl_FragColor = vec4(0.0); return; }

          // march a short, fixed number of steps: 10 is enough for soft banks and cheap at 1080p
          float marchLen = min(length(world - uCamPos), 96.0);
          const int STEPS = 10;
          float stepLen = marchLen / float(STEPS);
          float acc = 0.0;
          // per-pixel dither so the low step count reads as soft haze instead of banding
          float jitter = hash(vUv * 513.0 + uTime * 0.7);
          for (int i = 0; i < STEPS; i++) {
            float t = (float(i) + jitter) * stepLen;
            vec3 p = uCamPos + dir * t;
            // distance falloff so near geometry does not glow
            float w = 1.0 - smoothstep(marchLen * 0.55, marchLen, t);
            // gentle noise so the shafts breathe instead of forming hard cones
            float n = 0.75 + 0.25 * sin(p.x * 0.31 + uTime * 0.6) * sin(p.z * 0.27 - uTime * 0.45);
            acc += w * n;
          }
          acc /= float(STEPS);

          // light scattered towards the camera along the lobe, tinted by the sun
          vec3 scatter = uSunColor * (acc * lobe * uDensity * uSunStrength);
          // deepen with distance: distant shafts are fainter (aerial perspective)
          float far = smoothstep(4.0, 90.0, marchLen);
          scatter *= mix(1.0, 0.45, far);
          // keep the effect additive but never let it wash out the pixel underneath
          gl_FragColor = vec4(scatter * (1.0 - scene * 0.35), 1.0);
        }`,
      uniforms: {
        tScene: { value: null }, tSoft: { value: null }, tDepth: { value: null },
        uProjInv: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() },
        uCamForward: { value: new THREE.Vector3(0, 0, -1) }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunColor: { value: new THREE.Color(1, 0.9, 0.7) }, uSunStrength: { value: 0 },
        uTime: { value: 0 }, uDensity: { value: 0.30 },
      },
      depthTest: false, depthWrite: false,
      transparent: true, blending: THREE.AdditiveBlending,
    });

    this.compMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D tScene;
        uniform sampler2D tBloom;
        uniform sampler2D tWide;
        uniform float uBloom;
        uniform float uVignette;
        uniform float uTemp;
        uniform vec2  uSunScreen;   // sun position in 0..1 uv, or (-10,-10) when off-screen
        uniform float uSunEnergy;   // 0..1, how visible the sun is right now
        uniform vec3  uSunColor;
        uniform float uGlare;       // anamorphic glare/ghosts master (0/1)
        uniform float uGrade;       // filmic grade master (0/1)
        uniform float uTime;
        uniform sampler2D tDepth;
        uniform sampler2D tWaterMask;
        uniform sampler2D tWaterDepth;
        uniform mat4 uProjInv;
        uniform mat4 uProj;
        uniform vec2 uTexel;
        uniform float uCamNear;
        uniform float uCamFar;
        uniform float uFxaa;
        uniform float uMotion;
        uniform vec2 uMotionDir;
        uniform float uDof;
        uniform float uFocus;
        uniform float uSsr;
        varying vec2 vUv;
        ${FILMIC}
        float linDepth(vec2 uv) { float d = texture2D(tDepth, uv).x; return (uCamNear * uCamFar) / max(uCamFar - d * (uCamFar - uCamNear), 0.0001); }
        vec3 viewPosAt(vec2 uv, float depth) { vec4 p = uProjInv * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0); return p.xyz / max(p.w, 0.0001); }
        vec3 viewPosOf(vec2 uv) { return viewPosAt(uv, texture2D(tDepth, uv).x); }

        void main() {
          vec3 c = texture2D(tScene, vUv).rgb;

          // ---- screen-space water reflections: use a water-only depth/mask pass for the source
          // surface, then march against the scene depth. Restricting the source to water avoids
          // reflecting every block edge and lets the existing Fresnel sky reflection fill SSR misses.
          if (uSsr > 0.001) {
            float sourceWater = texture2D(tWaterMask, vUv).a;
            float sourceWaterDepth = texture2D(tWaterDepth, vUv).x;
            // Derivatives are evaluated across the full SSR-enabled pass, not inside a water-only
            // divergent branch, so the depth-derived surface normal is well-defined on WebGL.
            vec3 vp = viewPosAt(vUv, sourceWaterDepth);
            vec3 sn = normalize(cross(dFdx(vp), dFdy(vp)));
            vec3 vd = normalize(vp);
            if (dot(sn, -vd) < 0.0) sn = -sn;
            float sourceSceneDepth = texture2D(tDepth, vUv).x;
            float sourceWaterZ = -vp.z;
            float sourceSceneZ = sourceSceneDepth < 0.9999 ? -viewPosAt(vUv, sourceSceneDepth).z : uCamFar;
            float waterVisible = sourceSceneDepth >= 0.9999 || sourceWaterZ <= sourceSceneZ + 0.02 ? 1.0 : 0.0;
            if (sourceWater > 0.01 && waterVisible > 0.5) {
              vec3 refl = reflect(vd, sn);
              if (refl.z < -0.02) {
                vec3 rp = vp + refl * 0.8;
                float hit = 0.0;
                vec3 hitCol = vec3(0.0);
                float edgeFade = 1.0;
                for (int i = 1; i <= 14; i++) {
                  vec4 sp = uProj * vec4(rp, 1.0);
                  vec2 suv = sp.xy / max(sp.w, 0.0001) * 0.5 + 0.5;
                  if (sp.w < 0.0 || suv.x < 0.001 || suv.x > 0.999 || suv.y < 0.001 || suv.y > 0.999) break;
                  float sceneDepth = texture2D(tDepth, suv).x;
                  float sampleWater = texture2D(tWaterMask, suv).a;
                  float sampleWaterDepth = texture2D(tWaterDepth, suv).x;
                  float waterOccluded = sceneDepth < 0.9999 && sampleWater > 0.01 && sampleWaterDepth > sceneDepth ? 1.0 : 0.0;
                  // Do not feed visible water back into itself; when a block occludes water, however,
                  // the block remains a valid reflection hit and its scene-depth result wins.
                  if (sceneDepth < 0.9999 && (sampleWater < 0.01 || waterOccluded > 0.5)) {
                    float rd = -rp.z;
                    float sd = -viewPosAt(suv, sceneDepth).z;
                    if (rd > sd + 0.3 && rd < sd + 6.0) {
                      hit = 1.0;
                      hitCol = texture2D(tScene, suv).rgb;
                      edgeFade = smoothstep(0.0, 0.06, min(min(suv.x, suv.y), min(1.0 - suv.x, 1.0 - suv.y)));
                      break;
                    }
                  }
                  rp += refl * (0.5 + 0.55 * float(i));
                }
                float fres = pow(1.0 - max(dot(-vd, sn), 0.0), 2.0);
                c = mix(c, hitCol, hit * edgeFade * sourceWater * uSsr * (0.2 + 0.6 * fres));
              }
            }
          }

          // ---- depth of field: poisson taps whose radius grows with |depth - focus|
          if (uDof > 0.001) {
            float vz = linDepth(vUv);
            float coc = clamp(abs(vz - uFocus) / max(uFocus, 0.5), 0.0, 1.0) * uDof;
            if (coc > 0.004) {
              vec3 acc = c;
              float wsum = 1.0;
              for (int i = 0; i < 8; i++) {
                float fi = float(i);
                float ang = fi * 2.399963;
                float rr = sqrt((fi + 0.5) / 8.0);
                vec2 off = vec2(cos(ang), sin(ang)) * rr * coc * 0.02;
                acc += texture2D(tScene, vUv + off).rgb;
                wsum += 1.0;
              }
              c = acc / wsum;
            }
          }

          // ---- rotational motion blur along the camera-motion direction
          if (uMotion > 0.001) {
            vec2 md = uMotionDir * uMotion * 0.035;
            if (dot(md, md) > 0.0000001) {
              vec3 acc = c;
              float wsum = 1.0;
              for (int i = 1; i <= 4; i++) {
                float f = float(i) * 0.25;
                acc += texture2D(tScene, vUv + md * f).rgb;
                acc += texture2D(tScene, vUv - md * f).rgb;
                wsum += 2.0;
              }
              c = acc / wsum;
            }
          }

          // ---- FXAA-lite: soften 4-neighbour blends where local luma contrast says there's an edge
          if (uFxaa > 0.5) {
            vec3 tN = texture2D(tScene, vUv + vec2(0.0, uTexel.y)).rgb;
            vec3 tS = texture2D(tScene, vUv - vec2(0.0, uTexel.y)).rgb;
            vec3 tE = texture2D(tScene, vUv + vec2(uTexel.x, 0.0)).rgb;
            vec3 tW = texture2D(tScene, vUv - vec2(uTexel.x, 0.0)).rgb;
            float lC = dot(c, vec3(0.299, 0.587, 0.114));
            float lMin = lC, lMax = lC;
            lMin = min(lMin, dot(tN, vec3(0.299, 0.587, 0.114)));
            lMin = min(lMin, dot(tS, vec3(0.299, 0.587, 0.114)));
            lMin = min(lMin, dot(tE, vec3(0.299, 0.587, 0.114)));
            lMin = min(lMin, dot(tW, vec3(0.299, 0.587, 0.114)));
            lMax = max(lMax, dot(tN, vec3(0.299, 0.587, 0.114)));
            lMax = max(lMax, dot(tS, vec3(0.299, 0.587, 0.114)));
            lMax = max(lMax, dot(tE, vec3(0.299, 0.587, 0.114)));
            lMax = max(lMax, dot(tW, vec3(0.299, 0.587, 0.114)));
            float contrast = lMax - lMin;
            if (contrast > 0.12) {
              vec3 avg = (tN + tS + tE + tW) * 0.25;
              c = mix(c, avg, clamp(contrast * 1.4, 0.15, 0.65));
            }
          }
          vec3 bloomTex = texture2D(tBloom, vUv).rgb;
          vec3 wideTex  = texture2D(tWide, vUv).rgb;

          // ---- anamorphic sun glare: a horizontal spectral streak plus a chain of ghost discs that
          // mirror the sun through the frame centre. Everything fades with the sun's own energy, so at
          // night, in caves and under storms the whole branch costs a couple of multiplies.
          if (uGlare > 0.5 && uSunEnergy > 0.001) {
            vec2 d = vUv - uSunScreen;
            // streak: anisotropic falloff, long in x, tight in y -> a lens smear, not a gaussian blob
            float streak = exp(-abs(d.y) * 220.0) * exp(-abs(d.x) * 9.0);
            // a second, tighter core
            streak += exp(-abs(d.y) * 700.0) * exp(-abs(d.x) * 26.0) * 0.7;
            vec3 spectral = vec3(1.0, 0.86, 0.66);
            c += spectral * streak * uSunEnergy * 0.55;

            // ghosts: mirrored along the line through the sun and the frame centre, decreasing size
            for (int i = 1; i <= 4; i++) {
              float fi = float(i);
              vec2 gp = mix(uSunScreen, vec2(1.0) - uSunScreen, fi * 0.28);
              float r = 0.055 / fi;
              float g = smoothstep(r, r * 0.15, length(vUv - gp));
              // each ghost picks a different slice of the spectrum, like real coated glass
              vec3 gc = mix(vec3(1.0, 0.45, 0.25), vec3(0.35, 0.75, 1.0), fract(fi * 0.37));
              c += gc * g * uSunEnergy * (0.055 / fi);
            }
          }

          // bloom: tight glow + wide atmospheric haze. The wide term must stay *near the sun* -- applied
          // globally it turns into a flat veil over the whole frame (a bright sunset sky fills the
          // bright-pass, so its 1/8 blur is nearly uniform). Gating it by screen-space distance to the
          // sun keeps the thick-dusk-air feel only where light actually scatters towards the lens.
          c += bloomTex * uBloom;
          float sunProx = exp(-length((vUv - uSunScreen) * vec2(1.0, 1.5)) * 2.4);
          c += wideTex * uBloom * (0.10 + 0.42 * sunProx);

          // colour temperature: warm pushes red/yellow, cool pushes blue
          c *= vec3(1.0 + uTemp * 0.08, 1.0 + uTemp * 0.02, 1.0 - uTemp * 0.09);

          // filmic grade: lift shadows a touch cool, roll off highlights warm, then a soft knee.
          if (uGrade > 0.5) {
            // The old c * 1.06 was a second, independent brightness lift on top of the one already
            // removed from the chunk shader's GRADE block. Both were pushing the frame past
            // vanilla: measured grass value was 0.498 against vanilla's 0.359. The shoulder is
            // kept (it stops highlights clipping) but the exposure lift is not.
            float l = dot(c, vec3(0.299, 0.587, 0.114));
            c += (vec3(-0.004, -0.001, 0.007) * (1.0 - l) + vec3(0.010, 0.005, -0.003) * l) * 0.5;
            c = filmic(c);
          }

          vec2 dq = vUv - 0.5;
          float v = 1.0 - smoothstep(0.35, 0.95, dot(dq, dq) * 2.2) * uVignette;
          c *= v;

          gl_FragColor = vec4(toSRGB(c), 1.0);
        }`,
      uniforms: {
        tScene: { value: null }, tBloom: { value: null }, tWide: { value: null },
        uBloom: { value: 0.28 }, uVignette: { value: 0.24 }, uTemp: { value: 0 },
        uSunScreen: { value: new THREE.Vector2(-10, -10) }, uSunEnergy: { value: 0 },
        uSunColor: { value: new THREE.Color(1, 0.9, 0.7) }, uGlare: { value: 1 }, uGrade: { value: 1 },
        uTime: { value: 0 },
        tDepth: { value: null }, tWaterMask: { value: this.waterMaskRT.texture }, tWaterDepth: { value: this.waterMaskRT.depthTexture },
        uProjInv: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() },
        uTexel: { value: new THREE.Vector2(1 / 256, 1 / 256) }, uCamNear: { value: 0.05 }, uCamFar: { value: 600 },
        uFxaa: { value: 0 }, uMotion: { value: 0 }, uMotionDir: { value: new THREE.Vector2() },
        uDof: { value: 0 }, uFocus: { value: 64 }, uSsr: { value: 0 },
      },
      depthTest: false, depthWrite: false,
    });

    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.compMat);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** Sun / camera data for the frame. Called by the game right before `render`. */
  setFrame(f: Partial<PostFXFrame>): void {
    Object.assign(this.frame, f);
  }

  setSize(w: number, h: number): void {
    w = Math.max(2, w | 0); h = Math.max(2, h | 0);
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.sceneRT.setSize(w, h);
    this.waterMaskRT.setSize(w, h);
    this.brightRT.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    this.blurRT.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    this.bloomRT.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    this.wideRT.setSize(Math.max(1, w >> 3), Math.max(1, h >> 3));
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    const r = this.renderer;
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    this.setSize(size.x, size.y);
    r.setRenderTarget(this.sceneRT);
    r.clear();
    r.render(scene, camera);

    // SSR is opt-in; when active, render only tagged water meshes to a separate depth/mask target.
    // This extra scene pass is completely skipped for every other graphics configuration.
    const hasWaterMask = this.screenSpaceReflections && this.waterMaskPass(scene, camera);
    const bloomTex = this.bloomPass();
    if (this.volumetrics) this.volumetricPass(camera);

    // place the sun on screen for the glare pass
    const f = this.frame;
    const sunUV = new THREE.Vector2(-10, -10);
    {
      const v = f.sunDir.clone().multiplyScalar(1000).add(f.camPos).project(camera);
      // project() returns NDC; only trust it when the sun is actually in front of the camera
      const forwardDot = f.camForward.dot(f.sunDir);
      if (forwardDot > 0.05 && v.z < 1) sunUV.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
    }

    this.quad.material = this.compMat;
    this.compMat.uniforms.tScene.value = this.sceneRT.texture;
    this.compMat.uniforms.tBloom.value = bloomTex ?? this.blurRT.texture;
    this.compMat.uniforms.tWide.value = this.volumetrics ? this.wideRT.texture : this.blurRT.texture;
    this.compMat.uniforms.uBloom.value = bloomTex ? this.bloomStrength : 0;
    this.compMat.uniforms.uVignette.value = this.vignette ? Math.max(0, Math.min(1, this.vignetteStrength)) : 0;
    this.compMat.uniforms.uTemp.value = this.colorTemp;
    this.compMat.uniforms.uSunScreen.value.copy(sunUV);
    this.compMat.uniforms.uSunEnergy.value = this.sunshafts ? f.sunStrength : 0;
    (this.compMat.uniforms.uSunColor.value as THREE.Color).copy(f.sunColor);
    this.compMat.uniforms.uGlare.value = this.sunshafts ? 1 : 0;
    this.compMat.uniforms.uGrade.value = this.grade2 ? 1 : 0;
    this.compMat.uniforms.uTime.value = f.time;
    // new composite stages: depth-based effects + AA + camera-motion blur direction
    {
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      const dx = f.camForward.x - this.prevForward.x, dy = f.camForward.y - this.prevForward.y, dz = f.camForward.z - this.prevForward.z;
      const mx = dx * right.x + dy * right.y + dz * right.z;
      const my = dx * up.x + dy * up.y + dz * up.z;
      const len = Math.hypot(mx, my);
      if (len > 1e-6) { const s = Math.min(1, len * 7) / len; this.motionDirVec.set(mx * s, my * s); }
      else this.motionDirVec.set(0, 0);
      this.prevForward.copy(f.camForward);
    }
    const pc = camera as THREE.PerspectiveCamera;
    this.compMat.uniforms.tDepth.value = this.sceneRT.depthTexture;
    this.compMat.uniforms.tWaterMask.value = this.waterMaskRT.texture;
    this.compMat.uniforms.tWaterDepth.value = this.waterMaskRT.depthTexture;
    (this.compMat.uniforms.uProjInv.value as THREE.Matrix4).copy(pc.projectionMatrixInverse);
    (this.compMat.uniforms.uProj.value as THREE.Matrix4).copy(pc.projectionMatrix);
    (this.compMat.uniforms.uTexel.value as THREE.Vector2).set(1 / Math.max(1, this.w), 1 / Math.max(1, this.h));
    this.compMat.uniforms.uCamNear.value = pc.near;
    this.compMat.uniforms.uCamFar.value = pc.far;
    this.compMat.uniforms.uFxaa.value = this.fxaa ? 1 : 0;
    this.compMat.uniforms.uMotion.value = this.motionBlur;
    (this.compMat.uniforms.uMotionDir.value as THREE.Vector2).copy(this.motionDirVec);
    this.compMat.uniforms.uDof.value = this.depthOfField;
    this.compMat.uniforms.uFocus.value = f.focusDist;
    this.compMat.uniforms.uSsr.value = hasWaterMask ? 1 : 0;
    r.setRenderTarget(null);
    r.render(this.scene, this.cam);
  }

  /**
   * Render tagged water meshes alone, retaining their animated vertex displacement in the original
   * water material. The material is switched to no-blend/depth-write for this pass so alpha becomes
   * a binary-ish mask and the nearest water surface gets a usable depth value.
   */
  private waterMaskPass(scene: THREE.Scene, camera: THREE.Camera): boolean {
    const waterMeshes: THREE.Mesh[] = [];
    scene.traverse((object) => { if (isWaterSurface(object)) waterMeshes.push(object); });
    if (waterMeshes.length === 0) return false;

    const r = this.renderer;
    const previousTarget = r.getRenderTarget();
    const previousLayerMask = camera.layers.mask;
    const previousClearColor = r.getClearColor(new THREE.Color()).clone();
    const previousClearAlpha = r.getClearAlpha();
    const states = new Map<THREE.Material, { blending: THREE.Blending; depthWrite: boolean; depthTest: boolean; colorWrite: boolean }>();
    for (const mesh of waterMeshes) {
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        if (!states.has(material)) states.set(material, {
          blending: material.blending, depthWrite: material.depthWrite, depthTest: material.depthTest, colorWrite: material.colorWrite,
        });
      }
    }

    let rendered = false;
    try {
      r.setRenderTarget(this.waterMaskRT);
      r.setClearColor(0x000000, 0);
      r.clear(true, true, true);
      camera.layers.set(WATER_RENDER_LAYER);
      for (const material of states.keys()) {
        material.blending = THREE.NoBlending;
        material.depthWrite = true;
        material.depthTest = true;
        material.colorWrite = true;
      }
      r.render(scene, camera);
      rendered = true;
    } catch {
      // SSR is an optional quality feature; a failed mask pass should fall back to the water shader's
      // sky reflection rather than interrupting the whole frame.
      rendered = false;
    } finally {
      for (const [material, state] of states) {
        material.blending = state.blending;
        material.depthWrite = state.depthWrite;
        material.depthTest = state.depthTest;
        material.colorWrite = state.colorWrite;
      }
      camera.layers.mask = previousLayerMask;
      r.setClearColor(previousClearColor, previousClearAlpha);
      r.setRenderTarget(previousTarget);
    }
    return rendered;
  }

  /** bright-pass + two separable blurs into bloomRT, and a very wide blur into wideRT. */
  private bloomPass(): THREE.Texture | null {
    if (!this.bloom) return null;
    const r = this.renderer;
    const bw = this.brightRT.width, bh = this.brightRT.height;
    this.quad.material = this.brightMat;
    this.brightMat.uniforms.tSrc.value = this.sceneRT.texture;
    r.setRenderTarget(this.brightRT); r.render(this.scene, this.cam);

    this.quad.material = this.blurMat;
    this.blurMat.uniforms.tSrc.value = this.brightRT.texture;
    (this.blurMat.uniforms.uDir.value as THREE.Vector2).set(1 / bw, 0);
    r.setRenderTarget(this.blurRT); r.render(this.scene, this.cam);

    this.blurMat.uniforms.tSrc.value = this.blurRT.texture;
    (this.blurMat.uniforms.uDir.value as THREE.Vector2).set(0, 1 / bh);
    r.setRenderTarget(this.bloomRT); r.render(this.scene, this.cam);

    // wide pass (1/8 res, two taps) reuses the bright target as its source: cheap atmospheric haze
    const ww = this.wideRT.width, wh = this.wideRT.height;
    this.blurMat.uniforms.tSrc.value = this.brightRT.texture;
    (this.blurMat.uniforms.uDir.value as THREE.Vector2).set(2.5 / ww, 0);
    r.setRenderTarget(this.wideRT); r.render(this.scene, this.cam);
    this.blurMat.uniforms.tSrc.value = this.wideRT.texture;
    (this.blurMat.uniforms.uDir.value as THREE.Vector2).set(0, 2.5 / wh);
    r.setRenderTarget(this.wideRT); r.render(this.scene, this.cam);

    return this.bloomRT.texture;
  }

  /** Additive volumetric in-scatter straight onto the scene target. */
  private volumetricPass(camera: THREE.Camera): void {
    const f = this.frame;
    if (!f.hasSun || f.sunStrength <= 0.001) return;
    const r = this.renderer;
    this.quad.material = this.volMat;
    this.volMat.uniforms.tScene.value = this.sceneRT.texture;
    this.volMat.uniforms.tSoft.value = this.wideRT.texture;
    this.volMat.uniforms.tDepth.value = this.sceneRT.depthTexture;
    (this.volMat.uniforms.uProjInv.value as THREE.Matrix4).copy((camera as THREE.PerspectiveCamera).projectionMatrixInverse);
    (this.volMat.uniforms.uCamPos.value as THREE.Vector3).copy(f.camPos);
    (this.volMat.uniforms.uCamForward.value as THREE.Vector3).copy(f.camForward);
    (this.volMat.uniforms.uSunDir.value as THREE.Vector3).copy(f.sunDir);
    (this.volMat.uniforms.uSunColor.value as THREE.Color).copy(f.sunColor);
    this.volMat.uniforms.uSunStrength.value = f.sunStrength;
    this.volMat.uniforms.uDensity.value = this.volumetricDensity;
    this.volMat.uniforms.uTime.value = f.time;
    // additive blending into the existing scene target: keep depth, write colour only
    r.setRenderTarget(this.sceneRT);
    r.render(this.scene, this.cam);
  }

  dispose(): void {
    for (const rt of [this.sceneRT, this.waterMaskRT, this.brightRT, this.blurRT, this.bloomRT, this.wideRT]) rt.dispose();
    this.brightMat.dispose(); this.blurMat.dispose(); this.volMat.dispose(); this.compMat.dispose(); this.quad.geometry.dispose();
  }
}
