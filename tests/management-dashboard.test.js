import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { managementConfiguration } from '../website/management-config.mjs';
import { publishedMatches, publishedProfile, readConfiguration, readProduction, ruleDetails, safePublicLink,
  selectRules, sha256, sourceInventory } from '../website/public/management-data.js';

import { standaloneFixture, standaloneFixtureId } from './fixtures/standalone-registration.js';

const bytes = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value));
const pin = 'a'.repeat(64);
const url = 'https://publisher.example.org/hosts';
const feed = { name: 'Publisher', url, kind: 'blocklist', license: 'CC-BY-3.0', licenseUrl: 'https://publisher.example.org/terms',
  attribution: 'Credits', review: { sourceSha256: pin } };
const source = { name: feed.name, source: url, standaloneKind: 'blocklist', license: feed.license,
  licenseUrl: feed.licenseUrl, attribution: feed.attribution, licenseReview: feed.review, validRules: 2, sourceFormat: 'hosts' };

async function productionFixture() {
  const blocklist = bytes('! Header\n|same.example^\n|upstream-only.example^\n');
  const archive = bytes({ schemaVersion: 2, configuration: {}, upstreamInputs: {
    publisher: { url, license: source.license, licenseUrl: source.licenseUrl, attribution: source.attribution, sha256: pin },
  } });
  const metadata = bytes({ schemaVersion: 1, sourceManifestSha256: await sha256(archive),
    profiles: { blocklist: { filename: 'blocklist.txt', kind: 'blocklist',
      blockingRules: 2, exceptionRules: 0, outputBytes: blocklist.length, sha256: await sha256(blocklist) },
    allowlist: { filename: 'allowlist.txt', kind: 'allowlist', blockingRules: 0, exceptionRules: 0 } },
    sources: { publisher: source },
  });
  const files = new Map([
    ['lists/checksums.sha256', bytes(`${await sha256(metadata)}  metadata.json\n`)],
    ['lists/metadata.json', metadata], ['sources/manifest.json', archive], ['lists/blocklist.txt', blocklist],
  ]);
  const fetchData = async (path) => {
    if (!files.has(path)) throw new Error('Unavailable');
    return files.get(path);
  };
  return { files, fetchData };
}

test('site configuration uses normalized local input and active standalone registrations', async (t) => {
  const { directory, root } = await standaloneFixture(t);
  const body = '! Comment\nEXACT.example\n|exact.example^\n||tree.example^\n/^other\\.example$/\n';
  await writeFile(join(directory, 'custom', 'blocklist.txt'), body);
  const config = readConfiguration(bytes(await managementConfiguration(root, 'b'.repeat(40))));
  assert.equal(config.profiles.blocklist.sha256, await sha256(bytes(body)));
  assert.deepEqual(new Set(config.profiles.blocklist.rules), new Set(['/^other\\.example$/', '|exact.example^', '||tree.example^']));
  assert.deepEqual(config.profiles.allowlist.rules, []);
  assert(config.feeds[standaloneFixtureId]);
  assert.equal(config.feeds['hagezi-light'], undefined);
  assert.throws(() => readConfiguration(bytes({ ...config, feeds: [] })), /Invalid management configuration/);
});

test('rule views preserve scope and polarity and support sorted searches', () => {
  const rows = ['@@||tree.example^$dnstype=A', '|exact.example^', '||*.wild.example^', '/^other\\.example$/'].map(ruleDetails);
  assert.deepEqual(rows.map(({ scope, polarity }) => [scope, polarity]),
    [['Domain and subdomains (scoped)', 'Exception'], ['Exact host', 'Blocking'], ['Wildcard', 'Blocking'], ['Regex', 'Blocking']]);
  assert.equal(rows[3].pattern, '/^other\\.example$/');
  assert.deepEqual(selectRules(rows, 'EXCEPTION', 'pattern').map(({ pattern }) => pattern), ['tree.example']);
  assert.deepEqual(selectRules(rows, '', 'scope').map(({ scope }) => scope),
    ['Domain and subdomains (scoped)', 'Exact host', 'Regex', 'Wildcard']);
  assert.deepEqual(selectRules(rows, 'not found', 'rule'), []);
});

test('production counts and rule membership require verified checksums', async () => {
  const { files, fetchData } = await productionFixture();
  const production = await readProduction(fetchData);
  assert.equal(publishedProfile(production, 'allowlist').exceptionRules, 0);
  assert.deepEqual(await publishedMatches(fetchData, production, 'blocklist', ['|same.example^', '|pending.example^']),
    new Set(['|same.example^']));
  files.set('lists/blocklist.txt', bytes('|pending.example^\n'));
  await assert.rejects(publishedMatches(fetchData, production, 'blocklist', ['|pending.example^']), /Checksum mismatch/);
  files.delete('sources/manifest.json');
  assert.equal((await readProduction(fetchData)).archive, undefined);
  files.set('lists/metadata.json', bytes('{}'));
  await assert.rejects(readProduction(fetchData), /Checksum mismatch/);
  files.delete('lists/checksums.sha256');
  await assert.rejects(readProduction(fetchData), /Unavailable/);
});

test('source inventory distinguishes new, updated, removed, and legacy registrations', async () => {
  const { fetchData } = await productionFixture();
  const production = await readProduction(fetchData);
  const inventory = sourceInventory({ feeds: { publisher: feed, pending: { ...feed, review: undefined } } }, production);
  assert.equal(inventory[0].publicationStatus, 'Pending publication');
  assert.equal(inventory[0].publishedRules, undefined);
  assert.equal(inventory[0].approval, 'Legacy approval');
  assert.equal(inventory[1].publicationStatus, 'Verified published');
  assert.equal(inventory[1].approval, 'Checksum-pinned');
  assert.equal(inventory[1].publishedSha256, pin);
  assert.equal(inventory[1].format, 'hosts');
  assert.equal(sourceInventory({ feeds: { publisher: { ...feed, review: { sourceSha256: 'b'.repeat(64) } } } }, production)[0].publicationStatus, 'Update pending');
  assert.equal(sourceInventory({ feeds: {} }, production)[0].publicationStatus, 'Still published');
  assert.equal(sourceInventory(undefined, production)[0].configurationStatus, 'Unavailable');
  const [unverified] = sourceInventory({ feeds: { publisher: feed } }, { ...production, archive: undefined });
  assert.equal(unverified.publicationStatus, 'Archive verification unavailable');
  assert.equal(unverified.publishedRules, undefined);
  assert.equal(unverified.format, undefined);
});

test('unsafe source and homepage URLs are kept out of links', () => {
  for (const value of ['javascript:alert(1)', '//evil.example.org', 'data:text/html,test', 'https://user:pass@evil.example.org/',
    'https://evil.example.org:8080', null, { toString() { throw new Error('Must not coerce metadata'); } }]) {
    assert.equal(safePublicLink(value), null);
  }
  assert.equal(safePublicLink('https://publisher.example.org/terms'), 'https://publisher.example.org/terms');
});
