import { createReadStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { isDeepStrictEqual } from 'node:util';
import { analyzeExternalSource } from './external-source-analysis.js';
import { loadConfiguration, repositoryRoot } from './configuration.js';
import { verifySnapshot } from './release.js';
import { verifySourceArchive } from './source-preservation.js';

const isStandalone = (entry) => ['blocklist', 'allowlist'].includes(entry?.standaloneKind)
  && entry.source.startsWith('https://');

export function selectStandalone(sources, selector) {
  const matches = Object.entries(sources).filter(([id, entry]) => id === selector || entry.source === selector);
  if (!matches.length) throw new Error('Unknown source ID or exact registered URL.');
  const standalone = matches.filter(([, entry]) => isStandalone(entry));
  if (standalone.length !== 1) throw new Error('Select one registered standalone feed. Built-in providers and local sources cannot be managed here.');
  return { id: standalone[0][0], entry: standalone[0][1] };
}

export async function publishedSources(lists) {
  if (!lists) return null;
  try {
    const metadata = await verifySnapshot(lists);
    const directory = join(dirname(lists), 'sources');
    const manifest = await verifySourceArchive(directory, metadata);
    return { metadata, manifest, directory };
  } catch {
    return null;
  }
}

export function standaloneInventory(sources, snapshot) {
  return Object.entries(sources).filter(([, entry]) => isStandalone(entry)).map(([id, entry]) => {
    const published = snapshot?.manifest.upstreamInputs[id];
    const reviewedSha256 = entry.licenseReview?.sourceSha256 ?? null;
    return {
      id, name: entry.name, url: entry.source, subscription: entry.standaloneKind,
      license: entry.license, attribution: entry.attribution, reviewedSha256,
      publishedSha256: published?.sha256 ?? null,
      publishedUrl: published?.url ?? null,
      publishedRuleCount: snapshot?.metadata.sources[id]?.validRules ?? null,
      registrationStatus: entry.enabled ? 'registered' : 'disabled',
      publicationStatus: !snapshot ? 'unverified' : !published ? 'not published'
        : published.url === entry.source && published.license === entry.license
          && published.licenseUrl === entry.licenseUrl && published.attribution === entry.attribution
          && isDeepStrictEqual(published.licenseReview, entry.licenseReview)
          && (!reviewedSha256 || published.sha256 === reviewedSha256)
          ? 'published' : 'different reviewed configuration',
      upstreamMatchesReviewed: null,
    };
  });
}

export async function archivedAnalysis(snapshot, target, lists, onRules) {
  const input = snapshot?.manifest.upstreamInputs[target.id];
  if (!input) return null;
  const report = await analyzeExternalSource({
    url: input.url, kind: target.entry.standaloneKind, productionDirectory: lists, onRules,
    transport: { fetch: async () => new Response(Readable.toWeb(createReadStream(join(snapshot.directory, input.archive)))) },
  });
  return { sha256: input.sha256, rules: report.rules, format: report.format,
    license: input.license, declaredLicenses: report.licensing?.declaredLicenses,
    attribution: input.attribution, licenseReview: input.licenseReview, noticesSha256: report.noticesSha256,
    publisherMetadata: report.publisherMetadata, overlap: report.overlap };
}

export function compareNormalizedRules(previous, proposed) {
  if (!previous || !proposed) return null;
  const count = (left, right) => {
    let count = 0;
    for (const rule of left) if (!right.has(rule)) count += 1;
    return count;
  };
  return { added: count(proposed, previous), removed: count(previous, proposed) };
}

export async function applyLifecycleProposal({ operation, target, replacement }, root = repositoryRoot) {
  if (!['remove', 'update'].includes(operation)) throw new Error('Unknown lifecycle operation.');
  if (Boolean(replacement) !== (operation === 'update')) throw new Error('Invalid lifecycle replacement.');
  const sourcesFile = new URL('config/sources.json', root);
  const policyFile = new URL('config/source-preservation.json', root);
  const sources = JSON.parse(await readFile(sourcesFile, 'utf8'));
  const current = selectStandalone(sources, target.id);
  if (!isDeepStrictEqual(current, target)) throw new Error('Registered source changed since review.');
  const policy = JSON.parse(await readFile(policyFile, 'utf8'));
  const sourceFile = `custom/${current.entry.standaloneKind}-sources.txt`;
  const input = new URL(sourceFile, root);
  const text = await readFile(input, 'utf8');
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  if (lines.filter((line) => line.trim() === current.entry.source).length !== 1) {
    throw new Error('Expected exactly one registered feed URL in the subscription.');
  }
  const oldReference = current.entry.source;
  const shared = Object.entries(sources).some(([id, entry]) => id !== current.id && entry.source === oldReference);
  const originalApproval = policy.upstreams.find((entry) => entry.allowStandalone === true
    && Object.hasOwn(entry.references ?? {}, oldReference));
  if (!shared) {
    policy.upstreams = policy.upstreams.flatMap((entry) => {
      if (entry !== originalApproval) return [entry];
      const references = { ...entry.references };
      delete references[oldReference];
      return Object.keys(references).length || entry.prefix ? [{ ...entry, references }] : [];
    });
  }
  let nextUrl = '';
  if (replacement) {
    const { registry, preservation, sourceLine } = replacement;
    const updated = registry?.[current.id];
    if (!isStandalone(updated) || Object.keys(registry).length !== 1
        || updated.standaloneKind !== current.entry.standaloneKind || updated.source !== sourceLine
        || replacement.sourceFile !== sourceFile || preservation.allowStandalone !== true
        || Object.keys(preservation.references).length !== 1 || preservation.references[sourceLine] !== null
        || !/^[a-f0-9]{64}$/.test(preservation.sourceSha256)) throw new Error('Invalid reviewed update proposal.');
    if (Object.entries(sources).some(([id, entry]) => id !== current.id && entry.source === sourceLine)
        || (sourceLine !== oldReference && lines.some((line) => line.trim() === sourceLine))
        || policy.upstreams.some((entry) => Object.hasOwn(entry.references ?? {}, sourceLine))) {
      throw new Error('Replacement URL is already registered.');
    }
    if (isDeepStrictEqual(current.entry, updated) && isDeepStrictEqual(originalApproval, preservation)) {
      throw new Error('The reviewed update would make no changes.');
    }
    nextUrl = sourceLine;
    sources[current.id] = updated;
    policy.upstreams.push(preservation);
  } else {
    delete sources[current.id];
  }

  const nextText = lines.map((line) => {
    if (line.trim() !== oldReference) return line;
    return nextUrl ? line.replace(oldReference, nextUrl) : '';
  }).join('');
  await writeFile(sourcesFile, `${JSON.stringify(sources, null, 2)}\n`);
  await writeFile(policyFile, `${JSON.stringify(policy, null, 2)}\n`);
  await writeFile(input, nextText);
  await loadConfiguration(root);
  return current.entry.standaloneKind;
}
