import { appendFile, readFile } from 'node:fs/promises';
import * as http from 'node:http';
import { buildProduction } from './production.js';
import { healthMarkdown } from './statistics.js';

const events = [];
let failure;

try {
  if (process.argv.length > 2) throw new Error('Production builds always require the complete selected profile set');
  if (process.env.NODE_USE_ENV_PROXY !== '0') http.setGlobalProxyFromEnv?.();
  const baselinePath = process.env.PRODUCTION_BASELINE;
  const baseline = baselinePath ? JSON.parse(await readFile(baselinePath, 'utf8')) : undefined;
  const metadata = await buildProduction({
    baseline, measurePeakMemory: true, includeReview: process.env.PRODUCTION_INCLUDE_REVIEW === '1', onSource: (event) => events.push(event),
    preservation: process.env.PRODUCTION_PRESERVE_SOURCES === '1' ? {} : undefined,
  });
  console.log(`Published production/lists in ${metadata.compilationDurationMs} ms`);
  for (const [id, profile] of Object.entries(metadata.profiles)) {
    console.log(`${id}: ${profile.outputRules} rules (${profile.blockingRules} blocking, ${profile.exceptionRules} exceptions), ${profile.rejectedRules} rejected at input validation, ${profile.outputBytes} bytes`);
  }
} catch (error) {
  console.error(`Production build failed: ${error.message}`);
  failure = error.message;
  process.exitCode = 1;
} finally {
  if (process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY, healthMarkdown(events, failure));
  }
}
