import { readFile, writeFile } from 'node:fs/promises';
import * as http from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { analyzeSources } from './source-analysis.js';

try {
  const [input, output, ...extra] = process.argv.slice(2);
  if (!input || !output || extra.length) throw new Error('Usage: npm run analyze:sources -- INPUT.json OUTPUT.json');
  if (process.env.NODE_USE_ENV_PROXY !== '0') http.setGlobalProxyFromEnv?.();
  const entries = JSON.parse(await readFile(input, 'utf8'));
  const root = new URL('./', pathToFileURL(resolve(input)));
  const result = await analyzeSources(entries, { root });
  await writeFile(output, `${JSON.stringify(result, null, 2)}\n`);
  console.log(`Analyzed ${result.sources.length} sources. Exact union: ${result.combinedRules} rules. Report: ${output}`);
} catch (error) {
  console.error(`Source analysis failed: ${error.message}`);
  process.exitCode = 1;
}
