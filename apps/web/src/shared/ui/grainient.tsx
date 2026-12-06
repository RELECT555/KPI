import { useEffect, useRef } from 'react';
import { cn } from '@/shared/lib/cn';
import { tokenRgb } from '@/shared/lib/color';

const VERTEX = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

// Domain-warped bands in three stops, then film grain on top. The warp is a
// handful of sine layers: cheap enough for any integrated GPU at full screen.
const FRAGMENT = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uDark;
uniform vec3 uMid;
uniform vec3 uLight;
uniform float uGrain;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 p = (frag - 0.5 * uRes) / min(uRes.x, uRes.y);
  float t = uTime * 0.12;

  p *= 1.35;
  for (int i = 1; i < 5; i++) {
    float k = float(i);
    p += (0.55 / k) * vec2(sin(k * 1.9 * p.y + t * (0.8 + 0.2 * k) + 1.3),
                           cos(k * 1.6 * p.x - t * (0.7 + 0.15 * k)));
  }

  float band = 0.5 + 0.5 * sin(p.x * 1.1 + p.y * 1.4 + t * 0.6);
  band = pow(band, 2.3);

  vec3 col = mix(uDark, uMid, smoothstep(0.08, 0.7, band));
  col = mix(col, uLight, smoothstep(0.62, 1.0, band));

  vec2 uv = frag / uRes;
  float vignette = smoothstep(1.15, 0.25, length(uv - vec2(0.5, 0.55)));
  col = mix(uDark, col, 0.25 + 0.75 * vignette);

  float n = hash(frag) - 0.5;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col += n * uGrain * (0.55 + 0.9 * (1.0 - abs(lum - 0.5) * 2.0));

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

export interface GrainientProps {
  /** Design tokens for the dark, middle and light stops of the bands. */
  colors?: readonly [string, string, string];
  /** Grain amplitude, 0–1. */
  grain?: number;
  /** Animation stops while true. Reduced motion stops it regardless. */
  paused?: boolean;
  className?: string;
}

/**
 * Decorative animated background: a WebGL fragment shader (domain-warped bands
 * with grain) coloured from design tokens. One frame is drawn and then nothing
 * when motion is off, when the tab is hidden, or when WebGL is unavailable —
 * the host's own background shows through in that case.
 */
export function Grainient({
  colors = ['--foreground', '--primary-hover', '--primary-subtle'],
  grain = 0.2,
  paused = false,
  className,
}: GrainientProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  const wakeRef = useRef<() => void>(() => {});

  useEffect(() => {
    pausedRef.current = paused;
    wakeRef.current();
  }, [paused]);

  const [dark, mid, light] = colors;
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
    gl.uniform3fv(gl.getUniformLocation(program, 'uDark'), resolveColor(canvas, dark));
    gl.uniform3fv(gl.getUniformLocation(program, 'uMid'), resolveColor(canvas, mid));
    gl.uniform3fv(gl.getUniformLocation(program, 'uLight'), resolveColor(canvas, light));
    gl.uniform1f(gl.getUniformLocation(program, 'uGrain'), grain);

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    // Time is the accumulated running time, so pausing and resuming has no jump.
    let elapsed = 4;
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
      elapsed += (now - last) / 1000;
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
  }, [dark, mid, light, grain]);

  return <canvas ref={canvasRef} aria-hidden="true" className={cn('block size-full', className)} />;
}
