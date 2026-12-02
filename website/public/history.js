import { renderHistoryChart } from './history-chart.js';

const dayMs = 86_400_000;
const timeFormat = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' });
const numbers = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const signed = new Intl.NumberFormat(undefined, { signDisplay: 'exceptZero', maximumFractionDigits: 2 });
const bigBytes = (value) => value < 1024 ? `${numbers.format(value)} B`
  : value < 1048576 ? `${numbers.format(value / 1024)} KiB` : `${numbers.format(value / 1048576)} MiB`;
const axisBytes = (value) => `${value < 0 ? '−' : ''}${bigBytes(Math.abs(value))}`;
const exactBytes = (value) => value < 1024 ? bigBytes(value) : `${bigBytes(value)} (${numbers.format(value)} B)`;
const exactSeconds = (value) => `${(value / 1000).toLocaleString(undefined, { maximumFractionDigits: 3 })} s`;
const seconds = (value) => `${numbers.format(value / 1000)} s`;
const valueOf = (value, format = numbers.format) => Number.isFinite(value) ? format(value) : '—';
const providers = { hagezi: 'HaGeZi', oisd: 'OISD', blocklist: 'Blocklist', allowlist: 'Allowlist' };
const metrics = {
  rules: { label: 'Rules', get: (_record, p) => p ? p.blockingRules + p.exceptionRules : null, format: numbers.format },
  unique: { label: 'Unique blocked domain entries', global: true,
    get: (record) => record.globalStatistics?.uniqueBlockedDomainEntries, format: numbers.format },
  combined: { label: 'Combined blocking rules', global: true,
    get: (record) => record.globalStatistics?.blockingRules
      ?? Object.values(record.profiles).reduce((sum, profile) => sum + profile.blockingRules, 0), format: numbers.format },
  'combined-exceptions': { label: 'Combined exception rules', global: true,
    get: (record) => record.globalStatistics?.exceptionRules
      ?? Object.values(record.profiles).reduce((sum, profile) => sum + profile.exceptionRules, 0), format: numbers.format },
  change: { label: 'Rule-count change', get: (_record, p) => p?.ruleChange, format: signed.format },
  bytes: { label: 'Generated file size', get: (_record, p) => p?.bytes, format: exactBytes, axis: axisBytes, axisUnit: ' B' },
  build: { label: 'Build duration', global: true, get: (record) => record.compilationDurationMs, format: exactSeconds, axis: seconds, axisUnit: ' ms' },
  memory: { label: 'Peak build memory', global: true, get: (record) => record.peakMemoryBytes, format: exactBytes, axis: axisBytes, axisUnit: ' B' },
  archive: { label: 'Source archive size', global: true, get: (record) => record.archiveBytes, format: exactBytes, axis: axisBytes, axisUnit: ' B' },
};
const byId = (id) => document.getElementById(id);
export function dailyPublications(records) {
  return [...new Map(records.map((record) => [record.publishedAt.slice(0, 10), record])).values()];
}

export function publicationsInRange(records, days, now = Date.now()) {
  return records.filter(({ publishedAt }) => {
    const time = Date.parse(publishedAt);
    return time >= now - days * dayMs && time <= now;
  });
}

function table(records, profileId, repository, limit) {
  const rows = records.slice(-limit).reverse().map((record) => {
    const row = document.createElement('tr');
    const profile = record.profiles[profileId];
    const revision = document.createElement('a');
    revision.href = `${repository}/commit/${record.sourceCommit}`;
    revision.textContent = record.sourceCommit.slice(0, 7);
    const delta = valueOf(profile?.ruleChange, signed.format);
    const percent = Number.isFinite(profile?.percentChange) ? ` (${signed.format(profile.percentChange)}%)` : '';
    const values = [timeFormat.format(new Date(record.publishedAt)), revision,
      valueOf(metrics.rules.get(record, profile)), delta + percent, valueOf(profile?.bytes, bigBytes),
      valueOf(record.compilationDurationMs, seconds), valueOf(record.peakMemoryBytes, bigBytes), valueOf(record.archiveBytes, bigBytes)];
    for (const value of values) {
      const cell = document.createElement('td');
      cell.append(value);
      row.append(cell);
    }
    return row;
  });
  if (!rows.length) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 8;
    cell.textContent = 'No publications in the selected range.';
    row.append(cell);
    rows.push(row);
  }
  byId('history-rows').replaceChildren(...rows);
}

function bindHistory(records, configProfiles, repository) {
  const range = byId('history-range');
  const provider = byId('history-provider');
  const profile = byId('history-profile');
  const metric = byId('history-metric');
  const more = byId('history-more');
  const names = new Map(configProfiles);
  const available = new Map();
  for (const record of records) {
    for (const [id, info] of Object.entries(record.profiles)) available.set(id, info.provider);
  }
  for (const id of new Set(available.values())) {
    if (id) provider.add(new Option(providers[id] ?? id, id));
  }

  const aggregation = byId('history-aggregation');
  const compare = byId('history-compare');
  const comparisons = byId('history-comparisons');
  const selected = new Set();
  const label = (id) => names.get(id)?.name ?? id;
  let limit = 20;
  let disposeChart = () => {};
  const selectProfiles = () => {
    const before = profile.value;
    profile.replaceChildren(...[...available].filter(([, id]) =>
      provider.value === 'all' || provider.value === id).map(([id]) => new Option(label(id), id)));
    if ([...profile.options].some((option) => option.value === before)) profile.value = before;
  };
  const comparisonOptions = () => {
    comparisons.replaceChildren(...[...profile.options].filter((option) => option.value !== profile.value).map((option) => {
      const item = document.createElement('label');
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.value = option.value;
      check.checked = selected.has(option.value);
      item.append(check, option.text);
      return item;
    }));
  };
  const render = () => {
    const subset = publicationsInRange(records, Number(range.value));
    const daily = aggregation.value === 'daily';
    const currentMetric = metrics[metric.value];
    const profileIds = [profile.value, ...[...comparisons.querySelectorAll('input:checked')].map((check) => check.value)];
    compare.hidden = currentMetric.global || profile.options.length < 2;
    const series = currentMetric.global ? [{ name: currentMetric.label }]
      : profileIds.map((id) => ({ id, name: label(id) }));
    disposeChart();
    disposeChart = renderHistoryChart(daily ? dailyPublications(subset) : subset, series, currentMetric, daily);
    table(subset, profile.value, repository, limit);
    more.hidden = subset.length <= limit;
  };
  const reset = () => {
    limit = 20;
    render();
  };
  provider.addEventListener('change', () => {
    selectProfiles();
    comparisonOptions();
    reset();
  });
  profile.addEventListener('change', () => {
    comparisonOptions();
    reset();
  });
  range.addEventListener('change', () => {
    aggregation.value = Number(range.value) <= 7 ? 'publication' : 'daily';
    reset();
  });
  comparisons.addEventListener('change', ({ target }) => {
    if (target.checked) selected.add(target.value);
    else selected.delete(target.value);
    render();
  });
  for (const control of [aggregation, metric]) control.addEventListener('change', reset);
  more.addEventListener('click', () => {
    limit += 20;
    render();
    if (more.hidden) byId('history-rows').closest('[tabindex]').focus();
  });
  selectProfiles();
  comparisonOptions();
  render();
}

export async function loadPublicationHistory(production, repository, profiles, statistics) {
  const status = byId('history-status');
  if (statistics.historySha256 === undefined) {
    status.textContent = 'History will appear after a publication records verified data.';
    return;
  }
  try {
    const response = await fetch(`${production}history/publications.json`, { signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error('History unavailable');
    const bytes = await response.arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const hash = [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    if (hash !== statistics.historySha256) throw new Error('History does not match the current publication');
    const { schemaVersion, publications } = JSON.parse(new TextDecoder().decode(bytes));
    if (schemaVersion !== 1 || !Array.isArray(publications) || !publications.length
        || publications.at(-1).publishedAt !== statistics.publishedAt
        || publications.at(-1).sourceCommit !== statistics.sourceCommit) throw new Error('Invalid history');
    bindHistory(publications, profiles, repository);
    byId('history-content').hidden = false;
    status.hidden = true;
  } catch {
    status.textContent = 'Publication history could not be verified. Try refreshing the page.';
  }
}
