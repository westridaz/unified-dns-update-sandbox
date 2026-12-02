import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, rm, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import compile from '@adguard/hostlist-compiler';
import { downloadSource } from './download-source.js';
import { loadConfiguration, repositoryRoot } from './configuration.js';
import { isComment, textLines } from './filter-format.js';
import { prepareExclusions, prepareSource } from './prepare-source.js';
import { acquireBuildLock, publishLists } from './publish-lists.js';
import { enabledSourceIds } from './resolve-profile.js';
import { publicFeedFetch } from './standalone.js';
import { sourceSize } from './statistics.js';

import { attributionReport, sourceAttribution, standaloneHeader } from './standalone-attribution.js';

async function duplicateInputs(inputs) {
  const seen = new Set();
  let duplicates = 0;
  for (const { prepared } of inputs) {
    for await (const rule of textLines(createReadStream(prepared.filename))) {
      if (seen.has(rule)) duplicates += 1;
      else seen.add(rule);
    }
  }
  return duplicates;
}

async function compileProfile(id, profile, inputs, exclusions, staged, production, attributionDirectory) {
  if (!inputs.length) throw new Error('No enabled sources');
  const compression = !profile.kind && inputs.every(({ entry, prepared }) => entry.type !== 'hosts' && !prepared.hasModifiers);
  const exceptions = new Set();
  for (const { entry, prepared } of inputs) {
    if (entry.source !== 'custom/whitelist.txt') continue;
    for await (const line of textLines(createReadStream(prepared.filename))) {
      if (!line.startsWith('@@')) throw new Error('Custom whitelist requires AdGuard exception rules');
      exceptions.add(line);
    }
  }

  const result = profile.kind && inputs.every(({ prepared }) => !prepared.validRules) ? [] : await compile({
    name: profile.kind ? profile.name : `Unified-DNS ${profile.name}`,
    description: profile.description,
    homepage: 'https://github.com/westridaz/Unified-DNS',
    license: 'GPL-3.0-only',
    sources: inputs.map(({ entry, prepared }) => ({
      name: entry.name, type: entry.type, source: prepared.filename,
    })),
    transformations: ['RemoveComments', ...(compression ? ['Compress'] : []), 'Deduplicate', 'RemoveEmptyLines'],
    exclusions_sources: exclusions,
  });

  // Production writes its own header. Compact the compiler result in place so
  // large profiles do not retain a second array of the same rule references.
  const rules = production ? result : result.filter((line) => line && !isComment(line));
  if (production) {
    let count = 0;
    for (const line of result) if (line && !isComment(line)) rules[count++] = line;
    rules.length = count;
  }
  for (const line of rules) exceptions.delete(line);
  for (const line of exceptions) rules.push(line);
  if (production) rules.sort();

  const compact = profile.kind && attributionDirectory;
  if (compact) {
    await pipeline(attributionReport(profile, inputs), createWriteStream(join(attributionDirectory, `${profile.kind}.txt`)));
  }

  let blockingRules = 0;
  let exceptionRules = 0;
  await pipeline(async function* () {
    if (compact) {
      yield* standaloneHeader(profile, inputs, production, rules.length);
    } else if (production) {
      yield [
        `! Title: ${profile.kind ? profile.name : `Unified-DNS ${profile.name}`}`,
        `! Description: ${profile.description}`,
        '! Homepage: https://github.com/westridaz/Unified-DNS',
        '! License: GPL-3.0-only (https://github.com/westridaz/Unified-DNS/blob/main/LICENSE)',
        `! Last updated: ${production}`,
        `! Rule count: ${rules.length}`,
        '! Format: AdGuard Home DNS filtering rules',
        '',
      ].join('\n');
    } else {
      if (!result.length) yield `! Title: ${profile.name}\n`;
      for (const line of result) {
        if (line && !isComment(line)) break;
        if (line) yield `${line}\n`;
      }
    }
    if (!compact) {
      yield '! Modified by Unified-DNS during compilation. See the compilation documentation for transformations.\n';
      for (const { entry, prepared } of inputs) yield `!\n${sourceAttribution(entry, prepared.notices)}\n`;
      yield '!\n';
    }

    let batch = '';
    for (const line of rules) {
      if (line.startsWith('@@')) exceptionRules += 1;
      else blockingRules += 1;
      batch += `${line}\n`;
      if (batch.length >= 65536) {
        yield batch;
        batch = '';
      }
    }
    if (batch) yield batch;
    if (!profile.kind && !blockingRules) throw new Error(`Profile ${id} produced no blocking rules`);
  }, createWriteStream(staged));

  const inputRules = inputs.reduce((total, { prepared }) => total + prepared.validRules, 0);
  return { inputRules, blockingRules, exceptionRules, outputRules: blockingRules + exceptionRules,
    outputBytes: (await stat(staged)).size, compression };
}

export async function stageLists({
  root, configuration, ids, directory, outputDirectory, log, transport, production,
  baseline, sourceRuleRatio, onSource, attributionDirectory,
}) {
  const { sources, profileConfig } = configuration;
  const { profiles, exclusionsSources } = profileConfig;
  const cache = new Map();
  const downloads = new Map();
  const stats = { sources: {}, profiles: {} };
  const outputs = [];

  // A URL shared by a provider and a standalone profile must always use the
  // stricter transport, including when a provider reads it first.
  const publicOnly = new Set(ids.flatMap((id) => enabledSourceIds(sources, profileConfig, id))
    .map((id) => sources[id]).filter((source) => source.standaloneKind).map((source) => source.source));

  async function download(url) {
    if (!downloads.has(url)) {
      const raw = join(directory, `download-${downloads.size}.txt`);
      const transfer = await downloadSource(url, raw, {
        ...transport, log,
        ...(publicOnly.has(url) && { fetch: transport?.fetch ?? publicFeedFetch, allowRedirects: false }),
      });
      downloads.set(url, { raw, ...transfer });
    }
    return downloads.get(url);
  }

  const exclusionCache = new Map();
  const usedExclusions = new Set();
  for (const id of ids) {
    log(`Compiling profile ${id}`);
    try {
      const started = performance.now();
      const paths = profiles[id].exclusionsSources ?? exclusionsSources;
      const key = JSON.stringify(paths);
      if (!exclusionCache.has(key)) {
        const exclusionDirectory = paths === exclusionsSources ? directory
          : await mkdtemp(join(directory, 'profile-exclusions-'));
        exclusionCache.set(key, await prepareExclusions(paths, root, exclusionDirectory));
      }
      for (const path of paths) usedExclusions.add(path);
      const inputs = [];
      const sourceIds = enabledSourceIds(sources, profileConfig, id);
      for (const sourceId of sourceIds) {
        const entry = sources[sourceId];
        const key = JSON.stringify([entry.source, entry.type, entry.standaloneKind]);
        let prepared = cache.get(key);
        if (!prepared) {
          log(`Preparing source ${sourceId}: ${entry.source}`);
          let transfer;
          try {
            prepared = await prepareSource(entry, root, directory, cache.size, download, {
              onDownload: (result) => { transfer = result; },
            });
          } catch (error) {
            if (production) onSource?.({
              id: sourceId, status: error.download ? 'unavailable' : 'invalid',
              ...(error.download ?? transfer), error: error.message,
            });
            throw new Error(`Source ${sourceId} (${entry.source}): ${error.message}`, { cause: error });
          }
          cache.set(key, prepared);
        }
        if (!Object.hasOwn(stats.sources, sourceId)) {
          const { bytes, attempts, inputRules, validRules } = prepared;
          stats.sources[sourceId] = { bytes, attempts, inputRules, validRules };
          if (production) {
            Object.assign(stats.sources[sourceId], entry, {
              ...(prepared.sourceFormat && { sourceFormat: prepared.sourceFormat }),
              downloadStatus: entry.source.startsWith('https://') ? 'downloaded' : 'local',
              rejectedRules: inputRules - validRules,
              downloadDurationMs: prepared.downloadDurationMs ?? null,
              failures: prepared.failures ?? [],
              ...sourceSize(entry.source, validRules, baseline?.sources?.[sourceId], sourceRuleRatio),
            });
            const { downloadStatus: status, downloadDurationMs, failures, sizeStatus, previousValidRules } =
              stats.sources[sourceId];
            onSource?.({ id: sourceId, status, attempts, downloadDurationMs, failures,
              sizeStatus, previousValidRules, validRules });
          }
        }
        inputs.push({ entry, prepared });
      }
      const filename = basename(profiles[id].output);
      const staged = join(outputDirectory, filename);
      const duplicateInputRules = production ? await duplicateInputs(inputs) : undefined;
      stats.profiles[id] = await compileProfile(id, profiles[id], inputs, exclusionCache.get(key), staged, production, attributionDirectory);
      if (production) {
        Object.assign(stats.profiles[id], {
          filename, sourceIds, duplicateInputRules,
          ...(profiles[id].kind && { kind: profiles[id].kind, sourcesFile: profiles[id].sourcesFile }), compilationDurationMs: Math.round(performance.now() - started),
          rejectedRules: sourceIds.reduce((count, sourceId) => count + stats.sources[sourceId].rejectedRules, 0),
        });
      }
      outputs.push({ staged, destination: fileURLToPath(new URL(profiles[id].output, root)) });
    } catch (error) {
      throw new Error(`Profile ${id}: ${error.message}`, { cause: error });
    }
  }
  return { stats, outputs, downloads, usedExclusions: [...usedExclusions] };
}

export async function buildLists({ root = repositoryRoot, profile, log = console.log, transport } = {}) {
  const configuration = await loadConfiguration(root, { checkLocalFiles: false });
  const { profiles } = configuration.profileConfig;
  if (profile !== undefined && !Object.hasOwn(profiles, profile)) {
    throw new Error(`Unknown profile "${profile}". Choose from: ${Object.keys(profiles).join(', ')}`);
  }

  const ids = profile === undefined ? Object.keys(profiles) : [profile];
  const lists = fileURLToPath(new URL('lists/', root));
  await mkdir(lists, { recursive: true });
  const release = await acquireBuildLock(lists);
  let directory;
  let preserveWorkDirectory = false;

  try {
    directory = await mkdtemp(join(lists, '.compile-'));
    const { stats, outputs } = await stageLists({
      root, configuration, ids, directory, outputDirectory: directory, log, transport,
    });
    await publishLists(outputs, directory);
    return stats;
  } catch (error) {
    preserveWorkDirectory = error.preserveWorkDirectory;
    throw error;
  } finally {
    try {
      if (directory && !preserveWorkDirectory) await rm(directory, { recursive: true, force: true });
    } finally {
      await release();
    }
  }
}
