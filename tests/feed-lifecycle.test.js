import assert from 'node:assert/strict';
import test from 'node:test';
import { applyLifecycleProposal, compareNormalizedRules, selectStandalone, standaloneInventory } from '../scripts/feed-lifecycle.js';
import { createFeedProposal } from '../scripts/feed-proposal.js';
import { registrationReceipt, reviewedReceipt } from '../scripts/feed-receipt.js';
import { sourceLicenses } from '../scripts/source-licenses.js';

import { standaloneFixture } from './fixtures/standalone-registration.js';

test('inspection distinguishes current registration from verified published metadata without network access', async (t) => {
  const { json } = await standaloneFixture(t);
  const sources = await json('config/sources.json');
  const inventory = standaloneInventory(sources, null);
  assert.equal(inventory.length, 1);
  const { id, url } = inventory[0];
  const target = selectStandalone(sources, url);
  assert.equal(target.id, id);
  assert.equal(selectStandalone(sources, id).entry.source, url);
  assert.equal(inventory[0].publicationStatus, 'unverified');
  assert.equal(inventory[0].upstreamMatchesReviewed, null);
  assert.throws(() => selectStandalone(sources, 'missing-standalone'), /Unknown source ID/);
  assert.throws(() => selectStandalone(sources, 'https://unknown.example.org/feed'), /Unknown source ID/);
  assert.throws(() => selectStandalone(sources, 'hagezi-light'), /Built-in providers/);
  assert.throws(() => selectStandalone(sources, 'https://big.oisd.nl/'), /Built-in providers/);
  const snapshot = { manifest: { upstreamInputs: { [id]: {
    url, license: target.entry.license, licenseUrl: target.entry.licenseUrl,
    attribution: target.entry.attribution, licenseReview: target.entry.licenseReview, sha256: 'a'.repeat(64),
  } } }, metadata: { sources: { [id]: { validRules: 163 } } } };
  const [published] = standaloneInventory(sources, snapshot);
  assert.equal(published.publishedRuleCount, 163);
  assert.equal(published.publicationStatus, 'published');
  assert.equal(published.reviewedSha256, null);
  const changed = { ...sources, [id]: { ...target.entry, attribution: 'Different' } };
  assert.equal(standaloneInventory(changed, snapshot)[0].publicationStatus, 'different reviewed configuration');
});

test('removal preserves shared preservation references and unrelated inputs', async (t) => {
  const { root, read, json, write } = await standaloneFixture(t);
  const sources = await json('config/sources.json');
  const [{ id, url }] = standaloneInventory(sources, null);
  const target = selectStandalone(sources, id);
  const sharedUrl = 'https://other.example.org/hosts';
  const policy = await json('config/source-preservation.json');
  const record = policy.upstreams.find((entry) => Object.hasOwn(entry.references ?? {}, url));
  record.references[sharedUrl] = null;
  await write('config/source-preservation.json', policy);
  const local = await read('custom/blocklist.txt');
  const exclusions = await read('custom/exclusions.txt');
  await applyLifecycleProposal({ operation: 'remove', target }, root);
  assert.equal((await json('config/sources.json'))[id], undefined);
  const after = await json('config/source-preservation.json');
  assert.deepEqual(after.upstreams.find((entry) => Object.hasOwn(entry.references ?? {}, sharedUrl)).references, { [sharedUrl]: null });
  assert(!(await read('custom/blocklist-sources.txt')).split('\n').includes(url));
  assert.equal(await read('custom/blocklist.txt'), local);
  assert.equal(await read('custom/exclusions.txt'), exclusions);
  await assert.rejects(applyLifecycleProposal({ operation: 'remove', target }, root), /Unknown source ID/);
});

test('reviewed update preserves the source ID, pins replacement bytes and rejects stale or no-op proposals', async (t) => {
  const { root, json, read } = await standaloneFixture(t);
  const sources = await json('config/sources.json');
  const [{ id }] = standaloneInventory(sources, null);
  const target = selectStandalone(sources, id);
  const license = 'CC-BY-3.0';
  const sourceSha256 = '1'.repeat(64);
  const receipt = {
    id, kind: 'blocklist', name: 'Updated fixture', description: 'Fixture',
    url: 'https://raw.githubusercontent.com/publisher/project/abcdefabcdefabcdefabcdefabcdefabcdefabcd/hosts.txt',
    homepage: 'https://github.com/publisher/project', license, licenseUrl: sourceLicenses[license].url,
    evidenceUrl: 'https://publisher.example.org/approval', attribution: 'Updated credit', sourceSha256,
  };
  await assert.rejects(createFeedProposal(receipt, false), /Explicit redistribution approval/);
  const replacement = await createFeedProposal(receipt, true);
  await applyLifecycleProposal({ operation: 'update', target, replacement }, root);
  const updated = selectStandalone(await json('config/sources.json'), id);
  assert.equal(updated.entry.source, receipt.url);
  assert.equal(updated.entry.licenseReview.sourceSha256, sourceSha256);
  assert.equal(updated.entry.attribution, 'Updated credit');
  assert(!(await read('custom/blocklist-sources.txt')).includes(target.entry.source));
  await assert.rejects(applyLifecycleProposal({ operation: 'update', target, replacement }, root), /changed since review/);
  await assert.rejects(applyLifecycleProposal({ operation: 'update', target: updated, replacement }, root), /no changes/);
  assert.deepEqual(compareNormalizedRules(new Set(['|old.example^', '|same.example^']),
    new Set(['|new.example^', '|same.example^'])), { added: 1, removed: 1 });
});

test('a same-URL review permits only the selected source and binds comparison identity', () => {
  const report = { sourceUrl: 'https://publisher.example.org/hosts', subscription: 'blocklist',
    sha256: 'a'.repeat(64), registeredSourceIds: ['external'], downloadStatus: 'downloaded',
    compatible: true, preservationLimitsMet: true, overlap: {}, licensing: { declaredLicenses: ['CC-BY-3.0'] },
    lifecycleTarget: { id: 'external', publishedSha256: 'b'.repeat(64) } };
  const receipt = registrationReceipt(report);
  const env = {
    APPROVE_REDISTRIBUTION: 'true', ANALYSIS_RECEIPT: receipt.digest,
    SOURCE_ATTRIBUTION: 'Reviewed', PUBLISHER_NAME: 'Maintainer', PUBLISHER_HOMEPAGE: 'https://publisher.example.org/',
  };
  assert.throws(() => reviewedReceipt(report, receipt, env), /already registered/);
  assert.equal(reviewedReceipt(report, receipt, env, 'external').license, 'CC-BY-3.0');
  assert.throws(() => reviewedReceipt(report, receipt, { ...env, APPROVE_REDISTRIBUTION: 'false' }, 'external'), /approval/);
  assert.throws(() => reviewedReceipt(report, registrationReceipt({ ...report,
    lifecycleTarget: { ...report.lifecycleTarget, publishedSha256: 'c'.repeat(64) } }), env, 'external'), /receipt does not match/);
});
