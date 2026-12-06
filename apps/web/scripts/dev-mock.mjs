// `npm run dev:mock`: the dev server with the api mock switched on. A plain
// `PUBLIC_API_MOCK=1 rsbuild dev` in package.json does not work on Windows
// (cmd has no inline env), and `.env.mock` would be git-ignored, so the variable
// is set here, for this child only.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const rsbuild = require.resolve('@rsbuild/core/bin/rsbuild.js');

const child = spawn(process.execPath, [rsbuild, 'dev', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, PUBLIC_API_MOCK: '1' },
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', (code) => process.exit(code ?? 0));
