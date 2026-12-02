import { execFileSync } from 'node:child_process';
import { cp, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { managementConfiguration } from './management-config.mjs';

const [destination, ...extra] = process.argv.slice(2);
if (!destination || extra.length) throw new Error('Usage: node website/build.mjs <new-output-directory>');

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(destination);
await mkdir(output);
await cp(join(root, 'website', 'public'), output, { recursive: true });
await cp(join(root, 'assets'), join(output, 'assets'), { recursive: true });
await mkdir(join(output, 'config'));
for (const filename of ['profiles.json', 'sources.json']) {
  await cp(join(root, 'config', filename), join(output, 'config', filename));
}
await cp(join(root, 'LICENSE'), join(output, 'LICENSE'));

let revision;
try {
  revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
} catch {
  // Static previews may be built from a source archive without Git metadata.
}
const management = await managementConfiguration(new URL('../', import.meta.url), revision);
await writeFile(join(output, 'config', 'management.json'), JSON.stringify(management) + '\n');
