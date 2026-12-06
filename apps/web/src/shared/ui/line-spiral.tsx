import { useEffect, useRef } from 'react';
import { cn } from '@/shared/lib/cn';
import { tokenRgb } from '@/shared/lib/color';

const VERTEX = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

// A tunnel seen end-on: depth is 1/radius, and every strand is a spiral arm
// (a whole number of arms per turn, so the angle has no seam). Several layers
// with different arm counts and twists cross each other; each arm is a thin core
// plus a soft glow, coloured along the depth from three palette stops.
// Uniform loops with constant bounds only: valid in WebGL 1.
const FRAGMENT = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uBg;
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uC;
uniform float uLines;
uniform float uTwist;
uniform float uThickness;
uniform float uGlow;
uniform float uGrain;

const float TAU = 6.28318530718;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 palette(float x) {
  x = fract(x) * 2.0;
  return x < 1.0 ? mix(uA, uB, smoothstep(0.0, 1.0, x))
                 : mix(uB, uC, smoothstep(0.0, 1.0, x - 1.0));
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  float m = min(uRes.x, uRes.y);
  // The vanishing point sits a little above the middle of the panel.
  vec2 p = (frag - uRes * vec2(0.5, 0.58)) / m;
  float r = length(p);
  float a = atan(p.y, p.x) / TAU;
  float depth = 0.32 / (r + 0.05);
  float t = uTime;

  vec3 col = uBg;
  vec3 glow = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    float arms = uLines + 2.0 * k;
    float phase = a * arms + depth * uTwist * (1.0 + 0.35 * k) - t * (0.18 + 0.06 * k);
    float d = abs(fract(phase) - 0.5);
    // Arc length to the arm's centre line: the lines thicken toward the viewer.
    float dist = d * TAU * r / arms;
    float width = 0.0016 * uThickness * (0.6 + 1.6 * r);
    float core = 1.0 - smoothstep(width * 0.5, width, dist);
    float halo = exp(-dist / (0.018 * (0.4 + r))) * uGlow * 0.4;
    vec3 tone = palette(depth * 0.09 - t * 0.03 + k * 0.31);
    glow += tone * (core + halo) * (0.75 - 0.15 * k);
  }

  // Fade into the vanishing point and slightly at the far corners.
  float fog = smoothstep(0.02, 0.34, r) * (1.0 - 0.35 * smoothstep(0.7, 1.4, r));
  col += glow * fog;

  float n = hash(frag) - 0.5;
  col += n * uGrain;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

/** A token as the 0–1 RGB a shader uniform takes. */
function resolveColor(host: HTMLElement, token: string): [number, number, number] {
  const [r, g, b] = tokenRgb(host, token);
  return [r / 255, g / 255, b / 255];
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export interface LineSpiralProps {
  /** Design tokens: background, then the three stops the strands run through. */
  colors?: readonly [string, string, string, string];
  /** Spiral arms in the first layer (whole number; the next layers add two each). */
  lines?: number;
  /** How tightly the arms wind with depth. */
  twist?: number;
  /** Strand thickness, 1 is the default. */
  thickness?: number;
  /** Strength of the soft glow around the strands, 0–2. */
  glow?: number;
  /** Grain amplitude, 0–1. */
  grain?: number;
  /** Animation speed, 1 is the default. */
  speed?: number;
  /** Animation stops while true. Reduced motion stops it regardless. */
  paused?: boolean;
  className?: string;
}

/**
 * Decorative animated background: a WebGL fragment shader of glowing spiral
 * lines running into the distance, coloured from design tokens. One frame is
 * drawn and then nothing when motion is off, when the tab is hidden, or when
 * WebGL is unavailable — the host's own background shows through in that case.
 */
export function LineSpiral({
  colors = ['--foreground', '--primary-subtle', '--primary', '--primary-hover'],
  lines = 5,
  twist = 1,
  thickness = 1,
  glow = 0.8,
  grain = 0.05,
  speed = 1,
  paused = false,
  className,
}: LineSpiralProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  const wakeRef = useRef<() => void>(() => {});

  useEffect(() => {
    pausedRef.current = paused;
    wakeRef.current();
  }, [paused]);

  const [bg, a, b, c] = colors;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!gl) return;

    const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (!vs || !fs || !program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    // One triangle covers the viewport.
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, 'uRes');
    const uTime = gl.getUniformLocation(program, 'uTime');
    gl.uniform3fv(gl.getUniformLocation(program, 'uBg'), resolveColor(canvas, bg));
    gl.uniform3fv(gl.getUniformLocation(program, 'uA'), resolveColor(canvas, a));
    gl.uniform3fv(gl.getUniformLocation(program, 'uB'), resolveColor(canvas, b));
    gl.uniform3fv(gl.getUniformLocation(program, 'uC'), resolveColor(canvas, c));
    gl.uniform1f(gl.getUniformLocation(program, 'uLines'), Math.max(1, Math.round(lines)));
    gl.uniform1f(gl.getUniformLocation(program, 'uTwist'), twist);
    gl.uniform1f(gl.getUniformLocation(program, 'uThickness'), thickness);
    gl.uniform1f(gl.getUniformLocation(program, 'uGlow'), glow);
    gl.uniform1f(gl.getUniformLocation(program, 'uGrain'), grain);

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    // Time is the accumulated running time, so pausing and resuming has no jump.
    let elapsed = 6;
    let last = 0;
    let raf = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.uniform2f(uRes, w, h);
    };

    const draw = () => {
      resize();
      gl.uniform1f(uTime, elapsed);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const running = () => !pausedRef.current && !motion.matches && !document.hidden;

    const frame = (now: number) => {
      raf = 0;
      if (!running()) return;
      elapsed += ((now - last) / 1000) * speed;
      last = now;
      draw();
      raf = requestAnimationFrame(frame);
    };

    const wake = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      draw();
      if (running()) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };
    wakeRef.current = wake;

    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    document.addEventListener('visibilitychange', wake);
    motion.addEventListener('change', wake);
    const onLost = (e: Event) => {
      e.preventDefault();
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', wake);
    wake();

    return () => {
      wakeRef.current = () => {};
      if (raf) cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener('visibilitychange', wake);
      motion.removeEventListener('change', wake);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', wake);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, [bg, a, b, c, lines, twist, thickness, glow, grain, speed]);

  return <canvas ref={canvasRef} aria-hidden="true" className={cn('block size-full', className)} />;
}
