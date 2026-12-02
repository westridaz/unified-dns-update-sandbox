import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { analyzeExternalSource, classifyFeedLine } from '../scripts/external-source-analysis.js';
import { canonicalLicense, sourceLicenses } from '../scripts/source-licenses.js';
import { planCustomRules } from '../scripts/manage-custom-rules.js';
import { applyFeedProposal, assertNewFeed, createFeedProposal } from '../scripts/feed-proposal.js';
import { standaloneFixture, standaloneFixtureId } from './fixtures/standalone-registration.js';

const url = 'https://test-feed.example.org/filters.txt';
const run = (body, options = {}) => analyzeExternalSource({
  url, kind: 'blocklist', transport: { fetch: async () => new Response(body), retryDelayMs: 0 }, ...options,
});

test('rejects browser syntax before any DNS normalization', () => {
  for (const [line, type] of [
    ['example.com##.banner', 'cosmetic'],
    ['example.com#@#.banner', 'cosmetic'],
    ['example.com#$#.banner { display: none; }', 'cosmetic'],
    ['example.com#$#abort-on-property-read foo', 'scriptlet'],
    ['example.com##+js(noeval)', 'scriptlet'],
    ['||example.com^$script', 'scriptlet'],
    ['example.com#%#console.log("unsafe")', 'scriptlet'],
    ['@@||example.com^$document', 'browser'],
    ['||example.com/assets/file.js', 'path'],
    ['/^https?:\\/\\/example.com/', 'path'],
    ['!#include https://example.com/list', 'browser'],
    ['//not-a-dns-filter', 'path'],
  ]) assert.equal(classifyFeedLine(line, 'blocklist').type, type, line);
  assert.equal(classifyFeedLine('example.com', 'allowlist').rule, '@@|example.com^');
  assert.equal(classifyFeedLine('||example.com^', 'allowlist').rule, '||example.com^');
  assert.equal(classifyFeedLine('/^ads[0-9]+\\.example\\.com$/', 'blocklist').shape, 'regex');
  assert.equal(classifyFeedLine('||*.example.com^', 'blocklist').shape, 'wildcard');
});

test('mixed feeds get a checksum and mutually exclusive rule and notice counts', async () => {
  const body = [
    '[Adblock Plus 3.13]', '! License: GPL-3.0', '! Attribution: Publisher',
    'example.com', 'EXAMPLE.COM', '||domain.example.com^', '@@||allowed.example.com^',
    '||site.example.com/assets/file.js', 'example.com##.overlay', 'example.com#$#abort-on-property-read foo',
    '||example.com^$document', 'not a rule', '||com^', '', '',
  ].join('\n');
  const report = await run(body);
  assert.equal(report.sha256, createHash('sha256').update(body).digest('hex'));
  assert.equal(report.bytes, Buffer.byteLength(body));
  assert.equal(report.compatible, false);
  assert.deepEqual(report.rules, { lines: 14, blank: 1, comment: 3, blocking: 3, exceptions: 1,
    invalid: 2, browser: 1, cosmetic: 1, scriptlet: 1, path: 1, duplicates: 1, uniqueLiteralDomains: 3 });
  assert.equal(report.shapes.exactHost, 2);
  assert.equal(report.shapes.subdomain, 2);
  assert.deepEqual(report.licensing, { declaredLicenses: ['GPL-3.0'], attributionNotice: true, redistributionVerified: false, status: 'requires-review' });
  assert(!JSON.stringify(report).includes('abort-on-property-read'));
});

test('an approved-form DNS fixture reports exact and literal overlap with a verified publication', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'unified-feed-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const built = '! Header\n||example.com^\n||other.example.com^\n';
  const sha256 = (value) => createHash('sha256').update(value).digest('hex');
  const metadata = JSON.stringify({ schemaVersion: 1, policy: { maxBlockingRuleDropFraction: 0.2 }, profiles: {
    light: { filename: 'unified-light.txt', sha256: sha256(built), blockingRules: 2, exceptionRules: 0,
      outputRules: 2, outputBytes: Buffer.byteLength(built) },
  } });
  await Promise.all([
    writeFile(join(directory, 'unified-light.txt'), built),
    writeFile(join(directory, 'metadata.json'), metadata),
    writeFile(join(directory, 'checksums.sha256'), `${sha256(metadata)}  metadata.json\n${sha256(built)}  unified-light.txt\n`),
  ]);
  const report = await run('||example.com^\n|other.example.com^\n', {
    productionDirectory: directory, sources: { existing: { source: url } },
  });
  assert(report.compatible);
  assert.deepEqual(report.registeredSourceIds, ['existing']);
  assert.deepEqual(report.overlap, { light: { exactRules: 1, literalDomainNames: 2 } });
  const plan = await planCustomRules({
    input: '||example.com^\n|other.example.com^', local: '', subscription: 'blocklist',
    operation: 'add', matching: 'native-rules', productionDirectory: directory,
  });
  assert.deepEqual(plan.report.overlap, report.overlap);
  assert.match(report.recommendation, /already exists/);
});

test('download policy rejects malformed URLs, private addresses and redirects', async () => {
  for (const rejected of ['oops', 'http://example.com/dns.txt', 'https://10.0.0.1/list.txt',
    'https://user:password@example.org/dns.txt', 'https://example.com/list?secret=wrong', 'https://[::1]/']) {
    const report = await analyzeExternalSource({ url: rejected, kind: 'blocklist',
      transport: { fetch: async () => assert.fail('Unexpected fetch') } });
    assert.equal(report.downloadStatus, 'rejected');
    assert.equal(report.sourceUrl, undefined);
    assert.doesNotMatch(JSON.stringify(report), /password|secret=wrong/);
  }
  const redirect = await analyzeExternalSource({ url, kind: 'blocklist',
    transport: { fetch: async () => Response.redirect('https://127.0.0.1/') } });
  assert.equal(redirect.downloadStatus, 'failed');
  assert.match(redirect.reason, /redirects are not allowed/);
  assert.equal(redirect.attempts, 1);
});

test('registration fails closed for missing evidence, declined approval and duplicate configuration', async () => {
  const receipt = { id: 'external-test', kind: 'blocklist', name: 'Publisher', description: 'Fixture',
    url, homepage: 'https://example.org/', attribution: 'Publisher', license: 'GPL-3.0',
    licenseUrl: 'https://example.org/license.txt', licenseFile: new URL('../LICENSE', import.meta.url).pathname };
  await assert.rejects(createFeedProposal(receipt, false), /Explicit redistribution approval/);
  await assert.rejects(createFeedProposal(receipt, true), /public HTTPS URL/);
  const proposal = await createFeedProposal({ ...receipt, evidenceUrl: 'https://example.org/grant' }, true);
  assert.throws(() => assertNewFeed(proposal, { previous: { source: url } }, { upstreams: [] }), /already registered/);
  assert.throws(() => assertNewFeed(proposal, {}, { upstreams: [{ references: { [url]: null } }] }), /already registered/);
  assert.doesNotThrow(() => assertNewFeed(proposal, {}, { upstreams: [] }));
});

test('a reviewed GPL allowlist proposal validates alongside an existing Creative Commons feed', async (t) => {
  const { directory, root, read, json } = await standaloneFixture(t, 'CC-BY-3.0');
  const existing = (await json('config/sources.json'))[standaloneFixtureId];
  const blocklistBefore = await read('custom/blocklist-sources.txt');
  const profilesBefore = await read('config/profiles.json');
  const proposal = await createFeedProposal({
    id: 'external-test', kind: 'allowlist', name: 'Publisher', description: 'Fixture',
    url, homepage: 'https://example.org/', attribution: 'Publisher', license: 'GPL-3.0',
    licenseUrl: 'https://example.org/license.txt', evidenceUrl: 'https://example.org/grant',
    licenseFile: join(directory, 'LICENSE'),
  }, true);
  await applyFeedProposal(proposal, root);
  assert((await read('custom/allowlist-sources.txt')).split('\n').includes(url));
  const updated = await json('config/sources.json');
  assert.equal(updated['external-test'].standaloneKind, 'allowlist');
  assert.equal(existing.license, 'CC-BY-3.0');
  assert.deepEqual(updated[standaloneFixtureId], existing);
  assert.equal((await json('config/source-preservation.json')).upstreams.at(-1).evidenceUrl,
    'https://example.org/grant');
  assert.equal(await read('custom/blocklist-sources.txt'), blocklistBefore);
  assert.equal(await read('config/profiles.json'), profilesBefore);
  await assert.rejects(applyFeedProposal(proposal, root), /already registered/);
});

test('allowlist analysis leaves explicit blocking rules in the wrong polarity', async () => {
  const options = { kind: 'allowlist' };
  const clean = await run('example.com\n@@||other.example.com^\n', options);
  assert(clean.compatible);
  assert.equal(clean.rules.exceptions, 2);
  const mixed = await run('example.com\n||other.example.com^\n', options);
  assert.equal(mixed.compatible, false);
  assert.equal(mixed.rules.blocking, 1);
  assert.equal(mixed.rules.exceptions, 1);
});

test('detects mixed DNS lines and normalizes blocking hosts aliases as exact hosts', async () => {
  const body = [
    '\uFEFF# License: GPL-3.0', '127.0.0.1 localhost localhost.localdomain', '::1 ip6-loopback',
    'ff02::1 ip6-allnodes', '0.0.0.0\tFIRST.example bücher.example # Copyright Fixture',
    ':: second.example', '::1 third.example', '127.0.0.1 fourth.example',
    'first.example', '|xn--bcher-kva.example^', '||scope.example^',
  ].join('\r\n') + '\r\n';
  const report = await run(body);
  assert.equal(report.sha256, createHash('sha256').update(body).digest('hex'));
  assert.equal(report.compatible, true);
  assert.equal(report.registrationEligible, false);
  assert.deepEqual(report.format, { detected: 'mixed', lines: { hosts: 7, domains: 1, adguard: 2 },
    hosts: { ignoredBoilerplate: 4, unsupportedMappings: 0, invalidHostnames: 0 } });
  assert.equal(report.rules.lines, 11);
  assert.equal(report.rules.blocking, 8);
  assert.equal(report.rules.duplicates, 2);
  assert.equal(report.rules.uniqueLiteralDomains, 6);
  assert.equal(report.shapes.exactHost, 7);
  assert.equal(report.shapes.subdomain, 1);
  assert.equal(report.licensing.attributionNotice, true);
});

test('rejects unsupported, ambiguous and wrong-polarity mappings while reporting valid entries', async () => {
  const body = '0.0.0.0 good.example\n203.0.113.8 mapped.example\n::ffff:127.0.0.1 alias.example\n'
    + '0.0.0.0 bad_host.example good-too.example\n127.0.0.1 # no alias\n'
    + 'foo.example bar.example\n@@|allowed.example^\nexample.com##.banner\n';
  const report = await run(body);
  assert.equal(report.compatible, false);
  assert.equal(report.format.hosts.unsupportedMappings, 2);
  assert.equal(report.format.hosts.invalidHostnames, 2);
  assert.equal(report.rules.blocking, 2);
  assert.equal(report.rules.exceptions, 1);
  assert.equal(report.rules.invalid, 3);
  assert.deepEqual(new Set(report.rejectionReasons), new Set([
    'Unsupported non-blocking hosts mapping', 'Invalid or missing hostname in hosts entry',
    'Unsupported DNS input (invalid)', 'Rule polarity does not match the subscription', 'Unsupported DNS input (cosmetic)',
  ]));
  const allow = await run('0.0.0.0 blocked.example\nallowed.example', { kind: 'allowlist' });
  assert.equal(allow.compatible, false);
  assert.equal(allow.rules.blocking, 1);
  assert.equal(allow.rules.exceptions, 1);
});

test('a supported hosts license still requires reviewed evidence and approval', async () => {
  const report = await run('# License:\n# CC Attribution 3.0 (http://creativecommons.org/licenses/by/3.0/)\n0.0.0.0 blocked.example');
  assert.equal(report.format.detected, 'hosts');
  assert.equal(report.compatible, true);
  assert.equal(report.registrationEligible, false);
  assert.equal(report.licensing.status, 'requires-review');
  assert.deepEqual(report.licensing.declaredLicenses, ['CC-BY-3.0']);
});

test('reports conflicting and unsupported terms separately from DNS compatibility', async () => {
  for (const [notice, status] of [
    ['# License: CC-BY-3.0\n# License: GPL-3.0', 'conflicting'],
    ['# License: CC-BY-NC-4.0', 'unsupported'],
    ['# License: CC-BY-SA-4.0', 'unsupported'],
    ['# License: CC-BY-ND-3.0', 'unsupported'],
    ['# License: custom terms', 'unsupported'],
    ['# License: MIT', 'unsupported'],
    ['# License: Apache-2.0', 'unsupported'],
  ]) {
    const report = await run(notice + '\nexample.org\n');
    assert.equal(report.compatible, true);
    assert.equal(report.registrationEligible, false);
    assert.equal(report.licensing.status, status);
  }
});

test('proposals verify canonical CC documents, source-specific mirrors and the reviewed source checksum', async () => {
  const receipt = {
    id: 'external-test', kind: 'blocklist', name: 'Publisher', description: 'Fixture',
    url, homepage: 'https://example.org/', attribution: 'Publisher and contributors',
    copyright: 'Copyright Fixture', notice: 'Credit One\nCredit Two',
    evidenceUrl: 'https://example.org/grant', sourceSha256: 'a'.repeat(64),
  };
  for (const license of ['CC-BY-3.0', 'CC-BY-4.0', 'CC0-1.0']) {
    const canonical = { ...receipt, license, licenseUrl: sourceLicenses[license].url };
    const proposal = await createFeedProposal(canonical, true);
    const review = proposal.registry['external-test'].licenseReview;
    assert.equal(review.documentSha256, (await canonicalLicense(license)).sha256);
    assert.equal(review.sourceSha256, receipt.sourceSha256);
    assert.equal(review.notice, receipt.notice);
    assert.match(review.modifications, /normalizes DNS syntax/);
    const licenseFile = new URL(`../${sourceLicenses[license].file}`, import.meta.url).pathname;
    const mirror = { ...canonical, licenseUrl: 'https://example.org/license.txt' };
    await createFeedProposal({ ...mirror, licenseFile }, true);
    await assert.rejects(createFeedProposal({ ...mirror, licenseFile: new URL('../LICENSE', import.meta.url).pathname }, true),
      /license bytes must match/);
    await assert.rejects(createFeedProposal({ ...canonical, sourceSha256: 'wrong' }, true), /license review, checksum, or notices/);
    await assert.rejects(createFeedProposal({ ...canonical, copyright: '\x00' }, true), /license review, checksum, or notices/);
  }
  for (const license of ['MIT', 'Apache-2.0', 'CC-BY-ND-4.0', 'unrecognized']) {
    await assert.rejects(createFeedProposal({ ...receipt, license }, true), /supported reviewed license/);
  }
});
