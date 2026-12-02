import { hashBytes, sourceLicenses, supportedSourceLicense } from './source-licenses.js';
import { externalUrl } from './standalone.js';

const labels = new Map(Object.entries({
  title: 'title', description: 'description', publisher: 'publisher', author: 'publisher',
  homepage: 'homepage', 'publisher homepage': 'homepage', 'project home page': 'homepage',
  license: 'licenseUrl', 'licence': 'licenseUrl', 'license url': 'licenseUrl',
  attribution: 'attribution', copyright: 'copyright', notice: 'notice',
  credits: 'notice', 'contributions by': 'notice', contributors: 'notice',
  'evidence url': 'evidenceUrl', 'redistribution evidence': 'evidenceUrl',
}));
const inlineCc0Grant = 'The publisher applies CC0 1.0 to the original rules in this file and permits their copying, modification, redistribution and exact-byte archiving.';
const urls = new Set(['homepage', 'licenseUrl', 'evidenceUrl']);

export function publicMetadataUrl(value) {
  try {
    return externalUrl(value).href;
  } catch {
    return undefined;
  }
}

export function metadataCollector() {
  const values = {};
  let continuation;
  let first = true;
  return {
    add(line) {
      // Only public, bounded, printable header fields are copied into receipts.
      const content = line.replace(/^[!#]+\s*/, '').trim();
      if (!content || Buffer.byteLength(content) > 400 || /[\p{Cc}\p{Cf}]/u.test(content)) {
        continuation = undefined;
        return;
      }
      const field = /^https?:\/\//i.test(content) ? null : /^([a-z][a-z -]*):\s*(.*)$/i.exec(content);
      const copyright = /^(?:copyright\b|©)/i.test(content);
      const key = content === inlineCc0Grant ? 'redistributionGrant' : copyright ? 'copyright' : field ? labels.get(field[1].toLowerCase()) : continuation
        ?? (first && /^[\p{L}\p{N}][^<>]{2,100}$/u.test(content) ? 'heading' : undefined);
      first = false;
      const value = copyright ? content : field ? field[2] : content;
      continuation = key && !value ? key : undefined;
      if (!key || !value) return;
      const checked = urls.has(key) ? publicMetadataUrl(value) : value;
      if (!checked) return;
      const entries = values[key] ??= [];
      if (entries.length < 8 && !entries.includes(checked)) entries.push(checked);
    },
    values,
  };
}

export function registrationReceipt(report, document) {
  const found = {};
  for (const [origin, fields] of [['feed header', report.publisherMetadata], ['publisher document', document?.metadata]]) {
    for (const [field, values] of Object.entries(fields ?? {})) {
      for (const value of values) (found[field] ??= []).push({ value, origin });
    }
  }
  const candidates = {};
  const conflicts = [];
  const unresolved = [];
  function candidate(field, key, fallback) {
    const values = [...new Set((found[key] ?? []).map(({ value }) => value))];
    if (values.length > 1 && !['copyright', 'notice'].includes(key)) {
      conflicts.push(field);
      return;
    }
    if (values.length) candidates[field] = { provenance: 'publisher-declared', value: values.join('\n') };
    else if (fallback) candidates[field] = { provenance: 'suggested', value: fallback };
  }
  const declared = [...new Set([...(report.licensing?.declaredLicenses ?? []), ...(document?.declaredLicenses ?? [])])];
  candidate('feed_title', 'title', found.heading?.[0]?.value);
  candidate('feed_description', 'description');
  candidate('publisher_name', 'publisher', candidates.feed_title?.value);
  candidate('publisher_homepage', 'homepage');
  candidate('license_url', 'licenseUrl', declared.length === 1 && Object.hasOwn(sourceLicenses, declared[0])
    ? sourceLicenses[declared[0]].url : undefined);
  candidate('attribution', 'attribution', found.notice?.[0]?.value);
  candidate('copyright_notice', 'copyright');
  candidate('additional_notice', 'notice');
  candidate('evidence_url', 'evidenceUrl', document?.status === 'downloaded' ? document.url
    : declared.length === 1 ? report.sourceUrl : undefined);
  if (declared.length === 1 && supportedSourceLicense(declared[0])) {
    candidates.reviewed_license = { provenance: 'publisher-declared', value: declared[0] };
  }
  if (declared.length > 1) conflicts.push('reviewed_license');
  const required = ['publisher_name', 'publisher_homepage', 'license_url', 'attribution', 'evidence_url', 'reviewed_license'];
  for (const field of required) if (!candidates[field]) unresolved.push(field);
  if (candidates.evidence_url && ![report.sourceUrl, document?.url].includes(candidates.evidence_url.value)) unresolved.push('evidence_url');
  if (candidates.license_url && (declared.length !== 1 || !Object.hasOwn(sourceLicenses, declared[0])
      || candidates.license_url.value !== sourceLicenses[declared[0]].url)) unresolved.push('license_url');
  const review = [...new Set([...conflicts, ...unresolved])];

  // This digest is an equality check against a fresh analysis. It is not a
  // signature, approval, or permission to trust a downloaded receipt.
  const identity = {
    schemaVersion: 1, sourceUrl: report.sourceUrl, subscription: report.subscription,
    sha256: report.sha256, documentSha256: document?.sha256, documentUrl: document?.url,
    candidates, conflicts, declared, ...(report.lifecycleTarget && { lifecycleTarget: report.lifecycleTarget }),
  };
  return {
    ...identity,
    digest: report.sha256 ? hashBytes(JSON.stringify(identity)) : undefined,
    discovered: found,
    format: report.format?.detected,
    documentStatus: document?.status,
    supportedDeclaredLicense: declared.length === 1 ? supportedSourceLicense(declared[0]) : null,
    compatible: report.compatible,
    licenseStatus: declared.length > 1 ? 'conflicting' : declared.some((id) => !supportedSourceLicense(id))
      ? 'unsupported' : 'requires-review',
    unresolvedFields: review,
    requiredReview: ['Verify authority, evidence, attribution and notices, and approve redistribution of the compiled mix.'],
  };
}

export function reviewedReceipt(report, receipt, input, replacingId) {
  if (input.APPROVE_REDISTRIBUTION !== 'true') throw new Error('Missing explicit redistribution approval.');
  if (report.downloadStatus !== 'downloaded') throw new Error('Source download failed. See download diagnostics.');
  if (report.registeredSourceIds?.some((id) => id !== replacingId)) throw new Error('This source URL is already registered.');
  if (!report.compatible) throw new Error('Unsupported or invalid DNS input. See format and rule diagnostics.');
  if (!report.preservationLimitsMet) throw new Error('Exact source or notice archive limits exceeded.');
  if (receipt.documentStatus === 'failed') throw new Error('Public publisher document download or text verification failed.');
  if (!report.overlap) throw new Error('Production snapshot verification failed or is unavailable.');
  if (!input.REVIEWED_SHA256 && !input.ANALYSIS_RECEIPT) throw new Error('Provide the reviewed source SHA-256 or analysis receipt digest.');
  if (input.REVIEWED_SHA256 && input.REVIEWED_SHA256 !== report.sha256) {
    throw new Error('Source checksum changed. Reanalyze and review the current bytes.');
  }
  if (input.ANALYSIS_RECEIPT && input.ANALYSIS_RECEIPT !== receipt.digest) {
    throw new Error('Analysis receipt does not match the current source, subscription or publisher metadata. Reanalyze before approving.');
  }
  if (receipt.licenseStatus !== 'requires-review' || receipt.conflicts.includes('reviewed_license')) {
    throw new Error('Unsupported or conflicting license declarations.');
  }
  const permitDiscovery = Boolean(input.ANALYSIS_RECEIPT);
  const pick = (field, override) => override?.trim() || (permitDiscovery ? receipt.candidates[field]?.value : undefined);
  const license = pick('reviewed_license', input.REVIEWED_LICENSE === 'auto' ? undefined : input.REVIEWED_LICENSE);
  if (!supportedSourceLicense(license)) throw new Error('Select a supported reviewed license identifier.');
  if (receipt.declared.some((id) => id !== license)) throw new Error('Reviewed and declared license identifiers differ.');
  const url = (field, override, reason) => {
    const value = publicMetadataUrl(pick(field, override));
    if (!value) throw new Error(reason);
    return value;
  };
  const evidenceUrl = url('evidence_url', input.EVIDENCE_URL, 'Missing or invalid public redistribution evidence URL.');
  const licenseUrl = url('license_url', input.LICENSE_URL, 'Missing or invalid public license URL.');
  if (!input.EVIDENCE_URL?.trim() && ![report.sourceUrl, receipt.documentUrl].includes(evidenceUrl)) {
    throw new Error('Enter the reviewed evidence URL explicitly before it can be fetched.');
  }
  if (!input.LICENSE_URL?.trim() && licenseUrl !== sourceLicenses[license].url) {
    throw new Error('Enter the reviewed plain-text license URL explicitly before it can be fetched.');
  }
  const homepage = url('publisher_homepage', input.PUBLISHER_HOMEPAGE, 'Missing or invalid public publisher homepage.');
  const name = pick('publisher_name', input.PUBLISHER_NAME);
  const attribution = pick('attribution', input.SOURCE_ATTRIBUTION);
  const title = pick('feed_title', input.FEED_TITLE);
  const description = pick('feed_description', input.FEED_DESCRIPTION);
  const valid = (value) => value && value.length <= 400 && !/[\p{Cc}\p{Cf}]/u.test(value);
  if (![name, attribution].every(valid)) throw new Error('Incomplete or invalid publisher name or attribution.');
  if (title && !valid(title)) throw new Error('Invalid feed title.');
  if (description && !valid(description)) throw new Error('Invalid feed description.');
  return {
    name, title, description, homepage, attribution, license, licenseUrl, evidenceUrl,
    copyright: pick('copyright_notice', input.SOURCE_COPYRIGHT),
    notice: pick('additional_notice', input.SOURCE_NOTICE),
  };
}


// The simple path currently recognizes the sandbox's explicit, source-attached
// CC0 declaration. The full policy and manual evidence path remain unchanged.
export function simpleAddReview(report, receipt, priorDigest) {
  if (report.downloadStatus !== 'downloaded') throw new Error('Source download failed. See download diagnostics.');
  if (report.registeredSourceIds?.length) throw new Error('This source URL is already registered.');
  if (!report.compatible) throw new Error('Unsupported or invalid DNS input for the selected subscription.');
  const fields = ['publisher_name', 'publisher_homepage', 'attribution', 'license_url'];
  if (receipt.unresolvedFields.length || receipt.declared.length !== 1 || receipt.declared[0] !== 'CC0-1.0'
      || receipt.candidates.license_url?.value !== sourceLicenses['CC0-1.0'].url
      || receipt.candidates.evidence_url?.value !== report.sourceUrl
      || !fields.every((field) => receipt.candidates[field]?.provenance === 'publisher-declared')
      || !report.publisherMetadata?.redistributionGrant?.includes(inlineCc0Grant)) {
    throw new Error('Incomplete or ambiguous inline license evidence. Use Advanced Management to review and supply publisher evidence.');
  }
  if (priorDigest !== undefined && (!/^[a-f0-9]{64}$/.test(priorDigest) || priorDigest !== receipt.digest)) {
    throw new Error('Source bytes or reviewed metadata changed, or the receipt is invalid. Start a new Add Source run.');
  }
  const input = { APPROVE_REDISTRIBUTION: 'true', ANALYSIS_RECEIPT: receipt.digest };
  // Exercise the existing prerequisites before offering a deployment review.
  reviewedReceipt(report, receipt, input);
  return input;
}
