import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import * as http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { loadConfiguration, repositoryRoot } from './configuration.js';
import { downloadSource } from './download-source.js';
import { prepareSource } from './prepare-source.js';
import { loadProductionPolicy, minimumBlockingRules } from './production.js';
import { compileTrialProfile, compareTrialRules, readTrialRules, trialConfiguration } from './source-trials.js';
import { enabledSourceIds } from './resolve-profile.js';
import { sourceSize } from './statistics.js';

const exec = promisify(execFile);
const worker = fileURLToPath(import.meta.url);
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));

async function runTrials(output) {
  if (process.env.NODE_USE_ENV_PROXY !== '0') http.setGlobalProxyFromEnv?.();
  const { sources, profiles } = await readJson(new URL('experiments/multi-source.json', repositoryRoot));
  const configuration = await loadConfiguration();
  const ids = Object.keys(profiles);
  const policy = await loadProductionPolicy(Object.keys(configuration.profileConfig.profiles), undefined, configuration.profileConfig.profiles);
  const updatedAt = new Date().toISOString();
  const work = await mkdtemp(join(tmpdir(), 'unified-dns-trials-'));
  const snapshots = {};
  const downloads = {};
  const candidates = new Map();
  const results = {};
  try {
    const inputs = new Set([...Object.keys(sources), ...ids.flatMap((id) =>
      enabledSourceIds(configuration.sources, configuration.profileConfig, id))]);
    for (const [id, entry] of Object.entries({ ...configuration.sources, ...sources })) {
      if (!inputs.has(id) || !entry.enabled || !entry.source.startsWith('https://')) continue;
      const filename = join(work, `download-${id}.txt`);
      const transfer = await downloadSource(entry.source, filename);
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(filename)) hash.update(chunk);
      snapshots[entry.source] = filename;
      downloads[id] = { url: entry.source, sha256: hash.digest('hex'), ...transfer };
    }

    for (const [id, entry] of Object.entries(sources)) {
      const prepared = await prepareSource(entry, repositoryRoot, work, candidates.size, async (url) => ({
        raw: snapshots[url],
      }));
      candidates.set(id, { file: prepared.filename, validRules: prepared.validRules,
        rejectedRules: prepared.inputRules - prepared.validRules });
    }

    async function build(id, variant, config) {
      console.log(`Compiling ${id} ${variant}`);
      const input = join(work, `${id}-${variant}.json`);
      const result = join(work, `${id}-${variant}-result.json`);
      await writeFile(input, JSON.stringify({
        configuration: config, id, directory: join(work, `${id}-${variant}`), snapshots, updatedAt,
      }));
      await exec(process.execPath, [worker, '--worker', input, result]);
      return readJson(result);
    }

    for (const id of ids) {
      const baseline = await build(id, 'baseline', configuration);
      const candidateId = profiles[id];
      const baselinePath = baseline.staged;
      delete baseline.staged;
      if (!candidateId) {
        results[id] = { baseline, experiment: null, candidateId };
        continue;
      }
      const experiment = await build(id, 'experiment', trialConfiguration(configuration, id, candidateId, sources[candidateId]));
      const candidate = candidates.get(candidateId);
      const comparison = compareTrialRules(
        await readTrialRules(baselinePath),
        await readTrialRules(experiment.staged),
        await readTrialRules(candidate.file),
      );
      delete experiment.staged;
      const minimum = minimumBlockingRules(policy, id, baseline.profile.blockingRules);
      const rollbackMinimum = minimumBlockingRules(policy, id, experiment.profile.blockingRules);
      const sourceHealth = Object.fromEntries(Object.entries(experiment.sources).map(([sourceId, source]) => [
        sourceId, sourceSize(source.source, source.validRules, baseline.sources[sourceId], policy.sourceRuleRatio),
      ]));
      results[id] = { baseline, experiment, candidateId,
        candidateValidRules: candidate.validRules, candidateRejectedRules: candidate.rejectedRules,
        comparison, guard: {
          minimum, passed: experiment.profile.blockingRules >= minimum,
          rollbackMinimum, rollbackWouldPass: baseline.profile.blockingRules >= rollbackMinimum,
          sourceHealth,
        } };
    }
    await writeFile(output, `${JSON.stringify({ updatedAt, policy, downloads, profiles: results }, null, 2)}\n`);
    console.log(`Trial report written to ${output}`);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

try {
  const [command, input, result] = process.argv.slice(2);
  if (command === '--worker' && input && result) {
    const options = await readJson(input);
    await writeFile(result, JSON.stringify(await compileTrialProfile({ root: repositoryRoot, ...options })));
  } else if (command && !input) {
    await runTrials(command);
  } else {
    throw new Error('Usage: npm run analyze:trials -- OUTPUT.json');
  }
} catch (error) {
  console.error(`Source trial failed: ${error.stderr?.trim() || error.message}`);
  process.exitCode = 1;
}
