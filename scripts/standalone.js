import { createReadStream } from 'node:fs';
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { Readable } from 'node:stream';
import { canonicalLicense, requiredReview, supportedSourceLicense } from './source-licenses.js';
import { isComment, textLines } from './filter-format.js';

const blocked = new BlockList();
for (const [address, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3],
]) blocked.addSubnet(address, bits);
blocked.addAddress('168.63.129.16'); // Azure platform virtual address.

export function externalUrl(value) {
  const url = URL.parse(value);
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash
      || /[?#\s]/.test(value) || url.port || !url.hostname.includes('.') || isIP(url.hostname)
      || !/^[a-z0-9.-]+$/.test(url.hostname) || /\.(localhost|local|internal|test|invalid|onion|home\.arpa)\.?$/.test(url.hostname)) {
    throw new Error('Expected a public HTTPS URL without credentials, query, fragment, or nonstandard port');
  }
  return url;
}

export async function standaloneSourceIds(file, root, kind, sources, policy, licenseRoot) {
  const ids = new Set();
  let lineNumber = 0;
  const licenses = new Map();
  for await (const line of textLines(createReadStream(new URL(file, root)))) {
    lineNumber += 1;
    if (!line || isComment(line)) continue;
    try {
      const url = externalUrl(line).href;
      const match = Object.entries(sources).find(([, source]) =>
        source.enabled && source.type === 'adblock' && source.standaloneKind === kind && source.source === url);
      const approvals = policy.upstreams.filter((entry) => entry.allowStandalone === true
        && Object.hasOwn(entry.references ?? {}, url));
      if (approvals.length > 1) throw new Error('Conflicting standalone redistribution approvals');
      const [approval] = approvals;
      if (!match || !approval || !supportedSourceLicense(approval.license)
          || approval.license !== match[1].license || approval.licenseUrl !== match[1].licenseUrl) {
        throw new Error('Unregistered or unapproved feed URL. Use Actions → Add External Source (analyze first) to create a reviewed registration PR, or use npm run propose:feed. See docs/standalone-subscriptions.md#propose-a-feed-from-github-actions. Feed requires a matching registry entry and explicit redistribution approval');
      }
      const review = requiredReview(match[1], approval);
      if (review) {
        externalUrl(review.evidenceUrl);
        externalUrl(approval.licenseUrl);
      }
      if (!licenses.has(approval.license)) licenses.set(approval.license, await canonicalLicense(approval.license, licenseRoot));
      if (approval.licenseSha256 !== licenses.get(approval.license).sha256) {
        throw new Error(`Feed approval must match the archived ${approval.license} license`);
      }
      if (approval.git && !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\.git$/.test(approval.git)) {
        throw new Error('Feed reference repository must use a public GitHub HTTPS URL');
      }
      const reference = approval.references[url];
      if (reference !== null) {
        if (typeof reference !== 'string' || !reference.includes('{commit}') || !approval.git) {
          throw new Error('Feed reference must be a commit template or null');
        }
        try {
          externalUrl(reference.replace('{commit}', '0'.repeat(40)));
        } catch {
          throw new Error('Immutable feed reference must be a public HTTPS URL');
        }
      }
      ids.add(match[0]);
    } catch (error) {
      // The input itself may contain a secret. Report only its location.
      throw new Error(`${file}:${lineNumber}: ${error.message}`);
    }
  }
  return [...ids];
}

export function isPublicIPv4(address) {
  return isIP(address) === 4 && !blocked.check(address);
}

export async function publicFeedFetch(value, { signal }) {
  const url = externalUrl(value);
  const addresses = await lookup(url.hostname, { all: true, family: 4 });
  if (!addresses.length || addresses.some(({ address }) => !isPublicIPv4(address))) {
    throw new Error('Feed must resolve exclusively to public IPv4 addresses');
  }
  return new Promise((resolve, reject) => {
    const req = request(url, {
      signal, agent: false, family: 4, autoSelectFamily: false,
      lookup: (_host, _options, callback) => callback(null, addresses[0].address, 4),
    }, (response) => {
      const status = response.statusCode;
      const headers = new Headers();
      for (const [name, value] of Object.entries(response.headers)) if (value) headers.set(name, value);
      if (status !== 200) {
        response.destroy();
        resolve(new Response(null, { status, headers }));
        return;
      }
      resolve(new Response(Readable.toWeb(response), { status, headers }));
    });
    req.on('error', reject);
    req.end();
  });
}
