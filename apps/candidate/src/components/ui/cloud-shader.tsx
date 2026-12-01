import { useEffect, useRef } from 'react';

/**
 * Procedural, lit, volumetric-looking clouds — fast version.
 * - ONE WebGL context per stack; a stack composites up to 3 cloud layers back-to-front in a single pass.
 * - Noise comes from a small tileable texture (1 fetch per octave) instead of per-pixel hashing.
 * - The canvas only covers the vertical band the stack needs (no wasted pixels).
 * - Adaptive resolution: starts sharp (up to device pixel ratio 1.5) and only lowers the render scale if
 *   frames take too long, then climbs back. Runs at the display rate, pauses off-screen / hidden tab.
 * - One still frame for prefers-reduced-motion; renders nothing if WebGL is unavailable.
 */

export interface CloudLook {
  hi: string;
  mid: string;
  lo: string;
  haze: string;
  light: [number, number]; // light position in box uv (0..1, y up)
}

export interface CloudLayer {
  bottom: number;
  top: number;
  soft?: number; // band in box uv (y up)
  coverage?: number;
  scale?: number;
  stretch?: number;
  speed?: number;
  alpha?: number;
  seed?: number;
  puff?: number;
  perspective?: number; // 0 flat · 1 cloud sea toward the horizon
}

export interface CloudStackProps {
  look: CloudLook;
  horizon: number;
  /** box aspect (w/h) — uv.x is scaled by it */
  aspect: number;
  layers: CloudLayer[]; // back → front, max 3
  lightning?: boolean;
  /** upper bound of the render scale relative to CSS px (adaptive below it) */
  maxScale?: number;
}

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `
precision highp float;
uniform sampler2D uNoise;
uniform vec2 uRes; uniform float uTime, uAspect, uHorizon, uFlash;
uniform vec2 uRegion, uLight, uFlashPos;
uniform vec3 uHi, uMid, uLo, uHaze;
uniform vec4 uBand[3];   // bottom, top, soft, enabled
uniform vec4 uP1[3];     // coverage, scale, stretch, speed
uniform vec4 uP2[3];     // alpha, seed, puff, perspective

float n2(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return texture2D(uNoise, (i + f + 0.5) / 256.0).x;
}
const mat2 M = mat2(1.6, 1.2, -1.2, 1.6);
float fbm3(vec2 p){ float v = 0.5 * n2(p); p = M * p; v += 0.25 * n2(p); p = M * p; v += 0.125 * n2(p); return v / 0.875; }
float fbm5(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a * n2(p); p = M * p; a *= 0.5; } return v / 0.96875; }
float bil4(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ v += a * (1.0 - abs(n2(p) * 2.0 - 1.0)); p = M * p; a *= 0.5; } return v / 0.9375; }

vec4 layer(int k, vec2 uv, float ar, float t){
  vec4 B = uBand[0], P1 = uP1[0], P2 = uP2[0];
  if (k == 1){ B = uBand[1]; P1 = uP1[1]; P2 = uP2[1]; }
  if (k == 2){ B = uBand[2]; P1 = uP1[2]; P2 = uP2[2]; }
  if (B.w < 0.5) return vec4(0.0);
  float band = smoothstep(B.x, B.x + B.z, uv.y) * (1.0 - smoothstep(B.y - B.z, B.y, uv.y));
  if (band < 0.003) return vec4(0.0);
  float cov = P1.x, sc = P1.y, str = P1.z, spd = P1.w;
  float alpha = P2.x, seed = P2.y, puff = P2.z, persp = P2.w;

  vec2 pf = vec2(uv.x * ar / str, uv.y) * sc;
  float dz = max(uHorizon - uv.y, 0.012);
  float z = 1.0 / dz;
  vec2 pp = vec2((uv.x - 0.5) * ar * z * 0.28, z * 0.28) * sc;
  vec2 p = mix(pf, pp, persp) + vec2(seed, seed * 0.37);
  p.x += t * spd; p.y -= t * spd * 0.35 * persp;

  // one level of domain warp (cheap) + detail
  vec2 q = vec2(fbm3(p + vec2(0.0, t * 0.04)), fbm3(p + vec2(5.2, 1.3) - t * 0.03));
  vec2 w = p + 2.2 * q;
  float d = mix(fbm5(w), bil4(w * 0.9) * 0.8, puff);
  float hb = clamp((uv.y - B.x) / max(B.y - B.x, 1e-3), 0.0, 1.0);
  d -= puff * (hb * hb * 0.22 - 0.05);
  float c = smoothstep(cov, cov + 0.22, d) * band;
  if (c < 0.003) return vec4(0.0);

  // light: 2 short samples toward the light (Beer-Lambert) + powder
  vec2 toL = normalize(uLight - uv + 1e-4) * 0.05 * mix(1.0, 0.35, persp) * sc;
  float occ = max(fbm3(w + toL) - cov, 0.0) + max(fbm3(w + 2.2 * toL) - cov, 0.0);
  float beer = exp(-occ * 3.2);
  float powder = 1.0 - exp(-max(d - cov, 0.0) * 6.0);
  float lit = clamp(beer * mix(0.55, 1.0, powder) * 1.25, 0.0, 1.0);
  float thick = smoothstep(cov, cov + 0.5, d);

  vec3 col = mix(uLo, uMid, smoothstep(0.05, 0.6, lit));
  col = mix(col, uHi, smoothstep(0.55, 1.0, lit) * (1.0 - 0.35 * thick));
  float ld = length((uv - uLight) * vec2(ar, 1.0));
  col += uHi * 0.45 * exp(-ld * 2.2) * (1.0 - thick);
  float far = persp * (1.0 - smoothstep(0.0, 0.35, dz)); // (smoothstep with reversed edges is undefined in GLSL)
  col = mix(col, uHaze, far * 0.85);
  float fd = length((uv - uFlashPos) * vec2(ar, 1.0));
  col += vec3(0.85, 0.9, 1.0) * uFlash * (exp(-fd * 3.0) * (0.6 + thick) + 0.12);
  float a = c * alpha * (1.0 - far * 0.35);
  return vec4(col * a, a); // premultiplied
}

void main(){
  vec2 lc = gl_FragCoord.xy / uRes;
  vec2 uv = vec2(lc.x, mix(uRegion.x, uRegion.y, lc.y));
  float ar = uAspect;
  vec4 acc = vec4(0.0);
  for (int k = 0; k < 3; k++){
    vec4 s = layer(k, uv, ar, uTime);
    acc = s + acc * (1.0 - s.a); // later layers are in front
  }
  gl_FragColor = acc;
}`;

const fract = (v: number) => v - Math.floor(v);
const h1 = (n: number) => fract(Math.sin(n * 127.1) * 43758.5453);
/** Deterministic lightning clock shared by every stack (and the sky flash overlay). */
export function lightningAt(nowMs: number): { i: number; x: number; y: number } {
  const slot = Math.floor(nowMs / 11000);
  const start = 1500 + h1(slot) * 7000;
  const t = nowMs - slot * 11000 - start;
  if (h1(slot + 7.3) < 0.35 || t < 0 || t > 900) return { i: 0, x: 0.5, y: 0.5 };
  const pulse = (c: number, w: number) => Math.exp(-((t - c) * (t - c)) / (w * w));
  const i = 1.5 * pulse(40, 35) + 0.7 * pulse(180, 45) + 1.2 * pulse(330, 60);
  return { i, x: 0.15 + h1(slot + 3.1) * 0.7, y: 0.25 + h1(slot + 5.7) * 0.45 };
}

function hex(c: string): [number, number, number] {
  const n = parseInt(c.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function noiseTexture(gl: WebGLRenderingContext) {
  const N = 256,
    data = new Uint8Array(N * N * 4);
  let s = 1337;
  for (let i = 0; i < N * N; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const v = s >>> 24;
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
}

/**
 * The volumetric clouds are a heavy fragment shader. Phones, small tablets, low-memory / few-core devices and
 * data-saver users get the light sprite clouds instead: smooth scrolling matters more than the extra depth.
 */
function canAffordShader(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  if (window.innerWidth < 900) return false;
  if (nav.connection?.saveData) return false;
  if (nav.deviceMemory !== undefined && nav.deviceMemory <= 4) return false;
  if (nav.hardwareConcurrency !== undefined && nav.hardwareConcurrency <= 4) return false;
  return true;
}

export function CloudStack({
  look,
  horizon,
  aspect,
  layers,
  lightning = false,
  maxScale = 1.5,
}: CloudStackProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const L = layers.slice(0, 3);
  // vertical region actually covered by the bands (box uv, y up)
  const y0 = Math.max(0, Math.min(...L.map((l) => l.bottom)));
  const y1 = Math.min(1, Math.max(...L.map((l) => l.top)));
  const opts = useRef({ look, horizon, aspect, L, lightning, y0, y1 });
  opts.current = { look, horizon, aspect, L, lightning, y0, y1 };

  useEffect(() => {
    const canvas = ref.current!;
    canvas.style.display = ''; // shown again after a remount; hidden below when WebGL fails
    if (!canAffordShader()) {
      canvas.style.display = 'none';
      return;
    }
    const gl = canvas.getContext('webgl', {
      premultipliedAlpha: true,
      alpha: true,
      antialias: false,
      powerPreference: 'high-performance',
      // no usable graphics chip (software rendering): the light sprite clouds are used instead
      failIfMajorPerformanceCaveat: true,
    }) as WebGLRenderingContext | null;
    if (!gl) {
      canvas.style.display = 'none';
      return;
    }
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      canvas.style.display = 'none';
      return;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    noiseTexture(gl);
    const U = (n: string) => gl.getUniformLocation(prog, n);
    gl.uniform1i(U('uNoise'), 0);
    const u = {
      res: U('uRes'),
      time: U('uTime'),
      aspect: U('uAspect'),
      horizon: U('uHorizon'),
      flash: U('uFlash'),
      region: U('uRegion'),
      light: U('uLight'),
      flashPos: U('uFlashPos'),
      hi: U('uHi'),
      mid: U('uMid'),
      lo: U('uLo'),
      haze: U('uHaze'),
      band: U('uBand'),
      p1: U('uP1'),
      p2: U('uP2'),
    };

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cap = Math.min(maxScale, dpr, 0.75) * (window.innerWidth < 768 ? 0.8 : 1);
    let scale = Math.min(0.5, cap); // adaptive render scale (CSS px → canvas px)
    let raf = 0,
      visible = true,
      lastT = 0,
      slow = 0,
      fast = 0,
      drawnAt = 0,
      hopeless = 0;
    const t0 = -h1(Math.random()) * 60000;
    // A lost context (GPU reset, too heavy, software GL) leaves a white box: hide the canvas, the sprite clouds remain.
    const onLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(raf);
      canvas.style.display = 'none';
    };
    canvas.addEventListener('webglcontextlost', onLost);

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      const w = Math.max(2, Math.round(r.width * scale)),
        h = Math.max(2, Math.round(r.height * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };
    const draw = (now: number) => {
      const o = opts.current;
      gl.uniform2f(u.res, canvas.width, canvas.height);
      gl.uniform1f(u.time, (now - t0) / 1000);
      gl.uniform1f(u.aspect, o.aspect);
      gl.uniform1f(u.horizon, o.horizon);
      gl.uniform2f(u.region, o.y0, o.y1);
      gl.uniform2f(u.light, o.look.light[0], o.look.light[1]);
      gl.uniform3fv(u.hi, hex(o.look.hi));
      gl.uniform3fv(u.mid, hex(o.look.mid));
      gl.uniform3fv(u.lo, hex(o.look.lo));
      gl.uniform3fv(u.haze, hex(o.look.haze));
      const band: number[] = [],
        p1: number[] = [],
        p2: number[] = [];
      for (let k = 0; k < 3; k++) {
        const l = o.L[k];
        if (!l) {
          band.push(0, 0, 0, 0);
          p1.push(0, 1, 1, 0);
          p2.push(0, 0, 0, 0);
          continue;
        }
        band.push(l.bottom, l.top, l.soft ?? 0.12, 1);
        p1.push(l.coverage ?? 0.5, l.scale ?? 3, l.stretch ?? 1, l.speed ?? 0.02);
        p2.push(l.alpha ?? 1, l.seed ?? 0, l.puff ?? 0, l.perspective ?? 0);
      }
      gl.uniform4fv(u.band, band);
      gl.uniform4fv(u.p1, p1);
      gl.uniform4fv(u.p2, p2);
      const f = o.lightning ? lightningAt(now) : { i: 0, x: 0.5, y: 0.5 };
      gl.uniform1f(u.flash, f.i);
      gl.uniform2f(u.flashPos, f.x, f.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible) {
        lastT = 0;
        return;
      }
      if (lastT) {
        const dt = now - lastT;
        // adaptive quality: keep the frame budget, trade resolution for smoothness
        if (dt > 24) {
          if (++slow > 8) {
            // still slow at the lowest resolution, again and again: drop this effect altogether
            if (scale <= 0.35 && ++hopeless >= 6) {
              cancelAnimationFrame(raf);
              canvas.style.display = 'none';
              return;
            }
            scale = Math.max(0.35, scale * 0.85);
            slow = 0;
            fast = 0;
            resize();
          }
        } else if (dt < 18) {
          if (++fast > 90 && scale < cap) {
            scale = Math.min(cap, scale * 1.1);
            fast = 0;
            slow = 0;
            resize();
          }
        } else {
          slow = Math.max(0, slow - 1);
        }
      }
      lastT = now;
      if (now - drawnAt < 30) return;
      drawnAt = now;
      draw(now);
    };
    resize();
    draw(performance.now());
    if (!reduce) raf = requestAnimationFrame(loop);
    const ro = new ResizeObserver(() => {
      resize();
      draw(performance.now());
    });
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      visible = (e?.isIntersecting ?? true) && !document.hidden;
    });
    io.observe(canvas);
    const onVis = () => {
      visible = !document.hidden;
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('webglcontextlost', onLost);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, [maxScale]);

  // the canvas only spans the band region of the box
  return (
    <canvas
      ref={ref}
      aria-hidden
      className="pointer-events-none absolute left-0 w-full"
      style={{ bottom: `${y0 * 100}%`, height: `${(y1 - y0) * 100}%` }}
    />
  );
}
