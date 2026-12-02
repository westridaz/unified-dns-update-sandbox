import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { analyzeExternalSource } from '../scripts/external-source-analysis.js';
import { metadataCollector, registrationReceipt, reviewedReceipt } from '../scripts/feed-receipt.js';
import { sourceLicenses } from '../scripts/source-licenses.js';

const sourceUrl = 'https://publisher.example.org/hosts.txt';
const ccUrl = sourceLicenses['CC-BY-3.0'].url;
const run = async (body, options = {}) => ({
  ...await analyzeExternalSource({
    url: sourceUrl, kind: 'blocklist',
    transport: { fetch: async () => new Response(body) }, ...options,
  }),
  overlap: {},
});
const complete = [
  '# Title: Example DNS',
  '# Description: Fixture hosts',
  '# Publisher: Example Team',
  '# Project home page:',
  '# https://publisher.example.org/',
  '# License: CC-BY-3.0',
  '# Attribution: Example Team and contributors',
  '# Copyright 2026 Example Team',
  '# Contributors:',
  '# A. Example',
  '0.0.0.0 spam.example.org',
  '# Title: This cannot override the header',
].join('\n');

test('discovery labels publisher claims and suggestions without granting permission', async () => {
  const report = await run(complete);
  const receipt = registrationReceipt(report);
  assert.equal(receipt.format, 'hosts');
  assert.equal(receipt.candidates.feed_title.value, 'Example DNS');
  assert.equal(receipt.candidates.feed_description.value, 'Fixture hosts');
  assert.equal(receipt.candidates.publisher_name.provenance, 'publisher-declared');
  assert.equal(receipt.candidates.license_url.value, ccUrl);
  assert.equal(receipt.candidates.evidence_url.provenance, 'suggested');
  assert.equal(receipt.candidates.additional_notice.value, 'A. Example');
  assert.equal(receipt.candidates.copyright_notice.value, 'Copyright 2026 Example Team');
  assert.equal(receipt.supportedDeclaredLicense, true);
  assert.deepEqual(receipt.unresolvedFields, []);
  assert.equal(report.registrationEligible, false);
  assert.throws(() => reviewedReceipt(report, receipt, { ANALYSIS_RECEIPT: receipt.digest }), /Missing explicit redistribution approval/);
  const values = reviewedReceipt(report, receipt, { APPROVE_REDISTRIBUTION: 'true', ANALYSIS_RECEIPT: receipt.digest });
  assert.equal(values.license, 'CC-BY-3.0');
  assert.equal(values.homepage, 'https://publisher.example.org/');
  assert.equal(values.evidenceUrl, sourceUrl);
  const overridden = reviewedReceipt(report, receipt, {
    APPROVE_REDISTRIBUTION: 'true', ANALYSIS_RECEIPT: receipt.digest, SOURCE_ATTRIBUTION: 'Reviewed credit',
  });
  assert.equal(overridden.attribution, 'Reviewed credit');
});

test('rejects tampered digests, changed bytes, changed subscription and duplicate URLs', async () => {
  const report = await run(complete);
  const receipt = registrationReceipt(report);
  const input = { APPROVE_REDISTRIBUTION: 'true', ANALYSIS_RECEIPT: receipt.digest };
  assert.throws(() => reviewedReceipt(report, receipt, { ...input, ANALYSIS_RECEIPT: '0'.repeat(64) }), /receipt does not match/);
  const changed = await run(complete + '\nnew.example.org');
  assert.throws(() => reviewedReceipt(changed, registrationReceipt(changed), input), /receipt does not match/);
  assert.throws(() => reviewedReceipt(changed, registrationReceipt(changed), {
    APPROVE_REDISTRIBUTION: 'true', REVIEWED_SHA256: receipt.sha256,
  }), /Source checksum changed/);
  const other = { ...report, subscription: 'allowlist' };
  assert.throws(() => reviewedReceipt(other, registrationReceipt(other), input), /receipt does not match/);
  const duplicate = { ...report, registeredSourceIds: ['old'] };
  assert.throws(() => reviewedReceipt(duplicate, registrationReceipt(duplicate), input), /already registered/);
  assert.throws(() => reviewedReceipt({ ...report, overlap: null }, receipt, input), /Production snapshot verification failed/);
});

test('requires explicit overrides for conflicting, missing or unsafe information', async () => {
  const seen = [];
  const report = await run([
    '# Publisher: One', '# Publisher: Two', '# Homepage: https://x:secret@publisher.example.org/',
    '# Evidence URL: https://attacker.example.org/grant', '# Attribution: public | <script>',
    '# License URL: https://attacker.example.org/LICENSE', 'example.org',
  ].join('\n'), { transport: { fetch: async (url) => {
    seen.push(url);
    return new Response('# Publisher: One\n# Publisher: Two\n# Homepage: https://x:secret@publisher.example.org/\n'
      + '# Evidence URL: https://attacker.example.org/grant\n# Attribution: public | <script>\n'
      + '# License URL: https://attacker.example.org/LICENSE\nexample.org');
  } } });
  assert.deepEqual(seen, [sourceUrl]);
  const receipt = registrationReceipt(report);
  assert(receipt.conflicts.includes('publisher_name'));
  assert(receipt.unresolvedFields.includes('reviewed_license'));
  assert(!JSON.stringify(receipt).includes('secret'));
  const input = {
    APPROVE_REDISTRIBUTION: 'true', ANALYSIS_RECEIPT: receipt.digest, REVIEWED_LICENSE: 'GPL-3.0',
    PUBLISHER_NAME: 'Reviewed publisher', PUBLISHER_HOMEPAGE: 'https://publisher.example.org/',
  };
  assert.throws(() => reviewedReceipt(report, receipt, input), /evidence URL explicitly/);
  assert.throws(() => reviewedReceipt(report, receipt, { ...input, EVIDENCE_URL: sourceUrl }), /license URL explicitly/);
  const manual = {
    ...input, ANALYSIS_RECEIPT: undefined, REVIEWED_SHA256: report.sha256,
    EVIDENCE_URL: sourceUrl, LICENSE_URL: 'https://publisher.example.org/LICENSE.txt',
  };
  assert.throws(() => reviewedReceipt(report, receipt, manual), /attribution/);
  assert.equal(reviewedReceipt(report, receipt, { ...manual, SOURCE_ATTRIBUTION: 'Human review' }).license, 'GPL-3.0');
});

test('publisher document conflicts are surfaced and document bytes bind the digest', async () => {
  const report = await run(complete);
  const publisher = metadataCollector();
  publisher.add('Publisher: Different organization');
  const document = { status: 'downloaded', url: 'https://publisher.example.org/evidence.txt',
    sha256: 'a'.repeat(64), metadata: publisher.values, declaredLicenses: ['GPL-3.0'] };
  const receipt = registrationReceipt(report, document);
  assert(receipt.conflicts.includes('publisher_name'));
  assert.equal(receipt.licenseStatus, 'conflicting');
  assert.notEqual(registrationReceipt(report, { ...document, sha256: 'b'.repeat(64) }).digest, receipt.digest);
  assert.throws(() => reviewedReceipt(report, receipt, {
    APPROVE_REDISTRIBUTION: 'true', ANALYSIS_RECEIPT: receipt.digest,
  }), /Unsupported or conflicting license/);
});

test('registration rejection logs clear reasons without echoing credentialed URLs', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'udns-receipt-log-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const report = join(directory, 'report.json');
  const env = {
    ...process.env, SOURCE_URL: 'https://user:must-not-leak@publisher.example.org/',
    SOURCE_OPERATION: 'prepare-registration-pr', SUBSCRIPTION_KIND: 'blocklist',
    APPROVE_REDISTRIBUTION: 'false', ANALYSIS_REPORT: report, GITHUB_STEP_SUMMARY: join(directory, 'summary'),
  };
  await assert.rejects(promisify(execFile)(process.execPath, [
    new URL('../scripts/manage-external-source.js', import.meta.url).pathname, 'analyze',
  ], { env }), (error) => {
    assert.match(error.stderr, /Missing explicit redistribution approval/);
    assert.doesNotMatch(error.stderr, /must-not-leak/);
    return true;
  });
  assert.doesNotMatch(await readFile(report, 'utf8'), /must-not-leak/);
});
