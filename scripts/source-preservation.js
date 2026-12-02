import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, lstat, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';
import { isDeepStrictEqual, promisify } from 'node:util';
import { downloadSource } from './download-source.js';
import { canonicalLicense, licenseDocumentPath, requiredReview, sourceLicenses, supportedSourceLicense } from './source-licenses.js';
import { publicFeedFetch } from './standalone.js';

const exec = promisify(execFile);
const require = createRequire(import.meta.url);
const sha256 = /^[a-f0-9]{64}$/;
const commit = /^[a-f0-9]{40}$/;
const configFiles = [
  'config/profiles.json', 'config/sources.json', 'config/production.json',
  'config/source-preservation.json', 'package.json', 'package-lock.json',
];
const safePath = (path) => typeof path === 'string'
  && path.split('/').every((part) => /^[\w.-]+$/.test(part) && part !== '.' && part !== '..');

export async function hashFile(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

export async function sourceRevision(root) {
  const { stdout } = await exec('git', ['rev-parse', 'HEAD'], { cwd: root });
  return stdout.trim();
}

export async function stageSourceConfiguration(root, directory, localPaths) {
  const files = [...new Set([...configFiles, ...localPaths])].sort();
  const configuration = {};
  const checkout = await realpath(root);
  for (const file of files) {
    if (!safePath(file)) throw new Error(`Invalid preservation input path: ${file}`);
    const destination = join(directory, 'configuration', file);
    await mkdir(dirname(destination), { recursive: true });
    const input = new URL(file, root);
    if (!(await lstat(input)).isFile() || !(await realpath(input)).startsWith(checkout + sep)) {
      throw new Error(`Source preservation input must be a regular checkout file: ${file}`);
    }
    await copyFile(input, destination);
    configuration[file] = await hashFile(destination);
  }
  return configuration;
}

async function resolveRevision(rule) {
  const { stdout } = await exec('git', ['ls-remote', '--exit-code', rule.git, rule.ref], {
    timeout: 10000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
  return stdout.split(/\s/)[0];
}

export async function preserveSources({
  root, directory, configuration, downloads, sources, transport, log,
  resolve = resolveRevision,
}) {
  const policyPath = join(directory, 'configuration/config/source-preservation.json');
  const { upstreams } = JSON.parse(await readFile(policyPath, 'utf8'));
  const license = join(directory, 'GPL-3.0.txt');
  await copyFile(new URL('LICENSE', root), license);
  const licenseSha256 = await hashFile(license);
  await mkdir(join(directory, 'inputs'));
  const upstreamInputs = {};
  const revisions = new Map();
  const evidence = new Map();
  const licenseDocuments = new Map([['GPL-3.0', licenseSha256]]);

  for (const [id, source] of Object.entries(sources)) {
    if (!source.source.startsWith('https://')) continue;
    const approval = upstreams.find((rule) => (Object.hasOwn(rule.references ?? {}, source.source)
      || (rule.prefix && source.source.startsWith(rule.prefix)
        && /^[a-zA-Z0-9._-]+$/.test(source.source.slice(rule.prefix.length))))
      && (!source.standaloneKind || rule.allowStandalone === true)
      && supportedSourceLicense(rule.license) && source.license === rule.license
      && source.licenseUrl === rule.licenseUrl);
    if (!approval || !source.attribution?.trim()) {
      throw new Error(`Source preservation has no approved redistribution terms for ${id}`);
    }
    const review = requiredReview(source, approval);
    const archiveDocument = licenseDocumentPath(source.license);
    if (!licenseDocuments.has(source.license)) {
      const canonical = await canonicalLicense(source.license, root);
      await mkdir(join(directory, 'licenses'), { recursive: true });
      await writeFile(join(directory, archiveDocument), canonical.bytes);
      licenseDocuments.set(source.license, canonical.sha256);
    }
    if (approval.licenseSha256 !== licenseDocuments.get(source.license)) {
      throw new Error(`Source license checksum does not match the reviewed document for ${id}`);
    }
    const { raw, bytes } = downloads.get(source.source);
    // GitHub rejects Git blobs over 100 MiB. Keep every archived input below that limit.
    if (bytes >= 100 * 1024 * 1024) throw new Error(`Source archive exceeds GitHub's file size limit: ${id}`);
    if (!evidence.has(source.source)) {
      const digest = await hashFile(raw);
      const archive = `inputs/${digest}.txt`;
      await copyFile(raw, join(directory, archive));
      if (approval.git && !revisions.has(approval.git)) {
        revisions.set(approval.git, await Promise.resolve().then(() => resolve(approval)).catch(() => undefined));
      }
      const revision = revisions.get(approval.git);
      let immutableUrl = null;
      if (commit.test(revision) && (approval.references?.[source.source] || approval.immutablePrefix)) {
        const template = approval.references?.[source.source]
          ?? approval.immutablePrefix + source.source.slice(approval.prefix.length);
        const candidate = template.replace('{commit}', revision);
        const verification = join(directory, '.verify-input');
        try {
          await downloadSource(candidate, verification, {
            ...transport, attempts: 1, timeoutMs: 10000, log,
            ...(source.standaloneKind && { fetch: transport?.fetch ?? publicFeedFetch, allowRedirects: false }),
          });
          if (await hashFile(verification) === digest) immutableUrl = candidate;
        } catch {
          log(`Immutable source reference unavailable for ${id}; using archived input`);
        } finally {
          await rm(verification, { force: true });
        }
      }
      if (approval.requireImmutableMatch && !immutableUrl) {
        throw new Error(`No matching immutable upstream source verified for ${id}`);
      }
      evidence.set(source.source, { sha256: digest, bytes, archive, immutableUrl });
    }
    if (review?.sourceSha256 && review.sourceSha256 !== evidence.get(source.source).sha256) {
      throw new Error(`Approved source bytes changed for ${id}; redistribution must be reviewed again`);
    }
    upstreamInputs[id] = {
      url: source.source, attribution: source.attribution, license: source.license,
      licenseUrl: source.licenseUrl, ...evidence.get(source.source),
      ...(review && { licenseDocument: archiveDocument, licenseReview: review }),
    };
  }
  const manifest = {
    schemaVersion: Object.values(upstreamInputs).some((input) => input.licenseReview) ? 2 : 1,
    sourceCommit: await sourceRevision(root),
    compilerVersion: require('@adguard/hostlist-compiler/package.json').version,
    nodeVersion: process.version,
    configuration,
    licenseSha256,
    upstreamInputs,
  };
  if (!commit.test(manifest.sourceCommit)) throw new Error('Invalid Unified-DNS source commit');
  const manifestPath = join(directory, 'manifest.json');
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return hashFile(manifestPath);
}

async function archiveFiles(directory, root = directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await archiveFiles(path, root));
    else if (entry.isFile()) files.push(relative(root, path));
    else throw new Error(`Invalid source archive entry: ${entry.name}`);
  }
  return files;
}

export async function verifySourceArchive(directory, metadata) {
  if (!sha256.test(metadata.sourceManifestSha256) || !(await lstat(directory)).isDirectory()) {
    throw new Error('Missing required source archive or manifest checksum');
  }
  const actual = await archiveFiles(directory);
  const manifestPath = join(directory, 'manifest.json');
  if (!actual.includes('manifest.json') || await hashFile(manifestPath) !== metadata.sourceManifestSha256) {
    throw new Error('Source manifest checksum mismatch');
  }
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const upstreams = Object.entries(metadata.sources).filter(([, source]) => source.source.startsWith('https://'));
  const localPaths = Object.values(metadata.sources).map((source) => source.source).filter((url) => !url.startsWith('https://'));
  if (![1, 2].includes(manifest.schemaVersion) || !commit.test(manifest.sourceCommit)
      || !/^\d+\.\d+\.\d+$/.test(manifest.compilerVersion)
      || ![...configFiles, ...localPaths, ...metadata.exclusionsSources,
        ...Object.values(metadata.profiles).map(({ sourcesFile }) => sourcesFile).filter(Boolean)]
        .every((file) => Object.hasOwn(manifest.configuration, file))
      || Object.keys(manifest.upstreamInputs).length !== upstreams.length) {
    throw new Error('Invalid source preservation manifest');
  }
  const expected = new Map([['GPL-3.0.txt', manifest.licenseSha256]]);
  for (const [file, digest] of Object.entries(manifest.configuration)) {
    if (!safePath(file)) throw new Error('Invalid archived configuration path');
    expected.set(`configuration/${file}`, digest);
  }
  for (const [id, source] of upstreams) {
    const input = manifest.upstreamInputs[id];
    if (!input || input.url !== source.source || input.attribution !== source.attribution
        || input.license !== source.license || input.licenseUrl !== source.licenseUrl
        || input.bytes !== source.bytes || !sha256.test(input.sha256)
        || input.archive !== `inputs/${input.sha256}.txt`) {
      throw new Error(`Invalid archived input metadata: ${id}`);
    }
    if (source.licenseReview) {
      const { documentSha256, evidenceUrl, sourceSha256 } = source.licenseReview;
      requiredReview(source, { licenseSha256: documentSha256, evidenceUrl, sourceSha256 });
      const path = licenseDocumentPath(source.license);
      const policyDigest = source.license === 'GPL-3.0' ? manifest.licenseSha256 : sourceLicenses[source.license].sha256;
      if (manifest.schemaVersion !== 2 || input.licenseDocument !== path
          || !isDeepStrictEqual(input.licenseReview, source.licenseReview)
          || documentSha256 !== policyDigest || (sourceSha256 && sourceSha256 !== input.sha256)) {
        throw new Error(`Invalid archived license review: ${id}`);
      }
      expected.set(path, documentSha256);
    } else if (source.license !== 'GPL-3.0' || input.licenseReview || input.licenseDocument) {
      throw new Error(`Missing or unexpected archived license review: ${id}`);
    }
    expected.set(input.archive, input.sha256);
  }
  if (actual.length !== expected.size + 1) throw new Error('Unexpected or missing source archive files');
  for (const [file, digest] of expected) {
    if (!actual.includes(file) || !sha256.test(digest) || await hashFile(join(directory, file)) !== digest) {
      throw new Error(`Missing or corrupt source archive file: ${file}`);
    }
  }
  return manifest;
}
