import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { appendFile, copyFile, cp, lstat, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual, promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import { validGlobalStatistics } from './global-statistics.js';
import { loadConfiguration } from './configuration.js';
import { loadProductionPolicy, minimumBlockingRules } from './production.js';
import { productionProfileIds } from './resolve-profile.js';
import { appendPublication, archiveSize, backfillHistory, publicationRecord, readHistory, writeHistory } from './history.js';
import { isComment, textLines } from './filter-format.js';
import { verifyAttribution } from './standalone-attribution.js';
import { hashFile, verifySourceArchive } from './source-preservation.js';
import { productionStatistics, statisticsMarkdown, statisticsSchemaVersion } from './statistics.js';

const exec = promisify(execFile);
const branch = 'refs/heads/production';
const upstreamBuildStamp = /^! Upstream: ! (?:Last modified: \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2} UTC|Version: \d{4}\.\d{4}\.\d{4}\.\d+)$/;
const statisticsFiles = ['statistics.json', 'STATISTICS.md'];
const releaseDocs = {
  'README.md': 'docs/release-readme.md',
  'LICENSE': 'LICENSE',
  'ATTRIBUTION.md': 'docs/upstream-sources.md',
};

async function git(cwd, ...args) {
  const { stdout } = await exec('git', args, { cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  return stdout.trim();
}

async function optionalReleaseEntry(path) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return undefined;
  }
}

export async function verifySnapshot(directory, { stagedArchive = false } = {}) {
  const entries = (await readdir(directory, { withFileTypes: true }))
    .filter((entry) => !stagedArchive || !['sources', 'attribution'].includes(entry.name) || !entry.isDirectory());
  if (!entries.some((entry) => entry.name === 'metadata.json' && entry.isFile())) {
    throw new Error('Missing regular production metadata file');
  }
  const metadata = JSON.parse(await readFile(join(directory, 'metadata.json'), 'utf8'));
  const ids = Object.keys(metadata.profiles ?? {});
  const drop = metadata.policy?.maxBlockingRuleDropFraction;
  if (metadata.schemaVersion !== 1 || !ids.length || ids.some((id) => !/^[a-z][a-z0-9-]*$/.test(id))
      || !Number.isFinite(drop) || drop < 0 || drop > 1) {
    throw new Error('Invalid production metadata schema or profile set');
  }
  const filenames = ids.map((id) => metadata.profiles[id]?.kind === id && ['blocklist', 'allowlist'].includes(id)
    ? `${id}.txt` : `unified-${id}.txt`);
  const manifestEntries = [...filenames, 'metadata.json'];
  const snapshotFiles = [...manifestEntries, 'checksums.sha256'];
  if (entries.length !== snapshotFiles.length
      || entries.some((entry) => !entry.isFile() || !snapshotFiles.includes(entry.name))) {
    throw new Error('Unexpected files for the production profile set');
  }
  const lines = (await readFile(join(directory, 'checksums.sha256'), 'utf8')).trimEnd().split('\n');
  const hashes = new Map();
  for (const line of lines) {
    const match = /^([a-f0-9]{64})  ([a-z0-9.-]+)$/.exec(line);
    if (!match || !manifestEntries.includes(match[2]) || hashes.has(match[2])) {
      throw new Error('Invalid checksum manifest');
    }
    hashes.set(match[2], match[1]);
  }
  if (hashes.size !== manifestEntries.length) throw new Error('Incomplete checksum manifest');
  for (const [file, hash] of hashes) {
    if (await hashFile(join(directory, file)) !== hash) throw new Error(`Checksum mismatch for ${file}`);
  }
  for (const [index, id] of ids.entries()) {
    const filename = filenames[index];
    const profile = metadata.profiles[id];
    if (profile?.filename !== filename || profile.sha256 !== hashes.get(filename)
        || !Number.isSafeInteger(profile.blockingRules) || profile.blockingRules < (profile.kind ? 0 : 1)
        || (profile.kind && (profile.kind !== id || filename !== `${id}.txt`
          || (profile.kind === 'allowlist' ? profile.blockingRules !== 0 : profile.exceptionRules !== 0)))
        || !Number.isSafeInteger(profile.exceptionRules) || profile.exceptionRules < 0
        || profile.outputRules !== profile.blockingRules + profile.exceptionRules
        || profile.outputBytes !== (await lstat(join(directory, filename))).size) {
      throw new Error(`Invalid production metadata for ${id}`);
    }
  }
  if (metadata.globalStatistics !== undefined && !validGlobalStatistics(metadata.globalStatistics, metadata.profiles)) {
    throw new Error('Invalid production global statistics');
  }
  await verifyAttribution(join(stagedArchive ? directory : dirname(directory), 'attribution'), metadata);
  return metadata;
}

export async function prepareRelease(source, release) {
  await mkdir(release);
  const remote = await git(source, 'remote', 'get-url', 'origin');
  await git(release, 'init', '--quiet');
  await git(release, 'remote', 'add', 'origin', remote);
  try {
    await git(release, 'ls-remote', '--exit-code', 'origin', branch);
  } catch (error) {
    if (error.code !== 2) throw error;
    return '';
  }
  await git(release, 'fetch', '--depth=1', 'origin', branch);
  await git(release, 'checkout', '--quiet', '--detach', 'FETCH_HEAD');
  const lists = join(release, 'lists');
  if (!(await lstat(lists)).isDirectory()) throw new Error('Previous release lists must be a directory');
  const metadata = await verifySnapshot(lists);
  if (metadata.sourceManifestSha256 !== undefined) await verifySourceArchive(join(release, 'sources'), metadata);
  await readHistory(release);
  return join(lists, 'metadata.json');
}

async function comparableList(file) {
  const hash = createHash('sha256');
  let header = true;
  let timestampSeen = false;
  for await (const line of textLines(createReadStream(file))) {
    if (line && !isComment(line)) header = false;
    if (header && !timestampSeen && line.startsWith('! Last updated: ')) {
      timestampSeen = true;
      continue;
    }
    if (header && upstreamBuildStamp.test(line)) continue;
    hash.update(line + '\n');
  }
  return hash.digest('hex');
}

export async function publishRelease(source, release) {
  const snapshot = await realpath(join(source, 'production', 'lists'));
  const metadata = await verifySnapshot(snapshot, { stagedArchive: true });
  const root = pathToFileURL(source + '/');
  const { profileConfig } = await loadConfiguration(root, { checkLocalFiles: false });
  const expected = productionProfileIds(profileConfig);
  if (Object.keys(metadata.profiles).length !== expected.length
      || expected.some((id) => !Object.hasOwn(metadata.profiles, id)
        || metadata.profiles[id].kind !== profileConfig.profiles[id].kind)) {
    throw new Error('Staged snapshot does not match the approved production profile set');
  }
  if (expected.some((id) => profileConfig.profiles[id].kind) && !metadata.attributionSha256) {
    throw new Error('Staged snapshot is missing standalone attribution');
  }
  const policy = await loadProductionPolicy(Object.keys(profileConfig.profiles), root, profileConfig.profiles);
  const docs = new Map();
  for (const [file, original] of Object.entries(releaseDocs)) {
    const content = await readFile(join(source, original));
    if (file !== 'README.md') {
      docs.set(file, content);
      continue;
    }
    const rows = expected.map((id) => {
      const { name, output } = profileConfig.profiles[id];
      return `| ${name} | [${output.split('/').at(-1)}](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/${output}) |`;
    });
    docs.set(file, content.toString('utf8').replace('<!-- PRODUCTION_SUBSCRIPTIONS -->', rows.join('\n')));
  }
  const sourceCommit = await git(source, 'rev-parse', 'HEAD');
  const stagedSources = join(snapshot, 'sources');
  const manifest = await verifySourceArchive(stagedSources, metadata);
  if (manifest.sourceCommit !== sourceCommit) throw new Error('Source archive was built from a different commit');
  const base = await git(release, 'rev-parse', '--verify', '--quiet', 'HEAD').catch((error) => {
    if (error.code !== 1) throw error;
    return '';
  });
  const lists = join(release, 'lists');
  const prior = base ? await verifySnapshot(lists) : undefined;
  const priorHistory = base ? await readHistory(release) : undefined;
  for (const [id, profile] of Object.entries(metadata.profiles)) {
    const minimum = minimumBlockingRules(policy, id, profile.kind ? 0 : prior?.profiles[id]?.blockingRules);
    if (profile.blockingRules < minimum) throw new Error(`Profile ${id}: blocking rule count below release minimum ${minimum}`);
  }
  let unchanged = false;
  if (base) {
    if (Object.keys(prior.profiles).some((id) => !Object.hasOwn(metadata.profiles, id))) {
      throw new Error('Publication would remove an existing production profile');
    }
    unchanged = prior.sourceManifestSha256 !== undefined
      && isDeepStrictEqual(prior.globalStatistics, metadata.globalStatistics)
      && JSON.stringify(prior.attributionSha256) === JSON.stringify(metadata.attributionSha256);
    if (unchanged) {
      // Publish newly measured formats once even when list bodies are unchanged.
      unchanged = Object.entries(metadata.sources).every(([id, source]) =>
        source.sourceFormat === prior.sources?.[id]?.sourceFormat);
    }
    if (unchanged) await verifySourceArchive(join(release, 'sources'), prior);
    for (const [id, profile] of Object.entries(metadata.profiles)) {
      if (!prior.profiles[id] || await comparableList(join(snapshot, profile.filename))
          !== await comparableList(join(lists, profile.filename))) unchanged = false;
    }
    for (const [file, content] of docs) {
      const path = join(release, file);
      const entry = await optionalReleaseEntry(path);
      if (entry && !entry.isFile()) throw new Error(`Previous release ${file} must be a regular file`);
      const existing = entry ? await hashFile(path) : '';
      if (createHash('sha256').update(content).digest('hex') !== existing) unchanged = false;
    }
    for (const file of statisticsFiles) {
      const entry = await optionalReleaseEntry(join(release, file));
      if (!entry?.isFile()) unchanged = false;
    }
    if (unchanged) {
      let currentStatistics;
      try {
        currentStatistics = JSON.parse(await readFile(join(release, 'statistics.json'), 'utf8'));
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
      if (currentStatistics?.schemaVersion === statisticsSchemaVersion
          && isDeepStrictEqual(currentStatistics.globalStatistics, metadata.globalStatistics)) {
        return 'Unchanged. The previous release and its metadata remain current.';
      }
    }
  }

  const snapshotFiles = [...Object.values(metadata.profiles).map(({ filename }) => filename), 'metadata.json', 'checksums.sha256'];
  await mkdir(lists, { recursive: true });
  for (const file of snapshotFiles) await copyFile(join(snapshot, file), join(lists, file));
  for (const [file, content] of docs) await writeFile(join(release, file), content);
  if (metadata.attributionSha256) {
    await rm(join(release, 'attribution'), { recursive: true, force: true });
    await cp(join(snapshot, 'attribution'), join(release, 'attribution'), {
      recursive: true, errorOnExist: true, force: false,
    });
  }
  await verifySnapshot(lists);
  const sourceArchive = join(release, 'sources');
  await rm(sourceArchive, { recursive: true, force: true });
  await cp(stagedSources, sourceArchive, { recursive: true, errorOnExist: true, force: false });
  await verifySourceArchive(sourceArchive, metadata);
  const statistics = productionStatistics(metadata, prior, {
    publishedAt: new Date().toISOString(), previousRelease: base || null, sourceCommit,
  });
  const records = priorHistory ?? await backfillHistory(release, base, statistics.publishedAt);
  const record = publicationRecord(statistics, await archiveSize(sourceArchive), profileConfig.profiles);
  for (const file of statisticsFiles) await rm(join(release, file), { force: true });
  statistics.historySha256 = await writeHistory(release, appendPublication(records, record));
  const reports = [`${JSON.stringify(statistics, null, 2)}\n`, statisticsMarkdown(statistics)];
  for (const [index, file] of statisticsFiles.entries()) {
    const path = join(release, file);
    await writeFile(path, reports[index], { flag: 'wx' });
  }
  await readHistory(release);
  await git(release, 'read-tree', '--empty');
  await git(release, '-c', 'core.autocrlf=false', 'add', '-f', '--',
    ...snapshotFiles.map((file) => `lists/${file}`), ...Object.keys(releaseDocs), ...statisticsFiles, 'sources', 'history', ...(metadata.attributionSha256 ? ['attribution'] : []));
  await git(release, '-c', 'user.name=github-actions[bot]', '-c',
    'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit',
    '-m', 'Publish Unified-DNS blocklists', '-m', `Compiler source: ${sourceCommit}`);
  // The new commit is a child of the prepared tip (or the initial root).
  // Require the remote tip to still match, including when creating the branch.
  await git(release, 'push', `--force-with-lease=${branch}:${base}`, 'origin', `HEAD:${branch}`);
  return `Published production commit ${await git(release, 'rev-parse', 'HEAD')}.`;
}

export async function summarizeSnapshot(directory, baseline) {
  const metadata = await verifySnapshot(directory, { stagedArchive: true });
  await verifySourceArchive(join(directory, 'sources'), metadata);
  return statisticsMarkdown(productionStatistics(metadata, baseline));
}

export async function writeSummary(message) {
  console.log(message);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${message}\n`);
}
