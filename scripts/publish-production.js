import { appendFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { prepareRelease, publishRelease, summarizeSnapshot, writeSummary } from './release.js';

try {
  const [command, release] = process.argv.slice(2);
  const source = process.cwd();
  if (command === 'prepare' && release) {
    const baseline = await prepareRelease(source, release);
    console.log(baseline ? 'Verified the previous release baseline.' : 'No production branch exists yet.');
    if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `baseline=${baseline}\n`);
  } else if (command === 'verify') {
    const baselinePath = process.env.PRODUCTION_BASELINE;
    const baseline = baselinePath ? JSON.parse(await readFile(baselinePath, 'utf8')) : undefined;
    await writeSummary(await summarizeSnapshot(join(source, 'production', 'lists'), baseline));
  } else if (command === 'publish' && release) {
    await writeSummary(await publishRelease(source, release));
  } else {
    throw new Error('Usage: node scripts/publish-production.js prepare|verify|publish [release-directory]');
  }
} catch (error) {
  console.error(`Production publication failed: ${error.stderr?.trim() || error.message}`);
  process.exitCode = 1;
}
