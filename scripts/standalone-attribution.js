import { lstat, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { licenseDocumentPath } from './source-licenses.js';
import { hashFile } from './source-preservation.js';

const project = 'https://github.com/westridaz/Unified-DNS';
const raw = 'https://raw.githubusercontent.com/westridaz/Unified-DNS/production';
const politie = 'https://politie-dns.fournine.nl/politie-adguard.txt';

export function sourceAttribution(entry, notices) {
  const review = entry.licenseReview;
  return [
    `! Source: ${entry.name} (${entry.source})`,
    `! Attribution: ${entry.attribution}`,
    `! Homepage: ${entry.homepage}`,
    `! License: ${entry.license} (${entry.licenseUrl})`,
    ...(review ? [
      `! Archived license document: ${raw}/sources/${licenseDocumentPath(entry.license)}`,
      `! License document SHA-256: ${review.documentSha256}`,
      `! Redistribution evidence: ${review.evidenceUrl}`,
      `! Modifications: ${review.modifications}`,
      ...review.copyright.split('\n').filter(Boolean).map((line) => `! Copyright: ${line}`),
      ...review.notice.split('\n').filter(Boolean).map((line) => `! NOTICE: ${line}`),
    ] : []),
    ...notices.map((line) => `! Upstream: ${line}`),
  ].join('\n');
}

function optionalMetadata(line, source) {
  if (/^[!#]+\s*$|^\[Adblock(?: Plus)?(?: [\d.]+)?\]$/i.test(line)) return true;
  if (/copyright|©|licen[cs]|warrant|rights|attribut|modif|must|retain|terms|disclaim|auteursrecht|licentie/i.test(line)) {
    return false;
  }
  if (/^[!#]\s*(?:title|description|homepage|version|expires|last updated|rule count|format)\s*:/i.test(line)) return true;
  return source === politie && /^! (?:Bron: https:\/\/www\.politie\.nl\/aangifte-of-melding-doen\/bekende-malafide-handelspartijen\.html|Gegenereerd: \d{4}-\d{2}-\d{2}|Unieke domeinen: \d+)$/u.test(line);
}

export function* standaloneHeader(profile, inputs, timestamp, count) {
  const { kind, name, description } = profile;
  const external = inputs.filter(({ entry }) => entry.source.startsWith('https://'));
  const mixedTerms = external.some(({ entry }) => entry.license !== 'GPL-3.0');
  yield [
    `! Title: ${name}`,
    `! Description: ${description}`,
    `! Homepage: ${project}`,
    mixedTerms ? `! Unified-DNS code: GPL-3.0-only (${project}/blob/main/LICENSE)`
      : `! License: GPL-3.0-only (${project}/blob/main/LICENSE)`,
    ...(mixedTerms ? ['! Third-party rules retain their respective source terms. See the source notices and detailed attribution.'] : []),
    `! Last updated: ${timestamp}`,
    `! Rule count: ${count}`,
    `! External source count: ${external.length}`,
    '! Format: AdGuard Home DNS filtering rules',
    `! Detailed attribution: ${raw}/attribution/${kind}.txt`,
    '! Modified by Unified-DNS during compilation. See the compilation documentation for transformations.',
    '',
  ].join('\n');
  for (const { entry, prepared } of external) {
    const notices = entry.licenseReview ? prepared.notices : prepared.notices.filter((line) => !optionalMetadata(line, entry.source));
    if (entry.licenseReview || notices.length) yield `!\n${sourceAttribution(entry, notices)}\n`;
  }
  yield '!\n';
}

export async function* attributionReport(profile, inputs) {
  yield `! Unified-DNS ${profile.name} source attribution\n! Homepage: ${project}\n`;
  for (const { entry, prepared } of inputs) yield `!\n${sourceAttribution(entry, prepared.notices)}\n`;
}

export async function verifyAttribution(directory, metadata) {
  const hashes = metadata.attributionSha256;
  if (hashes === undefined) return; // releases predating separate attribution
  const expected = Object.values(metadata.profiles).filter(({ kind }) => kind).map(({ kind }) => `${kind}.txt`);
  if (!expected.length || hashes === null || typeof hashes !== 'object'
      || Object.keys(hashes).length !== expected.length
      || expected.some((file) => !Object.hasOwn(hashes, file) || !/^[a-f0-9]{64}$/.test(hashes[file]))) {
    throw new Error('Invalid standalone attribution checksums');
  }
  if (!(await lstat(directory)).isDirectory()) throw new Error('Attribution must be a regular directory');
  const files = await readdir(directory, { withFileTypes: true });
  if (files.length !== expected.length || files.some((file) => !file.isFile() || !expected.includes(file.name))) {
    throw new Error('Unexpected standalone attribution files');
  }
  for (const file of expected) {
    if (await hashFile(join(directory, file)) !== hashes[file]) throw new Error(`Checksum mismatch for attribution/${file}`);
  }
}
