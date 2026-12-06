// `npm run codegen -w @astra/web` (the root `npm run codegen-api` fetches the
// spec first). Same work as the `rtk-query-codegen-openapi` CLI, run under tsx:
// the CLI loads a TypeScript config only through ts-node or esbuild-runner,
// neither of which this repo needs for anything else.
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateEndpoints, parseConfig, type ConfigFile } from '@rtk-query/codegen-openapi';

const configPath = resolve(dirname(fileURLToPath(import.meta.url)), '../openapi-config.cts');
const loaded = createRequire(import.meta.url)(configPath) as ConfigFile | { default: ConfigFile };
const config = 'default' in loaded ? loaded.default : loaded;

// Paths in the config are relative to its own folder, as with the CLI.
process.chdir(dirname(configPath));
for (const output of parseConfig(config)) {
  console.log(`Generating ${output.outputFile}`);
  await generateEndpoints(output);
}
