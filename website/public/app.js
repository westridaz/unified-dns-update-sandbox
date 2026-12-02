import { intervalHours, productionHealth } from './production-health.js';
import { loadPublicationHistory } from './history.js';

const repository = 'https://github.com/westridaz/Unified-DNS';
const api = 'https://api.github.com/repos/westridaz/Unified-DNS';
const production = 'https://raw.githubusercontent.com/westridaz/Unified-DNS/production/';
const number = new Intl.NumberFormat();
const signed = new Intl.NumberFormat(undefined, { signDisplay: 'exceptZero' });
const dateTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
});
const byId = (id) => document.getElementById(id);
const count = (value) => Number.isSafeInteger(value) && value >= 0;
const displayCount = (value) => count(value) ? number.format(value) : 'Unavailable';
const change = (value) => Number.isSafeInteger(value) ? signed.format(value) : 'Unavailable';
const duration = (value) => Number.isFinite(value) && value >= 0
  ? `${number.format(value / 1000)} s` : 'Unavailable';
const size = (value) => count(value) ? `${number.format(Math.round(value / 104857.6) / 10)} MiB` : 'Unavailable';
const isDate = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value));

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function link(label, url) {
  const anchor = element('a', label);
  const target = URL.parse(url);
  if (target?.protocol === 'https:') anchor.href = target.href;
  return anchor;
}

function field(label, value) {
  const group = element('div');
  const description = element('dd');
  description.append(value);
  group.append(element('dt', label), description);
  return group;
}

function utcTime(value) {
  const time = element('time', `${dateTime.format(new Date(value))} UTC`);
  time.dateTime = value;
  time.title = value;
  return time;
}

function tableRow(label, ...values) {
  const row = element('tr');
  const heading = element('th');
  heading.scope = 'row';
  heading.append(label);
  row.append(heading);
  for (const value of values) {
    const cell = element('td');
    cell.append(value);
    row.append(cell);
  }
  return row;
}

async function json(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error('Data request failed');
  return response.json();
}

const themeButton = byId('theme');
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
function setThemeLabel() {
  const theme = document.documentElement.dataset.theme || (systemTheme.matches ? 'dark' : 'light');
  themeButton.textContent = theme === 'dark' ? 'Light theme' : 'Dark theme';
}
try {
  const stored = localStorage.getItem('unified-dns-theme');
  if (stored === 'light' || stored === 'dark') document.documentElement.dataset.theme = stored;
} catch {
  // Theme switching remains usable when storage is disabled.
}
setThemeLabel();
themeButton.hidden = false;
systemTheme.addEventListener('change', setThemeLabel);
themeButton.addEventListener('click', () => {
  const current = document.documentElement.dataset.theme || (systemTheme.matches ? 'dark' : 'light');
  const theme = current === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem('unified-dns-theme', theme);
  } catch {
    // The preference still applies to the current page.
  }
  setThemeLabel();
});

function upstreams(profile, config, sources) {
  const ids = [...new Set([...(profile.sharedSources ?? config.sharedSources), ...profile.sources])];
  return ids.filter((id) => sources[id]?.enabled && URL.parse(sources[id].source)?.protocol === 'https:');
}

function renderProfiles(profiles, config, sources) {
  const metricFields = new Map();
  const cards = profiles.map(([id, profile]) => {
    const feeds = upstreams(profile, config, sources);
    const url = new URL(profile.output, production).href;
    const card = element('article', undefined, 'card');
    card.dataset.provider = profile.kind ?? profile.provider;
    card.dataset.category = profile.purpose;
    const upstream = element('p', 'Upstream: ', 'source');
    for (const [index, feed] of feeds.entries()) {
      if (index) upstream.append(', ');
      upstream.append(link(sources[feed].name, sources[feed].homepage));
    }
    if (!feeds.length) upstream.append('No enabled upstream feed');
    if (profile.publish === false) {
      card.append(element('h4', profile.name), element('p', profile.description), upstream,
        element('p', 'Pending production review. Use the upstream feed for now.', 'notice'));
      return card;
    }

    const metrics = element('dl');
    const blocking = field('Blocking', 'Unavailable');
    const exceptions = field('Exceptions', 'Unavailable');
    const bytes = field('File size', 'Unavailable');
    const delta = element('p', undefined, 'change');
    delta.hidden = true;
    metrics.append(blocking, exceptions, bytes);
    metricFields.set(id, { blocking, exceptions, bytes, delta });
    const copy = element('button', 'Copy subscription URL', 'button primary');
    copy.type = 'button';
    copy.setAttribute('aria-label', `Copy subscription URL for ${profile.name}`);
    const download = link('Download', url);
    download.className = 'button';
    download.setAttribute('aria-label', `Download ${profile.name} rules`);

    const subscription = element('details', undefined, 'subscription');
    const input = element('input');
    input.type = 'url';
    input.value = url;
    input.readOnly = true;
    input.setAttribute('aria-label', `Subscription URL for ${profile.name}`);
    subscription.append(element('summary', 'Show subscription URL'), input);

    copy.addEventListener('click', async () => {
      const status = byId('clipboard-status');
      try {
        await navigator.clipboard.writeText(url);
        status.textContent = `${profile.name} subscription URL copied.`;
        copy.textContent = 'Copied';
        copy.setAttribute('aria-label', `Copied subscription URL for ${profile.name}`);
      } catch {
        subscription.open = true;
        input.focus();
        input.select();
        status.textContent = 'Automatic copying is unavailable. The subscription URL is selected for manual copying.';
      }
    });

    download.addEventListener('click', async (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (download.dataset.loading) return;
      download.dataset.loading = 'true';
      download.textContent = 'Downloading…';
      download.setAttribute('aria-label', `Downloading ${profile.name} rules`);
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
        if (!response.ok) throw new Error('Download failed');
        const objectUrl = URL.createObjectURL(await response.blob());
        const file = element('a');
        file.href = objectUrl;
        file.download = profile.output.split('/').at(-1);
        file.click();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      } catch {
        location.assign(url);
      } finally {
        delete download.dataset.loading;
        download.textContent = 'Download';
        download.setAttribute('aria-label', `Download ${profile.name} rules`);
      }
    });

    const actions = element('div', undefined, 'actions');
    actions.append(copy, download);
    card.append(element('h4', profile.name), element('p', profile.description));
    if (profile.kind) {
      const edit = element('p', undefined, 'actions');
      edit.append(
        link('Edit rules on GitHub', `${repository}/edit/main/custom/${profile.kind}.txt`),
        link('Edit source URLs on GitHub', `${repository}/edit/main/${profile.sourcesFile}`),
      );
      card.append(edit);
    } else {
      card.append(upstream);
    }
    if (profile.kind || profile.provider === 'oisd') {
      const pending = element('p', 'Awaiting the first verified production publication.', 'notice');
      metrics.hidden = actions.hidden = subscription.hidden = true;
      Object.assign(metricFields.get(id), { pending, bulk: [metrics, actions, subscription] });
      card.append(pending);
    }
    card.append(metrics, delta, actions, subscription);
    return card;
  });
  const groups = [
    ['profile-cards', (card) => card.dataset.provider === 'hagezi'],
    ['oisd-profile-cards', (card) => card.dataset.provider === 'oisd' && card.dataset.category !== 'adult-content'],
    ['adult-profile-cards', (card) => card.dataset.category === 'adult-content'],
    ['blocklist-cards', (card) => card.dataset.provider === 'blocklist'],
    ['allowlist-cards', (card) => card.dataset.provider === 'allowlist'],
  ].map(([id, predicate]) => [byId(id), cards.filter(predicate)]);
  for (const [grid, items] of groups) grid.replaceChildren(...items);
  const provider = byId('provider-filter');
  const filterCards = () => {
    const visible = new Set();
    for (const [grid, items] of groups) {
      for (const card of items) card.hidden = provider.value !== 'all' && card.dataset.provider !== provider.value;
      grid.parentElement.hidden = items.every((card) => card.hidden);
      if (!grid.parentElement.hidden) visible.add(grid.closest('[data-profile-group]'));
    }
    for (const section of document.querySelectorAll('[data-profile-group]')) section.hidden = !visible.has(section);
  };
  provider.addEventListener('change', filterCards);
  filterCards();
  return metricFields;
}

function renderSources(profiles, config, sources) {
  const assignments = new Map();
  for (const [, profile] of profiles) {
    for (const id of upstreams(profile, config, sources)) {
      if (!assignments.has(id)) assignments.set(id, []);
      assignments.get(id).push(profile.publish === false ? `${profile.name} (review)` : profile.name);
    }
  }
  const enabled = Object.entries(sources).filter(([, source]) =>
    source.enabled && URL.parse(source.source)?.protocol === 'https:');
  byId('source-list').replaceChildren(...enabled.map(([id, source]) => tableRow(
    link(source.name, source.homepage),
    source.attribution,
    source.category,
    assignments.get(id)?.join(', ') ?? 'Unassigned',
    link(source.license, source.licenseUrl),
  )));
}

function assertRelease(statistics, metadata, profiles) {
  if (statistics?.schemaVersion !== 1 || metadata?.schemaVersion !== 1
      || !isDate(statistics.publishedAt) || !isDate(metadata.updatedAt)
      || statistics.updatedAt !== metadata.updatedAt || !metadata.sources
      || (metadata.globalStatistics !== undefined && (
        !['uniqueBlockedDomainEntries', 'blockingRules', 'exceptionRules', 'subscriptionCount', 'duplicateDomainEntries']
          .every((key) => count(metadata.globalStatistics?.[key]) && metadata.globalStatistics[key] === statistics.globalStatistics?.[key])))
      || !profiles.length || Object.keys(metadata.profiles ?? {}).length !== profiles.length
      || Object.keys(statistics.profiles ?? {}).length !== profiles.length
      || !profiles.every(([id, profile]) => {
        const declared = statistics.profiles?.[id];
        const built = metadata.profiles?.[id];
        return built?.filename === profile.output.split('/').at(-1) && declared
          && /^[a-f0-9]{64}$/.test(built.sha256) && declared.sha256 === built.sha256
          && ['blockingRules', 'exceptionRules', 'outputRules', 'outputBytes'].every((key) =>
            count(built[key]) && built[key] === declared[key])
          && built.outputRules === built.blockingRules + built.exceptionRules;
      })) {
    throw new Error('Published reports do not describe the same supported snapshot');
  }
}

function renderRelease(profiles, sources, { statistics, metadata }, metricFields) {
  for (const [id, { blocking, exceptions, bytes, delta, pending, bulk }] of metricFields) {
    const profile = metadata.profiles[id];
    if (!profile) continue;
    if (pending) {
      pending.hidden = profile.outputRules !== 0;
      pending.textContent = 'This list is empty. Add it in AdGuard Home after it contains a rule.';
      for (const item of bulk) item.hidden = false;
    }
    blocking.lastElementChild.textContent = displayCount(profile.blockingRules);
    exceptions.lastElementChild.textContent = displayCount(profile.exceptionRules);
    bytes.lastElementChild.textContent = size(profile.outputBytes);
    const difference = statistics.profiles[id].changes?.outputRules;
    if (Number.isSafeInteger(difference)) {
      delta.textContent = `Total rule change: ${change(difference)}`;
      delta.hidden = false;
    }
  }
  const maximum = Math.max(1, ...profiles.map(([id]) => metadata.profiles[id].blockingRules));
  const chart = profiles.map(([id, profile]) => {
    const value = metadata.profiles[id].blockingRules;
    const item = element('li');
    const label = element('div', undefined, 'chart-label');
    label.append(element('strong', profile.name), element('span', displayCount(value)));
    const track = element('span', undefined, 'track');
    track.setAttribute('aria-hidden', 'true');
    const bar = element('span', undefined, 'bar');
    bar.style.width = `${(value / maximum) * 100}%`;
    track.append(bar);
    item.append(label, track);
    return item;
  });
  const commit = (sha) => typeof sha === 'string' && /^[a-f0-9]{40}$/.test(sha) ? sha : undefined;
  const source = commit(statistics.sourceCommit);
  const previous = commit(statistics.previousRelease);
  byId('chart').replaceChildren(...chart);
  byId('build-details').replaceChildren(
    field('Compiled on', utcTime(metadata.updatedAt)),
    field('Compilation duration', duration(metadata.compilationDurationMs)),
    field('Peak build memory', size(metadata.peakMemoryBytes)),
    field('Compiler source', source ? link(source.slice(0, 7), `${repository}/commit/${source}`) : 'Unavailable'),
    field('Previous production release', previous ? link(previous.slice(0, 7), `${repository}/tree/${previous}`) : 'Unavailable'),
  );
  byId('metrics').replaceChildren(...profiles.map(([id, profile]) => {
    const built = metadata.profiles[id];
    return tableRow(profile.name, displayCount(built.outputRules), displayCount(built.rejectedRules),
      displayCount(built.duplicateInputRules), change(statistics.profiles[id].changes?.outputRules));
  }));
  byId('downloads').replaceChildren(...Object.entries(metadata.sources).map(([id, entry]) => tableRow(
    sources[id]?.name ?? id,
    typeof entry?.downloadStatus === 'string' ? entry.downloadStatus : 'Unavailable',
    displayCount(entry?.attempts),
    duration(entry?.downloadDurationMs),
  )));
  byId('published').replaceChildren(utcTime(statistics.publishedAt));
  const global = metadata.globalStatistics;
  byId('unique-blocked').textContent = displayCount(global?.uniqueBlockedDomainEntries);
  byId('combined-blocking').textContent = displayCount(global?.blockingRules
    ?? profiles.reduce((sum, [id]) => sum + metadata.profiles[id].blockingRules, 0));
  byId('available-subscriptions').textContent = displayCount(profiles.length);
  byId('stats-status').hidden = true;
  byId('stats-content').hidden = false;
}

function renderHealth(publishedAt, run) {
  const { state, label, message } = productionHealth(publishedAt, run);
  const status = byId('release-state');
  status.textContent = label;
  status.dataset.health = state;
  byId('health-detail').textContent = message;
}

async function initialise() {
  byId('build-interval').textContent = `Every ${intervalHours} hours`;
  const workflow = json(`${api}/actions/workflows/production.yml/runs?branch=main&status=completed&per_page=1`)
    .then((response) => response?.workflow_runs?.[0]).catch(() => undefined);
  void json(`${api}/releases/latest`).then((release) => {
    if (!release.draft && !release.prerelease && /^v?\d+\.\d+\.\d+$/.test(release.tag_name)) {
      byId('stable-version').replaceChildren(link(release.tag_name, `${repository}/releases/tag/${release.tag_name}`));
    }
  }).catch(() => {});
  let publishedAt;
  const reports = Promise.all([json(`${production}statistics.json`), json(`${production}lists/metadata.json`)])
    .then(([statistics, metadata]) => ({ statistics, metadata }), () => undefined);
  try {
    const [config, sources] = await Promise.all([json('./config/profiles.json'), json('./config/sources.json')]);
    const profiles = Object.entries(config.profiles);
    const metricFields = renderProfiles(profiles, config, sources);
    renderSources(profiles, config, sources);
    const release = await reports;
    if (!release) {
      showUnavailable();
      return;
    }
    try {
      const published = profiles.filter(([id, profile]) =>
        profile.publish !== false && Object.hasOwn(release.metadata?.profiles ?? {}, id));
      assertRelease(release.statistics, release.metadata, published);
      renderRelease(published, sources, release, metricFields);
      publishedAt = release.statistics.publishedAt;
      await loadPublicationHistory(production, repository, profiles, release.statistics);
    } catch {
      showUnavailable();
    }
  } catch {
    byId('config-error').hidden = false;
    byId('source-error').hidden = false;
    showUnavailable();
  } finally {
    renderHealth(publishedAt, await workflow);
  }
}

function showUnavailable() {
  for (const id of ['unique-blocked', 'combined-blocking', 'available-subscriptions']) byId(id).textContent = 'Unavailable';
  byId('published').textContent = 'Unavailable';
  byId('stats-status').textContent = 'Published statistics could not be loaded or matched to the release metadata. Try refreshing the page or open the published report below.';
  byId('stats-status').hidden = false;
  byId('stats-content').hidden = true;
}

initialise();
