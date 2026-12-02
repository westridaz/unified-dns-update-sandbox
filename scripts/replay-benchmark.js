import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [snapshotArg, checkoutArg] = process.argv.slice(2);
if (!snapshotArg || !checkoutArg || process.argv.length !== 4) {
  throw new Error('Usage: node scripts/replay-benchmark.js <archived-production-tree> <disposable-checkout>');
}

const snapshot = resolve(snapshotArg);
const checkout = resolve(checkoutArg);
const checkoutModule = (file) => import(pathToFileURL(join(checkout, 'scripts', file)));
const { buildProduction } = await checkoutModule('production.js');
const { verifySnapshot } = await checkoutModule('release.js');
const { verifySourceArchive } = await checkoutModule('source-preservation.js');
const baseline = await verifySnapshot(join(snapshot, 'lists'));
const sourceDirectory = join(snapshot, 'sources');
const manifest = await verifySourceArchive(sourceDirectory, baseline);
const files = new Map();
const revisions = new Map();
for (const input of Object.values(manifest.upstreamInputs)) {
  const file = join(sourceDirectory, input.archive);
  files.set(input.url, file);
  if (!input.immutableUrl) continue;
  files.set(input.immutableUrl, file);
  const immutable = new URL(input.immutableUrl);
  const [, owner, repo, revision] = immutable.pathname.split('/');
  if (immutable.hostname === 'raw.githubusercontent.com' && /^[a-f0-9]{40}$/.test(revision)) {
    const publisher = `https://github.com/${owner}/${repo}`;
    assert.equal(revisions.get(publisher) ?? revision, revision, 'Mixed immutable revisions for one publisher');
    revisions.set(publisher, revision);
  }
}

// Freeze list header dates so that the complete list files can be compared.
const SystemDate = Date;
globalThis.Date = class extends SystemDate {
  constructor(...args) {
    super(...(args.length ? args : [baseline.updatedAt]));
  }
};

let result;
try {
  result = await buildProduction({
    baseline,
    measurePeakMemory: true,
    preservation: { resolve: ({ git }) => revisions.get(git?.replace(/\.git$/, '')) },
    transport: {
      async fetch(url) {
        const file = files.get(String(url));
        if (!file) throw new Error('Replay delivery requires a verified archived input');
        return new Response(await readFile(file), { headers: { 'content-type': 'text/plain' } });
      },
    },
  });
} finally {
  globalThis.Date = SystemDate;
}

const output = join(checkout, 'production/lists');
await verifySnapshot(output, { stagedArchive: true });
await verifySourceArchive(join(output, 'sources'), result);
console.log(JSON.stringify({
  durationMs: result.compilationDurationMs,
  peakMemoryBytes: result.peakMemoryBytes,
  profiles: Object.fromEntries(Object.entries(result.profiles)
    .map(([id, { blockingRules, exceptionRules, outputBytes, sha256 }]) =>
      [id, { blockingRules, exceptionRules, outputBytes, sha256 }])),
}));
