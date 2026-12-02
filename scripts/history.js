import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual, promisify } from 'node:util';

import { validGlobalStatistics } from './global-statistics.js';

const exec = promisify(execFile);
const digest = (data) => createHash('sha256').update(data).digest('hex');
const revision = /^[a-f0-9]{40}$/;
const identifier = /^[a-z][a-z0-9-]*$/;
const maxRecords = 4096;
const dayMs = 86_400_000;
const count = (value) => Number.isSafeInteger(value) && value >= 0;
const optionalCount = (value) => value === null || count(value);
const utc = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value))
  && new Date(value).toISOString() === value;
const map = (value) => value && typeof value === 'object' && !Array.isArray(value);
const provider = (value) => value === null || identifier.test(value) && typeof value === 'string';
const key = (record) => record.publishedAt;
const cutoff = (time) => Date.parse(time.slice(0, 10)) - 364 * dayMs;

async function git(cwd, ...args) {
  return (await exec('git', args, {
    cwd, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  })).stdout;
}

export function publicationRecord(stats, archiveBytes = null, profiles = {}) {
  const sources = Object.fromEntries(Object.entries(stats.sources).map(([id, source]) => [
    id, {
      provider: source.provider ?? (source.source?.startsWith('https://raw.githubusercontent.com/hagezi/dns-blocklists/')
        ? 'hagezi' : null),
      status: source.downloadStatus,
      bytes: source.bytes,
      validRules: source.validRules,
      rejectedRules: source.rejectedRules,
      attempts: source.attempts,
      downloadDurationMs: source.downloadDurationMs ?? null,
    },
  ]));
  return {
    publishedAt: stats.publishedAt,
    sourceCommit: stats.sourceCommit,
    compilationDurationMs: stats.compilationDurationMs,
    peakMemoryBytes: stats.peakMemoryBytes ?? null,
    archiveBytes,
    ...(stats.globalStatistics !== undefined && { globalStatistics: stats.globalStatistics }),
    profiles: Object.fromEntries(Object.entries(stats.profiles).map(([id, profile]) => {
      const ruleChange = profile.changes?.outputRules ?? null;
      const previous = profile.outputRules - ruleChange;
      return [id, {
        provider: profiles[id]?.kind ?? profile.kind ?? profiles[id]?.provider
          ?? profile.sourceIds?.map((source) => sources[source]?.provider).find(Boolean) ?? null,
        blockingRules: profile.blockingRules,
        exceptionRules: profile.exceptionRules,
        bytes: profile.outputBytes,
        ruleChange,
        percentChange: ruleChange !== null && previous > 0 ? 100 * ruleChange / previous : null,
      }];
    })),
    sources,
  };
}

function validRecord(record) {
  return map(record) && utc(record.publishedAt) && typeof record.sourceCommit === 'string' && revision.test(record.sourceCommit)
    && count(record.compilationDurationMs) && optionalCount(record.peakMemoryBytes)
    && optionalCount(record.archiveBytes) && map(record.profiles) && Object.keys(record.profiles).length > 0
    && Object.entries(record.profiles).every(([id, p]) => {
      if (!identifier.test(id) || !map(p) || !provider(p.provider) || !count(p.blockingRules)
          || !count(p.exceptionRules) || !count(p.bytes)) return false;
      const previous = p.blockingRules + p.exceptionRules - p.ruleChange;
      return p.ruleChange === null ? p.percentChange === null
        : Number.isSafeInteger(p.ruleChange) && count(previous)
          && p.percentChange === (previous > 0 ? 100 * p.ruleChange / previous : null);
    })
    && (record.globalStatistics === undefined || validGlobalStatistics(record.globalStatistics, record.profiles))
    && map(record.sources) && Object.entries(record.sources).every(([id, source]) =>
      identifier.test(id) && map(source) && provider(source.provider)
      && ['local', 'downloaded'].includes(source.status)
      && [source.bytes, source.validRules, source.rejectedRules, source.attempts].every(count)
      && optionalCount(source.downloadDurationMs));
}

export function validateHistory(history) {
  const records = history?.publications;
  if (history?.schemaVersion !== 1 || !Array.isArray(records) || !records.length || records.length > maxRecords
      || records.some((record, index) => !validRecord(record) || (index > 0 && key(record) <= key(records[index - 1])))
      || Date.parse(key(records[0])) < cutoff(key(records.at(-1)))) {
    throw new Error('Invalid production publication history');
  }
  return records;
}

export function appendPublication(records, record) {
  const previous = records.at(-1);
  if (previous && key(previous) >= key(record)) {
    if (isDeepStrictEqual(record, previous)) return { schemaVersion: 1, publications: records };
    throw new Error('Publication history timestamp must advance');
  }
  const history = {
    schemaVersion: 1,
    publications: [...records, record].filter((entry) => Date.parse(key(entry)) >= cutoff(key(record))).slice(-maxRecords),
  };
  validateHistory(history);
  return history;
}

export async function readHistory(release) {
  const directory = join(release, 'history');
  const marker = await lstat(directory).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  const statsPath = join(release, 'statistics.json');
  const statsInfo = await lstat(statsPath).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  const bytes = statsInfo?.isFile() ? await readFile(statsPath) : undefined;
  // Older releases may have missing or obsolete statistics and no history.
  if (!marker) {
    let stats;
    try {
      if (bytes) stats = JSON.parse(bytes);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
    if (stats?.historySha256 !== undefined) throw new Error('Missing production history directory');
    return undefined;
  }
  if (!marker.isDirectory() || !bytes) throw new Error('Missing production history or statistics');
  const files = await readdir(directory, { withFileTypes: true });
  if (files.length !== 2 || files.some((file) => !file.isFile()
    || !['publications.json', 'checksums.sha256'].includes(file.name))) throw new Error('Invalid production history files');
  const stats = JSON.parse(bytes);
  const content = await readFile(join(directory, 'publications.json'));
  const hash = digest(content);
  if (stats.historySha256 !== hash || await readFile(join(directory, 'checksums.sha256'), 'utf8') !== checksum(hash)) {
    throw new Error('Production history checksum mismatch');
  }
  const records = validateHistory(JSON.parse(content));
  const latest = records.at(-1);
  const current = publicationRecord(stats, latest.archiveBytes);
  if (latest.publishedAt !== stats.publishedAt || latest.sourceCommit !== stats.sourceCommit
      || latest.compilationDurationMs !== current.compilationDurationMs
      || latest.peakMemoryBytes !== current.peakMemoryBytes
      || !isDeepStrictEqual(latest.globalStatistics, current.globalStatistics)
      || !isDeepStrictEqual(latest.sources, current.sources)
      || !isDeepStrictEqual(Object.fromEntries(Object.entries(latest.profiles).map(([id, { provider, ...p }]) => [id, p])),
        Object.fromEntries(Object.entries(current.profiles).map(([id, { provider, ...p }]) => [id, p])))) {
    throw new Error('Production history does not match the current publication');
  }
  return records;
}

const checksum = (hash) => `${hash}  publications.json\n`;

export async function writeHistory(release, history) {
  validateHistory(history);
  const content = `${JSON.stringify(history)}\n`;
  const hash = digest(content);
  const directory = join(release, 'history');
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'publications.json'), content);
  await writeFile(join(directory, 'checksums.sha256'), checksum(hash));
  return hash;
}

export async function archiveSize(directory) {
  let size = 0;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    size += entry.isDirectory() ? await archiveSize(path) : (await lstat(path)).size;
  }
  return size;
}

export async function backfillHistory(release, base, publishedAt) {
  if (!base) return [];
  const earliest = cutoff(publishedAt);
  const baseTime = Number(await git(release, 'show', '-s', '--format=%ct', base)) * 1000;
  if (baseTime < earliest) return [];
  // Fetch older objects only for the first changed publication after history is enabled.
  if ((await git(release, 'rev-parse', '--is-shallow-repository')).trim() === 'true') {
    await git(release, 'fetch', `--shallow-since=${new Date(earliest).toISOString()}`, 'origin', 'refs/heads/production');
  }
  const commits = (await git(release, 'log', '--first-parent', '--format=%H', `--max-count=${maxRecords - 1}`,
    base, '--', 'statistics.json')).trim().split('\n').filter(Boolean).reverse();
  const records = [];
  for (const commit of commits) {
    const entries = (await git(release, 'ls-tree', '-r', '-l', commit, '--', 'statistics.json', 'lists', 'sources')).trim().split('\n');
    const files = new Map(entries.flatMap((line) => {
      const match = /^100(?:644|755) blob [a-f0-9]{40}\s+(\d+)\t(.+)$/.exec(line);
      return match ? [[match[2], Number(match[1])]] : [];
    }));
    if (!['statistics.json', 'lists/metadata.json', 'lists/checksums.sha256'].every((name) => files.has(name))) continue;
    const raw = await git(release, 'show', `${commit}:lists/metadata.json`);
    const sums = await git(release, 'show', `${commit}:lists/checksums.sha256`);
    if (!sums.split('\n').includes(`${digest(raw)}  metadata.json`)) continue;
    const rawStats = await git(release, 'show', `${commit}:statistics.json`);
    try {
      const stats = JSON.parse(rawStats);
      const metadata = JSON.parse(raw);
      const reportProfiles = Object.fromEntries(Object.entries(stats.profiles).map(([id, { changes, ...profile }]) => [id, profile]));
      if (stats.schemaVersion !== 1 || !utc(stats.publishedAt) || Date.parse(stats.publishedAt) < earliest
          || stats.publishedAt >= publishedAt || stats.updatedAt !== metadata.updatedAt
          || stats.compilationDurationMs !== metadata.compilationDurationMs
          || stats.peakMemoryBytes !== metadata.peakMemoryBytes
          || !isDeepStrictEqual(stats.globalStatistics, metadata.globalStatistics)
          || !isDeepStrictEqual(reportProfiles, metadata.profiles)
          || !isDeepStrictEqual(stats.sources, metadata.sources)) continue;
      if ([...Object.values(metadata.profiles)].some((p) => files.get(`lists/${p.filename}`) !== p.outputBytes
          || !sums.split('\n').includes(`${p.sha256}  ${p.filename}`))) continue;
      const compiler = (await git(release, 'show', '-s', '--format=%B', commit))
        .match(/^Compiler source: ([a-f0-9]{40})$/m)?.[1];
      if (compiler !== stats.sourceCommit) continue;
      const size = [...files].filter(([file]) => file.startsWith('sources/')).reduce((total, [, size]) => total + size, 0);
      const record = publicationRecord(stats, size || null);
      if (validRecord(record) && (!records.length || key(records.at(-1)) < key(record))) records.push(record);
    } catch (error) {
      if (!(error instanceof SyntaxError || error instanceof TypeError)) throw error;
      // Leave malformed historical reports out of the verified backfill.
    }
  }
  return records;
}
