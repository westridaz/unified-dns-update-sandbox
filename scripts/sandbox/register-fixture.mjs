import { readFile } from 'node:fs/promises';
import { createFeedProposal, applyFeedProposal } from '../feed-proposal.js';
import { hashBytes } from '../source-licenses.js';

const [revision, approval, ...rest] = process.argv.slice(2);
if (!/^[a-f0-9]{40}$/.test(revision) || approval !== '--confirm-approved-cc0' || rest.length) {
  throw new Error('Provide the reviewed fixture commit and --confirm-approved-cc0 after maintainer approval.');
}
const source = new URL('../../', import.meta.url);
const bytes = await readFile(new URL('fixture-inputs/v1.txt', source));
const url = `https://raw.githubusercontent.com/westridaz/unified-dns-update-sandbox/${revision}/fixture-inputs/v1.txt`;
const proposal = await createFeedProposal({
  id: 'sandbox-reviewed-update', kind: 'blocklist',
  name: 'Unified-DNS sandbox reviewed-update fixture',
  description: 'Original reserved .example hostnames for isolated workflow verification.',
  url, homepage: 'https://github.com/westridaz/unified-dns-update-sandbox',
  license: 'CC0-1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode',
  evidenceUrl: url, attribution: 'Unified-DNS maintainer, isolated reviewed-update fixture',
  sourceSha256: hashBytes(bytes),
}, true);
await applyFeedProposal(proposal, source);
console.log(`Prepared sandbox-reviewed-update at ${proposal.preservation.sourceSha256}`);
