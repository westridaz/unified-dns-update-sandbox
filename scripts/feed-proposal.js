import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { loadConfiguration, repositoryRoot } from './configuration.js';
import { canonicalLicense, modificationDisclosure, requiredReview, sourceLicenses, supportedSourceLicense } from './source-licenses.js';
import { externalUrl } from './standalone.js';

export async function createFeedProposal(receipt, approved) {
  if (approved !== true) throw new Error('Explicit redistribution approval is required');
  const { id, kind, name, description, url, homepage, license, licenseUrl, licenseFile,
    attribution, evidenceUrl } = receipt;
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id)
      || !['blocklist', 'allowlist'].includes(kind) || !supportedSourceLicense(license)
      || ![name, description, attribution].every((value) =>
        typeof value === 'string' && value.trim() && !/[\r\n]/.test(value))) {
    throw new Error('Provide an ID, standalone kind, name, description, attribution, and supported reviewed license file');
  }
  const feed = externalUrl(url).href;
  const project = externalUrl(homepage).href;
  const terms = externalUrl(licenseUrl).href;
  const evidence = externalUrl(evidenceUrl).href;
  const canonical = await canonicalLicense(license);
  // Official CC URLs identify the version. The pinned plain-text publisher
  // document is the archived legal code, independent of the site's HTML.
  if (licenseFile || terms !== sourceLicenses[license].url) {
    const licenseText = await readFile(licenseFile).catch(() => {
      throw new Error('Could not read the reviewed license file');
    });
    if (!licenseText.equals(canonical.bytes)) throw new Error(`Reviewed license bytes must match the archived ${license} text`);
  }

  const licenseReview = {
    evidenceUrl: evidence, documentSha256: canonical.sha256, sourceSha256: receipt.sourceSha256,
    copyright: receipt.copyright ?? '', notice: receipt.notice ?? '', modifications: modificationDisclosure,
  };
  const entry = {
    name, description, source: feed, homepage: project, license, licenseUrl: terms, licenseReview,
    attribution, category: 'general', type: 'adblock', enabled: true, standaloneKind: kind,
  };
  const preservation = {
    allowStandalone: true, references: { [feed]: null }, license, licenseUrl: terms,
    licenseSha256: canonical.sha256, evidenceUrl: evidence, sourceSha256: receipt.sourceSha256,
  };
  requiredReview(entry, preservation);
  return { registry: { [id]: entry }, preservation, sourceFile: `custom/${kind}-sources.txt`, sourceLine: feed };
}

export function assertNewFeed(proposal, sources, policy) {
  const [id] = Object.keys(proposal.registry);
  const url = proposal.sourceLine;
  if (Object.hasOwn(sources, id) || Object.values(sources).some((entry) => entry.source === url)
      || policy.upstreams.some((entry) => Object.hasOwn(entry.references ?? {}, url))) {
    throw new Error('The feed URL or generated source ID is already registered');
  }
}

export async function applyFeedProposal(proposal, root = repositoryRoot) {
  const { registry, preservation, sourceLine, sourceFile } = proposal;
  const [entry] = Object.values(registry);
  if (!['blocklist', 'allowlist'].includes(entry?.standaloneKind)
      || sourceFile !== `custom/${entry.standaloneKind}-sources.txt`
      || externalUrl(sourceLine).href !== entry.source || entry.source !== sourceLine
      || Object.keys(registry).length !== 1 || Object.keys(preservation.references).length !== 1
      || !Object.hasOwn(preservation.references, sourceLine) || preservation.references[sourceLine] !== null) {
    throw new Error('Invalid standalone proposal');
  }
  const sourcesFile = new URL('config/sources.json', root);
  const policyFile = new URL('config/source-preservation.json', root);
  const sources = JSON.parse(await readFile(sourcesFile, 'utf8'));
  const policy = JSON.parse(await readFile(policyFile, 'utf8'));
  assertNewFeed(proposal, sources, policy);
  const input = new URL(sourceFile, root);
  const text = await readFile(input, 'utf8');
  if (text.split(/\r?\n/).some((line) => line.trim() === sourceLine)) throw new Error('Source URL already appears in the source file');
  const writeJson = (file, data) => writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
  await writeJson(sourcesFile, { ...sources, ...registry });
  await writeJson(policyFile, { ...policy, upstreams: [...policy.upstreams, preservation] });
  await appendFile(input, `${text && !text.endsWith('\n') ? '\n' : ''}${sourceLine}\n`);
  await loadConfiguration(root);
}
