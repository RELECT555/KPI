// `npm run dev`: the whole system on the host, without Docker (docs/decisions.md D-K12, D-K17).
//
//   web             http://127.0.0.1:3000   the only address you open
//   api http     ×2 :8000 :8010             reached as /api through the web dev proxy
//
// Two replicas so that code correct only on one replica fails here first
// (INV-9). The web dev proxy spreads requests over the replicas round-robin;
// this file is the only place their ports are written down.
//
// Postgres comes from apps/api/.env (DATABASE_URL); see apps/api/.env.example.
// `npm run dev -- api` starts only the api.
// `npm run dev -- --built` runs the output of `npm run build`: one replica, no watchers.
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const api = fileURLToPath(new URL('../apps/api', import.meta.url));
const tsx = fileURLToPath(import.meta.resolve('tsx/cli'));

const args = process.argv.slice(2);
const built = args.includes('--built');

// The shared package is consumed as built files: build it before anything
// imports it, then keep building it as it changes (tsx and Rsbuild reload).
const scoring = fileURLToPath(new URL('../packages/scoring', import.meta.url));
const tsc = fileURLToPath(import.meta.resolve('typescript/bin/tsc'));
if (!built && spawnSync(process.execPath, [tsc], { cwd: scoring, stdio: 'inherit' }).status !== 0) process.exit(1);
const watchers = built ? [] : [{ name: 'scoring', cwd: scoring, args: [tsc, '--watch', '--preserveWatchOutput'], env: {} }];

const replicas = {
  http: built ? [8000] : [8000, 8010],
};
const urls = (ports) => ports.map((p) => `http://127.0.0.1:${p}`).join(',');

const apiProcesses = Object.entries(replicas).flatMap(([role, ports]) =>
  ports.map((port, i) => ({
    name: `${role}-${i + 1}`,
    cwd: api,
    args: built
      ? ['--env-file-if-exists=.env', `dist/platform/server-${role}.js`]
      : [tsx, 'watch', '--env-file-if-exists=.env', `src/platform/server-${role}.ts`],
    env: { PORT: String(port), HOST: '127.0.0.1' },
  })),
);

const web = {
  name: 'web',
  cwd: root,
  // npm sets npm_execpath to its own CLI when it runs this script.
  args: [process.env.npm_execpath ?? 'npm', 'run', built ? 'preview' : 'dev', '-w', '@kpi/web'],
  env: {
    KPI_DEV_API_HTTP: urls(replicas.http),
  },
};

const processes = [...watchers, ...(args.includes('api') ? apiProcesses : [...apiProcesses, web])];

const children = processes.map(({ name, cwd, args, env }) => {
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const prefix = `[${name}]`.padEnd(13);
  for (const stream of [child.stdout, child.stderr]) {
    let rest = '';
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => {
      const lines = (rest + chunk).split('\n');
      rest = lines.pop() ?? '';
      for (const line of lines) process.stdout.write(`${prefix} ${line}\n`);
    });
  }
  child.on('exit', (code, signal) => {
    process.stdout.write(`${prefix} exited (${signal ?? code})\n`);
  });
  return child;
});

// Ctrl+C reaches every child through the console as well; this covers a
// parent stopped any other way. Each role then runs its graceful shutdown.
let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill('SIGINT');
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
