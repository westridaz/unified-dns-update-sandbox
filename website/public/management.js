import { availableCount, kinds, publishedMatches, publishedProfile, readConfiguration, readProduction,
  ruleDetails, safePublicLink, selectRules, sourceInventory } from './management-data.js';

const byId = (id) => document.getElementById(id);
const productionBase = 'https://raw.githubusercontent.com/westridaz/Unified-DNS/production/';
const mainBase = 'https://github.com/westridaz/Unified-DNS/blob/main/';
const names = { blocklist: 'Blocklist', allowlist: 'Allowlist' };
const number = new Intl.NumberFormat();
const count = (value) => availableCount(value) ? number.format(value) : 'Unavailable';
const pageSize = 40;

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

async function fetchBytes(base, path, limit = 2 * 1024 * 1024) {
  const response = await fetch(base + path, { signal: AbortSignal.timeout(12000), credentials: 'omit', redirect: 'error' });
  if (!response.ok || !response.body) throw new Error('Data unavailable');
  const chunks = [];
  let size = 0;
  const reader = response.body.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error('Data size limit exceeded');
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

const productionFetch = (path, limit) => fetchBytes(productionBase, path, limit);

function linkOrText(value) {
  if (typeof value !== 'string' || !value) return document.createTextNode('Unavailable');
  const href = safePublicLink(value);
  if (!href) return document.createTextNode(value);
  const a = element('a', value);
  a.href = href;
  return a;
}

function copyButton(label, value, id) {
  const button = element('button', label);
  button.type = 'button';
  button.className = 'button quiet';
  button.setAttribute('aria-label', `${label} for ${id}`);
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(value);
      byId('management-copy-status').textContent = `${label === 'Copy ID' ? 'Source ID' : 'Source URL'} copied for ${id}.`;
    } catch {
      byId('management-copy-status').textContent = 'Clipboard unavailable. Select and copy the displayed value.';
    }
  });
  return button;
}

function feedCard(feed) {
  const { id, main, source } = feed;
  const entry = main ?? source;
  const url = main?.url ?? source?.source;
  const card = element('article');
  card.className = 'management-feed';
  card.append(element('h4', typeof entry.name === 'string' ? entry.name : id));
  const controls = element('div');
  controls.className = 'actions';
  controls.append(copyButton('Copy ID', id, id));
  if (safePublicLink(url)) controls.append(copyButton('Copy URL', url, id));
  card.append(controls);
  const details = element('dl');
  const fields = [
    ['Source ID', id], ['Source URL', linkOrText(url)], ['Subscription', names[main?.kind ?? source?.standaloneKind]],
    ['Configuration', feed.configurationStatus], ['Publication', feed.publicationStatus],
    ['Source format', ({ hosts: 'Hosts', domains: 'Plain domains', adguard: 'AdGuard Home', mixed: 'Mixed DNS formats' })[feed.format]],
    ['License', typeof entry.license === 'string' ? entry.license : undefined],
    ['Attribution', typeof entry.attribution === 'string' ? entry.attribution : undefined],
    ['Publisher homepage', linkOrText(entry.homepage)],
    ['Approval', feed.approval], ['Reviewed checksum', main ? main.review?.sourceSha256 : source?.licenseReview?.sourceSha256],
    ['Published checksum', feed.publishedSha256], ['Verified published source rules', count(feed.publishedRules)],
    ...(main && source && main.url !== source.source ? [['Previous published URL', linkOrText(source.source)]] : []),
  ];
  for (const [label, value] of fields) {
    const group = element('div');
    const dd = element('dd');
    dd.append(value instanceof Node || typeof value === 'string' ? value : 'Unavailable');
    group.append(element('dt', label), dd);
    details.append(group);
  }
  card.append(details);
  return card;
}

function renderOverview(config, production) {
  const profiles = kinds.map((kind) => publishedProfile(production, kind));
  for (const kind of kinds) {
    const local = config?.profiles[kind];
    const feeds = config && Object.values(config.feeds).filter((entry) => entry.kind === kind).length;
    byId(`management-local-${kind}`).textContent = count(local?.invalidLines ? undefined : local?.rules.length);
    byId(`management-feeds-${kind}`).textContent = count(feeds);
  }
  for (const [id, field] of [['blocks', 'blockingRules'], ['exceptions', 'exceptionRules']]) {
    byId(`management-${id}`).textContent = count(profiles.every(Boolean)
      ? profiles.reduce((sum, profile) => sum + profile[field], 0) : undefined);
  }
  const revision = /^[a-f0-9]{40}$/.test(config?.revision) ? config.revision.slice(0, 7) : null;
  const deployed = config ? `Main configuration from the deployed site${revision ? ` (${revision})` : ''}.`
    : 'Main configuration unavailable.';
  const timestamp = Date.parse(production?.metadata.updatedAt);
  const verified = production ? `Production metadata verified${Number.isFinite(timestamp) ? ` at ${new Date(timestamp).toISOString().slice(0, 16).replace('T', ' ')} UTC` : ''}.`
    : 'Production metadata unavailable or checksum verification failed.';
  const age = Number.isFinite(timestamp) && Date.now() - timestamp > 12 * 3600000
    ? ' The published snapshot is over 12 hours old. An unchanged build can retain it.' : '';
  const archive = production && !production.archive ? ' Source archive details are unavailable or could not be verified.' : '';
  byId('management-state').textContent = `${deployed} ${verified}${age}${archive}`;
  const inventory = sourceInventory(config, production);
  byId('management-feeds').replaceChildren(...inventory.map(feedCard));
  byId('management-feed-state').textContent = inventory.length
    ? `${number.format(inventory.length)} source ${inventory.length === 1 ? 'record' : 'records'} across configuration and production.`
    : config && production ? 'No registered or published standalone sources.' : 'Source inventory unavailable.';
}

function manageRules(config, production) {
  const data = Object.fromEntries(kinds.map((kind) => [kind, config?.profiles[kind].rules.map(ruleDetails) ?? []]));
  const matches = new Map();
  let selected = [];
  let page = 0;
  function paint() {
    const kind = byId('management-kind').value;
    const local = config?.profiles[kind];
    const published = matches.get(kind);
    const start = page * pageSize;
    const rows = selected.slice(start, start + pageSize).map((rule) => {
      const row = element('tr');
      const heading = element('th');
      heading.scope = 'row';
      heading.append(element('code', rule.rule));
      row.append(heading);
      for (const value of [rule.pattern, rule.scope, rule.polarity,
        published instanceof Set ? published.has(rule.rule) ? 'Present in snapshot' : 'Absent from snapshot'
          : published === 'loading' ? 'Checking' : 'Unavailable']) row.append(element('td', value));
      return row;
    });
    byId('management-rule-rows').replaceChildren(...rows);
    byId('management-table').hidden = !rows.length;
    byId('management-pages').hidden = selected.length <= pageSize;
    byId('management-prev').disabled = page === 0;
    byId('management-next').disabled = start + pageSize >= selected.length;
    const archivedInput = production?.archive?.configuration[`custom/${kind}.txt`];
    byId('management-input-status').textContent = local && /^[a-f0-9]{64}$/.test(archivedInput)
      ? archivedInput === local.sha256 ? 'The local input matches the published archive.'
        : 'The deployed local input differs from the published archive.'
      : 'Published local input comparison unavailable.';
    const message = !local ? 'Local rules unavailable.' : !data[kind].length
      ? 'No local rules in this subscription.' : !rows.length
        ? 'No rules match your search.' : `Showing ${number.format(start + 1)}–${number.format(start + rows.length)} of ${number.format(selected.length)} rules.`;
    byId('management-rule-state').textContent = message + (local?.invalidLines
      ? ` ${count(local.invalidLines)} invalid input lines could not be displayed.` : '');
  }

  function select() {
    const kind = byId('management-kind').value;
    const input = byId('management-input');
    input.href = `${mainBase}custom/${kind}.txt`;
    input.textContent = `View ${names[kind]} input`;
    selected = selectRules(data[kind], byId('management-search').value, byId('management-sort').value);
    page = 0;
    if (data[kind].length && !matches.has(kind)) {
      matches.set(kind, 'loading');
      void publishedMatches(productionFetch, production, kind, config.profiles[kind].rules)
        .then((result) => matches.set(kind, result), () => matches.set(kind, undefined))
        .then(() => { if (byId('management-kind').value === kind) paint(); });
    }
    paint();
  }

  for (const [id, event] of [['management-kind', 'change'], ['management-search', 'input'], ['management-sort', 'change']]) {
    byId(id).addEventListener(event, select);
  }
  byId('management-prev').addEventListener('click', () => { page -= 1; paint(); });
  byId('management-next').addEventListener('click', () => { page += 1; paint(); });
  select();
}

const section = byId('management');
async function load() {
  const [config, production] = await Promise.all([
    fetchBytes('./config/', 'management.json').then(readConfiguration).catch(() => undefined),
    readProduction(productionFetch).catch(() => undefined),
  ]);
  renderOverview(config, production);
  manageRules(config, production);
}

if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    void load();
  }, { rootMargin: '200px' });
  observer.observe(section);
} else {
  void load();
}
