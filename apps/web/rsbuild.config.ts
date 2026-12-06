import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { pluginTailwindcss } from '@rsbuild/plugin-tailwindcss';

// Comma-separated replica URLs -> a proxy router that takes them in turn.
function roundRobin(list: string | undefined, fallback: string): () => string {
  const targets = (list ?? fallback).split(',').filter(Boolean);
  let next = 0;
  return () => targets[next++ % targets.length] ?? fallback;
}

// Docs: https://rsbuild.rs/config/
export default defineConfig({
  plugins: [
    // The React Compiler is opt-in and off by default here: it changes memo
    // semantics across the whole tree, so turn it on deliberately (and
    // re-measure), never as a default nobody chose.
    pluginReact({ reactCompiler: false }),
    pluginTailwindcss(),
  ],
  resolve: {
    // Must stay in sync with tsconfig `paths` — rsbuild resolves the alias at
    // build time, tsc only type-checks it.
    alias: { '@': './src' },
  },
  html: {
    title: 'Pulse',
    favicon: './public/favicon.svg',
  },
  server: {
    // Not 'localhost': Node may resolve it to IPv6 ::1 only, while browsers
    // on Windows go to 127.0.0.1 and get ERR_CONNECTION_REFUSED. Loopback
    // only — the dev server is not exposed to the network.
    host: '127.0.0.1',
    port: 3000,
    // The dev edge: /api goes to the api replicas with the prefix stripped.
    // The replica list comes from scripts/dev.mjs; requests rotate across
    // them so both replicas are always exercised (INV-9). No /ws: the api has
    // no socket (docs/decisions.md D-K2).
    proxy: [
      {
        pathFilter: '/api',
        router: roundRobin(process.env.KPI_DEV_API_HTTP, 'http://127.0.0.1:8000'),
        pathRewrite: { '^/api': '' },
        changeOrigin: true,
      },
    ],
  },
  // NOTE: only `PUBLIC_`-prefixed env vars reach client code, as
  // `import.meta.env.PUBLIC_*`. They are inlined at BUILD time: the build is
  // static files, nothing reads env at runtime.
});
