import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, readlink, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stageLists } from './compilation.js';
import { loadConfiguration, repositoryRoot } from './configuration.js';
import { isComment, normalizeRule, normalizeStandaloneRule, textLineBatches } from './filter-format.js';
import { domainEntries } from './global-statistics.js';
import { acquireBuildLock } from './publish-lists.js';
import { enabledSourceIds, productionProfileIds } from './resolve-profile.js';
import { hashFile, preserveSources, stageSourceConfiguration, verifySourceArchive } from './source-preservation.js';

export async function loadProductionPolicy(ids, root = repositoryRoot, profiles = {}) {
  const policy = JSON.parse(await readFile(new URL('config/production.json', root), 'utf8'));
  const { maxBlockingRuleDropFraction: drop, minBlockingRules: minimum } = policy;
  if (!Number.isFinite(drop) || drop < 0 || drop > 1) {
    throw new Error('maxBlockingRuleDropFraction must be between 0 and 1');
  }
  if (!minimum || Object.keys(minimum).length !== ids.length
      || ids.some((id) => !Number.isSafeInteger(minimum[id]) || minimum[id] < (profiles[id]?.kind ? 0 : 1))) {
    throw new Error('minBlockingRules must specify a positive integer for each profile');
  }
  const ratio = policy.sourceRuleRatio ?? { minimum: 0.5, maximum: 1.5 };
  if (!Number.isFinite(ratio.minimum) || ratio.minimum <= 0 || ratio.minimum >= 1
      || !Number.isFinite(ratio.maximum) || ratio.maximum <= 1) {
    throw new Error('sourceRuleRatio requires a minimum between 0 and 1 and a maximum above 1');
  }
  return { ...policy, sourceRuleRatio: ratio };
}

async function currentSnapshot(directory) {
  const target = await readlink(join(directory, 'lists')).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (target === null) return { target };
  if (!/^\.snapshot-[a-zA-Z0-9]+$/.test(target)) throw new Error('Invalid production lists symlink');
  const metadata = JSON.parse(await readFile(join(directory, target, 'metadata.json'), 'utf8'));
  return { target, metadata: validateBaseline(metadata) };
}

function validateBaseline(metadata) {
  const counts = Object.values(metadata?.profiles ?? {});
  if (metadata?.schemaVersion !== 1 || !counts.length
      || counts.some(({ blockingRules, kind }) => !Number.isSafeInteger(blockingRules) || blockingRules < (kind ? 0 : 1))) {
    throw new Error('Invalid previous production metadata');
  }
  return metadata;
}

export async function validateProfile(file, profile, onBlock) {
  const hash = createHash('sha256');
  const stream = createReadStream(file);
  stream.on('data', (chunk) => hash.update(chunk));
  let blocking = 0;
  let exceptions = 0;
  let previous;
  let declaredCount;
  for await (const lines of textLineBatches(stream)) {
    for (const line of lines) {
      if (line.startsWith('! Rule count: ') && declaredCount === undefined) {
        declaredCount = Number(line.slice('! Rule count: '.length));
      }
      if (!line || isComment(line)) continue;
      if (previous !== undefined && previous >= line) throw new Error('Rules must be unique and sorted');
      previous = line;
      if (profile.kind) normalizeStandaloneRule(line, profile.kind);
      else normalizeRule(line, isIP(line.split(' ', 1)[0]) ? 'hosts' : 'adblock');
      if (line.startsWith('@@')) exceptions += 1;
      else {
        blocking += 1;
        onBlock?.(line);
      }
    }
  }

  if ((!profile.kind && !blocking) || blocking !== profile.blockingRules || exceptions !== profile.exceptionRules
      || blocking + exceptions !== declaredCount || declaredCount !== profile.outputRules
      || (await stat(file)).size !== profile.outputBytes) {
    throw new Error('Staged file does not match rule counts or size');
  }
  return hash.digest('hex');
}

export function minimumBlockingRules(policy, id, priorCount = 0) {
  return Math.max(policy.minBlockingRules[id], Math.ceil(priorCount * (1 - policy.maxBlockingRuleDropFraction)));
}

export async function buildProduction({ root = repositoryRoot, log = console.log, transport, baseline, onSource, preservation, includeReview = false, measurePeakMemory = false } = {}) {
  const started = performance.now();
  const updatedAt = new Date().toISOString();
  let configuration = await loadConfiguration(root, { checkLocalFiles: false });
  const allIds = Object.keys(configuration.profileConfig.profiles);
  const ids = includeReview ? allIds : productionProfileIds(configuration.profileConfig);
  let policy = await loadProductionPolicy(allIds, root, configuration.profileConfig.profiles);
  if (baseline !== undefined) validateBaseline(baseline);
  const directory = fileURLToPath(new URL('production/', root));
  await mkdir(directory, { recursive: true });
  const release = await acquireBuildLock(directory);
  let work;
  let snapshot;
  let published = false;
  try {
    const previous = await currentSnapshot(directory);
    work = await mkdtemp(join(directory, '.compile-'));
    snapshot = await mkdtemp(join(directory, '.snapshot-'));
    let buildRoot = root;
    let archivedConfiguration;
    const sourceArchive = join(snapshot, 'sources');
    if (preservation) {
      const { sources, profileConfig } = configuration;
      const localInputs = ids.flatMap((id) => enabledSourceIds(sources, profileConfig, id))
        .map((id) => sources[id].source).filter((source) => !source.startsWith('https://'));
      archivedConfiguration = await stageSourceConfiguration(
        root, sourceArchive, [...localInputs, ...ids.map((id) => profileConfig.profiles[id].sourcesFile).filter(Boolean), ...ids.flatMap((id) =>
          profileConfig.profiles[id].exclusionsSources ?? profileConfig.exclusionsSources)],
      );
      buildRoot = pathToFileURL(join(sourceArchive, 'configuration') + '/');
      configuration = await loadConfiguration(buildRoot, { checkLocalFiles: false, licenseRoot: root });
      policy = await loadProductionPolicy(allIds, buildRoot, configuration.profileConfig.profiles);
    }
    const standalone = ids.map((id) => configuration.profileConfig.profiles[id].kind).filter(Boolean);
    const attributionDirectory = standalone.length ? join(snapshot, 'attribution') : undefined;
    if (attributionDirectory) await mkdir(attributionDirectory);
    const { stats, downloads, usedExclusions } = await stageLists({
      root: buildRoot, configuration, ids, directory: work, outputDirectory: snapshot, log, transport,
      production: updatedAt, baseline: baseline ?? previous.metadata, sourceRuleRatio: policy.sourceRuleRatio, onSource, attributionDirectory,
    });
    const checksums = [];
    const domains = domainEntries();
    for (const id of ids) {
      const profile = stats.profiles[id];
      const priorCount = (baseline ?? previous.metadata)?.profiles[id]?.blockingRules ?? 0;
      const minimum = minimumBlockingRules(policy, id, profile.kind ? 0 : priorCount);
      if (profile.blockingRules < minimum) {
        throw new Error(`Profile ${id}: ${profile.blockingRules} blocking rules below minimum ${minimum}`);
      }
      try {
        profile.sha256 = await validateProfile(join(snapshot, profile.filename), profile, (rule) => domains.add(rule, id));
      } catch (error) {
        throw new Error(`Profile ${id}: ${error.message}`, { cause: error });
      }
      checksums.push(`${profile.sha256}  ${profile.filename}\n`);
    }

    const metadata = {
      schemaVersion: 1, updatedAt, compilationDurationMs: Math.round(performance.now() - started),
      policy, exclusionsSources: usedExclusions, ...stats, globalStatistics: domains.finish(stats.profiles),
    };
    if (attributionDirectory) {
      metadata.attributionSha256 = Object.fromEntries(await Promise.all(standalone.map(async (kind) => {
        const name = `${kind}.txt`;
        return [name, await hashFile(join(attributionDirectory, name))];
      })));
    }
    if (preservation) {
      metadata.sourceManifestSha256 = await preserveSources({
        root, directory: sourceArchive, configuration: archivedConfiguration, downloads,
        sources: stats.sources, transport, log, resolve: preservation.resolve,
      });
      await verifySourceArchive(sourceArchive, metadata);
    }
    if (measurePeakMemory && process.platform === 'linux') {
      metadata.peakMemoryBytes = process.resourceUsage().maxRSS * 1024;
    }
    const metadataText = `${JSON.stringify(metadata, null, 2)}\n`;
    const metadataHash = createHash('sha256').update(metadataText).digest('hex');
    checksums.push(`${metadataHash}  metadata.json\n`);
    await writeFile(join(snapshot, 'metadata.json'), metadataText);
    await writeFile(join(snapshot, 'checksums.sha256'), checksums.sort().join(''));
    const pointer = join(work, 'lists');
    await symlink(basename(snapshot), pointer, 'dir');
    await rename(pointer, join(directory, 'lists'));
    published = true;

    // Keep one previous generation available for rollback.
    try {
      for (const name of await readdir(directory)) {
        if (/^\.snapshot-[a-zA-Z0-9]+$/.test(name) && name !== basename(snapshot) && name !== previous.target) {
          await rm(join(directory, name), { recursive: true, force: true });
        }
      }
    } catch (error) {
      log(`Published successfully, but old generation cleanup failed: ${error.message}`);
    }
    return metadata;
  } finally {
    try {
      if (work) await rm(work, { recursive: true, force: true });
      if (snapshot && !published) await rm(snapshot, { recursive: true, force: true });
    } finally {
      await release();
    }
  }
}
