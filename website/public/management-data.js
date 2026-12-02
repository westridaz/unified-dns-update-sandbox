export const kinds = ['blocklist', 'allowlist'];
const hex = /^[a-f0-9]{64}$/;
export const availableCount = (value) => Number.isSafeInteger(value) && value >= 0;
const record = (value) => value && typeof value === 'object' && !Array.isArray(value);
const decoder = new TextDecoder('utf-8', { fatal: true });

export function safePublicLink(value) {
  const url = typeof value === 'string' && URL.parse(value);
  return url && url.protocol === 'https:' && !url.username && !url.password && !url.port ? url.href : null;
}

export async function sha256(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    (value) => value.toString(16).padStart(2, '0')).join('');
}

async function verifiedBytes(fetchData, path, digest) {
  if (!hex.test(digest)) throw new Error('Missing checksum');
  const bytes = await fetchData(path);
  if (await sha256(bytes) !== digest) throw new Error('Checksum mismatch');
  return bytes;
}

export function readConfiguration(bytes) {
  const config = JSON.parse(decoder.decode(bytes));
  if (config.schemaVersion !== 1 || !record(config.feeds) || !record(config.profiles) || !kinds.every((kind) =>
    Array.isArray(config.profiles?.[kind]?.rules) && config.profiles[kind].rules.every((rule) => typeof rule === 'string')
      && availableCount(config.profiles[kind].invalidLines) && hex.test(config.profiles[kind].sha256))) {
    throw new Error('Invalid management configuration');
  }
  for (const [id, feed] of Object.entries(config.feeds)) {
    if (!/^[a-z][a-z0-9-]*$/.test(id) || !record(feed) || !kinds.includes(feed.kind)) throw new Error('Invalid source configuration');
  }
  return config;
}

export async function readProduction(fetchData) {
  const checksums = decoder.decode(await fetchData('lists/checksums.sha256'));
  const metadataEntries = checksums.trimEnd().split('\n').filter((line) => line.endsWith('  metadata.json'));
  if (metadataEntries.length !== 1 || !/^[a-f0-9]{64}  metadata\.json$/.test(metadataEntries[0])) {
    throw new Error('Invalid production checksum manifest');
  }
  const bytes = await verifiedBytes(fetchData, 'lists/metadata.json', metadataEntries[0].slice(0, 64));
  const metadata = JSON.parse(decoder.decode(bytes));
  if (metadata.schemaVersion !== 1 || !record(metadata.profiles) || !record(metadata.sources)) throw new Error('Invalid production metadata');
  let archive;
  try {
    archive = JSON.parse(decoder.decode(await verifiedBytes(fetchData, 'sources/manifest.json', metadata.sourceManifestSha256)));
    if (![1, 2].includes(archive.schemaVersion) || !record(archive.upstreamInputs) || !record(archive.configuration)) archive = undefined;
  } catch {
    // Verified subscription counts remain usable without archival metadata.
  }
  return { metadata, archive };
}

export function publishedProfile(production, kind) {
  const profile = production?.metadata.profiles[kind];
  if (profile?.kind !== kind || profile.filename !== `${kind}.txt`
      || !availableCount(profile.blockingRules) || !availableCount(profile.exceptionRules)) return undefined;
  return profile;
}

export async function publishedMatches(fetchData, production, kind, localRules) {
  const profile = publishedProfile(production, kind);
  // Inspect only the selected public standalone output and cap the transfer.
  if (!localRules.length || !availableCount(profile?.outputBytes) || profile.outputBytes > 1024 * 1024) return undefined;
  const bytes = await verifiedBytes((path) => fetchData(path, profile.outputBytes), `lists/${kind}.txt`, profile.sha256);
  const wanted = new Set(localRules);
  return new Set(decoder.decode(bytes).split(/\r?\n/).filter((rule) => wanted.has(rule)));
}

const verifiedInput = (input, entry) => input?.url === entry.source && input.license === entry.license
  && input.licenseUrl === entry.licenseUrl && input.attribution === entry.attribution && hex.test(input.sha256);

export function sourceInventory(config, production) {
  const current = config?.feeds ?? {};
  const published = Object.fromEntries(Object.entries(production?.metadata.sources ?? {}).filter(
    ([id, entry]) => kinds.includes(entry?.standaloneKind) && typeof entry.source === 'string'
      && entry.source.startsWith('https://') && /^[a-z][a-z0-9-]*$/.test(id),
  ));
  return [...new Set([...Object.keys(current), ...Object.keys(published)])].sort().map((id) => {
    const main = Object.hasOwn(current, id) ? current[id] : undefined;
    const source = Object.hasOwn(published, id) ? published[id] : undefined;
    const input = production?.archive?.upstreamInputs[id];
    const verified = source && verifiedInput(input, source);
    const pin = main?.review?.sourceSha256;
    const publishedPin = source?.licenseReview?.sourceSha256;
    const reviewedPin = main ? pin : publishedPin;
    const reviewFields = ['evidenceUrl', 'documentSha256', 'copyright', 'notice', 'modifications'];
    const differs = main && source && (main.url !== source.source || main.kind !== source.standaloneKind
      || main.name !== source.name || main.license !== source.license || main.licenseUrl !== source.licenseUrl
      || main.attribution !== source.attribution || main.homepage !== source.homepage || pin !== publishedPin
      || reviewFields.some((field) => main.review?.[field] !== source.licenseReview?.[field]));
    return {
      id, main, source,
      configurationStatus: !config ? 'Unavailable' : main ? 'Registered' : 'Removed from configuration',
      publicationStatus: !production ? 'Unavailable' : !source ? 'Pending publication'
        : !verified ? 'Archive verification unavailable'
          : !main && config ? 'Still published' : differs ? 'Update pending' : 'Verified published',
      publishedSha256: verified ? input.sha256 : undefined,
      publishedRules: verified && availableCount(source.validRules) ? source.validRules : undefined,
      format: verified && ['hosts', 'domains', 'adguard', 'mixed'].includes(source.sourceFormat) ? source.sourceFormat : undefined,
      approval: hex.test(reviewedPin) ? 'Checksum-pinned'
        : main || verified ? 'Legacy approval' : 'Unavailable',
    };
  });
}

export function ruleDetails(rule) {
  const exception = rule.startsWith('@@');
  const native = exception ? rule.slice(2) : rule;
  const regex = /^\/(?:[^/\\]|\\.)+\/(\$\S+)?$/.exec(native);
  const scoped = regex ? Boolean(regex[1]) : native.includes('$');
  const pattern = regex ? native.slice(0, regex[1] ? -regex[1].length : undefined) : native.split('$', 1)[0];
  const scope = regex ? 'Regex' : pattern.includes('*') ? 'Wildcard' : pattern.startsWith('||') ? 'Domain and subdomains'
    : pattern.startsWith('|') ? 'Exact host' : 'Native DNS pattern';
  return { rule, pattern: regex ? pattern : pattern.replace(/^\|{1,2}|\^\|?$|\|$/g, ''),
    scope: scoped ? `${scope} (scoped)` : scope, polarity: exception ? 'Exception' : 'Blocking' };
}

export function selectRules(rows, query, sort) {
  const search = query.trim().toLowerCase();
  const field = ['rule', 'pattern', 'scope', 'polarity'].includes(sort) ? sort : 'rule';
  return rows.filter((entry) => Object.values(entry).some((value) => value.toLowerCase().includes(search)))
    .sort((a, b) => a[field].localeCompare(b[field]) || a.rule.localeCompare(b.rule));
}
