import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import compile from '@adguard/hostlist-compiler';
import { externalFeedLineError, parseExternalFeedLine } from './external-feed-format.js';
import { metadataCollector } from './feed-receipt.js';
import { downloadSource } from './download-source.js';
import { isComment, textLines } from './filter-format.js';
import { blockedDomainEntry } from './global-statistics.js';
import { verifySnapshot } from './release.js';
import { hashFile } from './source-preservation.js';
import { declaredSourceLicenses, supportedSourceLicense } from './source-licenses.js';
import { externalUrl, publicFeedFetch } from './standalone.js';

export { classifyFeedLine } from './external-feed-format.js';

function literal(rule) {
  const pattern = rule.replace(/^@@/, '');
  const [unmodified, modifiers] = pattern.split('$', 2);
  if (modifiers !== undefined && !modifiers.split(',').every((modifier) =>
    /^(?:important|(?:client|ctag|dnstype|denyallow)=[^,\s]+)$/.test(modifier))) return undefined;
  return blockedDomainEntry(unmodified);
}

export async function productionRuleOverlap(directory, candidates, domains = new Set([...candidates].map(literal).filter(Boolean))) {
  if (!directory) return null;
  const { profiles } = await verifySnapshot(directory);
  return Object.fromEntries(await Promise.all(Object.entries(profiles).map(async ([id, profile]) => {
    const shared = new Set();
    const hostnames = new Set();
    for await (const rule of textLines(createReadStream(join(directory, profile.filename)))) {
      if (!rule || isComment(rule)) continue;
      if (candidates.has(rule)) shared.add(rule);
      const hostname = literal(rule);
      if (domains.has(hostname)) hostnames.add(hostname);
    }
    return [id, { exactRules: shared.size, literalDomainNames: hostnames.size }];
  })));
}

export async function analyzeExternalSource({ url, kind, productionDirectory, sources = {}, transport = {}, onRules }) {
  const security = { policy: 'Credential-free HTTPS, public IPv4 pinning, verified TLS, no redirects, bounded download' };
  const subscription = ['blocklist', 'allowlist'].includes(kind) ? kind : undefined;
  const report = { schemaVersion: 1, subscription, security: { ...security, status: 'unverified' }, compatible: false, registrationEligible: false, overlap: null };
  let canonical;
  try {
    canonical = externalUrl(url).href;
  } catch {
    report.security.status = 'rejected';
    return { ...report, downloadStatus: 'rejected', recommendation: 'Enter a public HTTPS URL without credentials, queries or fragments.' };
  }
  report.sourceUrl = canonical;
  if (!subscription) {
    return { ...report, downloadStatus: 'rejected', recommendation: 'Choose blocklist or allowlist.' };
  }
  report.registeredSourceIds = Object.entries(sources).filter(([, entry]) => entry.source === canonical).map(([id]) => id);

  const work = await mkdtemp(join(tmpdir(), 'unified-dns-feed-'));
  try {
    const raw = join(work, 'feed.txt');
    try {
      const transfer = await downloadSource(canonical, raw, {
        fetch: publicFeedFetch, ...transport, allowRedirects: false, log: () => {},
      });
      report.security.status = 'passed';
      Object.assign(report, { downloadStatus: 'downloaded', bytes: transfer.bytes, attempts: transfer.attempts,
        sha256: await hashFile(raw) });
    } catch (error) {
      // Only report bounded status categories. Servers control some download error text.
      const last = error.download?.failures.at(-1)?.reason ?? '';
      const reason = /^HTTP \d{3}$|^External feed redirects are not allowed$|^Feed must resolve exclusively to public IPv4 addresses$|^timed out after \d+ ms$|^Empty response$|^Response exceeds 128 MiB$/.test(last)
        ? last : 'Download or text response validation failed';
      report.security.status = 'failed';
      return { ...report, downloadStatus: 'failed', attempts: error.download?.attempts, reason,
        recommendation: 'Resolve the public download failure and analyze again.' };
    }

    const metrics = { lines: 0, blank: 0, comment: 0, blocking: 0, exceptions: 0, invalid: 0,
      browser: 0, cosmetic: 0, scriptlet: 0, path: 0, duplicates: 0, uniqueLiteralDomains: 0 };
    const shapes = { exactHost: 0, subdomain: 0, wildcard: 0, regex: 0, otherDns: 0 };
    const formats = { hosts: 0, domains: 0, adguard: 0 };
    const hosts = { ignoredBoilerplate: 0, unsupportedMappings: 0, invalidHostnames: 0 };
    const rejectionReasons = new Set();
    const pending = new Map();
    const declaredLicenses = new Set();
    let attributionNotice = false;
    let noticeBytes = 0;
    const noticeHash = createHash('sha256');
    const publisher = metadataCollector();
    let inHeader = true;
    const normalized = join(work, 'normalized.txt');
    try {
      await pipeline(async function* () {
        for await (const line of textLines(createReadStream(raw))) {
          metrics.lines += 1;
          const parsed = parseExternalFeedLine(line, kind);
          const { type, rules, shape, format, notice } = parsed;
          if (format) formats[format] += 1;
          if (type === 'hosts') {
            hosts.ignoredBoilerplate += parsed.boilerplate;
            hosts.unsupportedMappings += parsed.unsupported;
            hosts.invalidHostnames += parsed.invalid;
          } else if (type !== 'candidate') {
            metrics[type] += 1;
          }
          const error = externalFeedLineError(parsed, kind);
          if (error) rejectionReasons.add(error);
          if (type !== 'blank' && type !== 'comment') inHeader = false;
          if (notice) {
            if (inHeader || /copyright|©/i.test(notice)) publisher.add(notice);
            noticeBytes += Buffer.byteLength(notice) + 1;
            noticeHash.update(notice + '\n');
            for (const id of declaredSourceLicenses(notice)) declaredLicenses.add(id);
            attributionNotice ||= /copyright|©|^\W*(?:author|attribution|source|credits|contributions by)\s*:/i.test(notice);
          }
          for (const rule of rules) {
            const existing = pending.get(rule);
            if (existing) existing.count += 1;
            else {
              pending.set(rule, { count: 1, shape });
              yield `${rule}\n`;
            }
          }
        }
      }, createWriteStream(normalized));
    } catch {
      return { ...report, contentStatus: 'invalid text', recommendation: 'Provide a complete UTF-8 feed with valid line lengths.' };
    }
    let accepted;
    try {
      accepted = pending.size ? await compile({
        name: 'External DNS source analysis',
        sources: [{ source: normalized, type: 'adblock', transformations: ['Validate'] }],
      }) : [];
    } catch {
      return { ...report, contentStatus: 'compiler validation failed',
        recommendation: 'Do not register. Hostlist Compiler could not validate the candidate rules.' };
    }
    const domains = new Set();
    const candidates = new Set();
    for (const rule of accepted) {
      if (!pending.has(rule)) continue;
      const { count, shape } = pending.get(rule);
      pending.delete(rule);
      candidates.add(rule);
      metrics[rule.startsWith('@@') ? 'exceptions' : 'blocking'] += count;
      shapes[shape] += count;
      metrics.duplicates += count - 1;
      const hostname = literal(rule);
      if (hostname) domains.add(hostname);
    }
    if (pending.size) rejectionReasons.add('Hostlist Compiler rejected normalized rules');
    for (const { count } of pending.values()) metrics.invalid += count;
    metrics.invalid += hosts.invalidHostnames;
    pending.clear();
    metrics.uniqueLiteralDomains = domains.size;
    report.publisherMetadata = publisher.values;
    report.rules = metrics;
    report.noticesSha256 = noticeHash.digest('hex');
    onRules?.(candidates);
    report.shapes = shapes;
    report.licensing = { declaredLicenses: [...declaredLicenses], attributionNotice, redistributionVerified: false };
    const detected = Object.keys(formats).filter((format) => formats[format]);
    report.format = { detected: detected.length > 1 ? 'mixed' : detected[0] ?? 'unknown', lines: formats, hosts };
    const targetCount = kind === 'blocklist' ? metrics.blocking : metrics.exceptions;
    if (!targetCount) rejectionReasons.add('No valid rules for the selected subscription');
    report.compatible = rejectionReasons.size === 0;
    report.preservationLimitsMet = report.bytes < 100 * 1024 * 1024 && noticeBytes <= 1024 * 1024;
    report.rejectionReasons = [...rejectionReasons];
    if (!report.preservationLimitsMet) report.rejectionReasons.push('Exact archive or upstream notice size exceeds the limit');
    if (report.registeredSourceIds.length) report.rejectionReasons.push('The source URL is already registered');
    report.licensing.status = declaredLicenses.size > 1 ? 'conflicting'
      : [...declaredLicenses].some((license) => !supportedSourceLicense(license)) ? 'unsupported' : 'requires-review';
    if (report.licensing.status !== 'requires-review') {
      report.rejectionReasons.push('Declared terms are conflicting or outside the current registration policy');
    }
    try {
      report.overlap = await productionRuleOverlap(productionDirectory, candidates, domains);
    } catch {
      report.overlapStatus = 'Production snapshot verification failed';
      report.rejectionReasons.push(report.overlapStatus);
    }
    report.recommendation = report.registeredSourceIds.length ? 'This URL already exists in the source registry.'
      : !report.compatible ? 'Do not register. The feed must contain only compatible DNS rules for the selected subscription.'
      : report.licensing.status !== 'requires-review' ? 'DNS-compatible, but the declared license is conflicting or outside the current registration policy.'
      : !report.preservationLimitsMet ? 'DNS-compatible, but exact archiving exceeds repository limits.'
      : 'DNS-compatible at this checksum. Review licensing evidence, attribution, and overlap before proposing registration.';
    return report;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
