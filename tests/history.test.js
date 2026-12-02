import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { appendPublication, publicationRecord, readHistory, validateHistory, writeHistory } from '../scripts/history.js';
import { axisTicks } from '../website/public/history-chart.js';
import { dailyPublications, publicationsInRange } from '../website/public/history.js';

const sourceCommit = 'a'.repeat(40);
const providers = ['light', 'normal', 'pro', 'ultimate', 'security'];
const standalone = ['blocklist', 'allowlist'];
const oisd = ['oisd-big', 'oisd-small', 'oisd-nsfw', 'oisd-nsfw-small'];

function statistics(publishedAt, ids = providers) {
  return {
    publishedAt, sourceCommit, compilationDurationMs: 42, sources: {},
    profiles: Object.fromEntries(ids.map((id) => {
      const kind = standalone.includes(id) ? id : undefined;
      const blockingRules = kind ? 0 : 20;
      return [id, { kind, blockingRules, exceptionRules: 0, outputRules: blockingRules,
        outputBytes: 120, changes: kind ? { outputRules: 0 } : { outputRules: 5 } }];
    })),
  };
}

test('retains the latest 365 UTC days and derives daily observations', () => {
  const oldest = publicationRecord(statistics('2025-01-01T23:59:59.999Z'));
  const earliest = publicationRecord(statistics('2025-01-02T00:00:00.000Z'));
  const latest = publicationRecord(statistics('2026-01-01T01:00:00.000Z'));
  const later = publicationRecord(statistics('2026-01-01T23:30:00.000Z'));
  const history = appendPublication([oldest, earliest, latest], later);
  assert.deepEqual(history.publications, [earliest, latest, later]);
  assert.deepEqual(dailyPublications(history.publications), [earliest, later]);
  assert.deepEqual(appendPublication(history.publications, later), history);
  assert.throws(() => appendPublication(history.publications, latest), /timestamp must advance/);
});

test('accepts mixed profile counts and handles zero-rule baselines and absent measurements', () => {
  const five = publicationRecord(statistics('2025-12-01T00:00:00.000Z'));
  const seven = publicationRecord(statistics('2025-12-02T00:00:00.000Z', [...providers, ...standalone]));
  const stats = statistics('2025-12-03T00:00:00.000Z', [...providers, ...standalone, ...oisd]);
  stats.peakMemoryBytes = 8192;
  stats.profiles['oisd-big'].changes = null;
  const eleven = publicationRecord(stats, 1234);
  const history = appendPublication([five, seven], eleven);
  assert.deepEqual(validateHistory(history), [five, seven, eleven]);
  assert.equal(five.profiles.blocklist, undefined);
  assert.equal(seven.profiles.blocklist.blockingRules, 0);
  assert.equal(seven.profiles.blocklist.ruleChange, 0);
  assert.equal(seven.profiles.blocklist.percentChange, null);
  assert.equal(eleven.profiles['oisd-big'].ruleChange, null);
  assert.equal(eleven.profiles.light.percentChange, 100 / 3);
  assert.equal(five.peakMemoryBytes, null);
  assert.equal(eleven.peakMemoryBytes, 8192);
  assert.equal(eleven.archiveBytes, 1234);
});

test('rejects malformed, unordered, duplicate, and expired history', () => {
  const first = publicationRecord(statistics('2025-12-01T00:00:00.000Z'));
  const second = publicationRecord(statistics('2025-12-02T00:00:00.000Z'));
  for (const publications of [[], [first, first], [second, first], [{ ...first, peakMemoryBytes: -1 }],
    [{ ...first, publishedAt: '2024-01-01T00:00:00.000Z' }, second]]) {
    assert.throws(() => validateHistory({ schemaVersion: 1, publications }), /Invalid production publication history/);
  }
  assert.throws(() => validateHistory({ schemaVersion: 2, publications: [first] }), /Invalid production publication history/);
});

test('checksums history and binds it to the published statistics report', async (t) => {
  const release = await mkdtemp(join(tmpdir(), 'unified-dns-history-'));
  t.after(() => rm(release, { recursive: true, force: true }));
  assert.equal(await readHistory(release), undefined);
  const stats = statistics('2025-12-01T00:00:00.000Z');
  const first = publicationRecord(stats);
  stats.historySha256 = await writeHistory(release, appendPublication([], first));
  await writeFile(join(release, 'statistics.json'), JSON.stringify(stats));
  assert.deepEqual(await readHistory(release), [first]);
  await writeFile(join(release, 'history/publications.json'), '{}');
  await assert.rejects(readHistory(release), /checksum mismatch/);
  await rm(join(release, 'history'), { recursive: true });
  await assert.rejects(readHistory(release), /Missing production history directory/);
});

test('rolling ranges include separate same-day publications and exclude future records', () => {
  const records = ['2026-12-01T22:59:59Z', '2026-12-01T23:00:00Z', '2026-12-02T03:00:00Z',
    '2026-12-02T07:00:00Z', '2026-12-03T00:00:00Z'].map((publishedAt) => ({ publishedAt }));
  const now = Date.parse('2026-12-02T23:00:00Z');
  assert.deepEqual(publicationsInRange(records, 1, now), records.slice(1, 4));
  assert.deepEqual(publicationsInRange(records, 7, now), records.slice(0, 4));
  assert.deepEqual(dailyPublications(publicationsInRange(records, 7, now)), [records[1], records[3]]);
});

test('history grid keeps a nonzero plotting span for flat and zero values', () => {
  for (const measurement of [0, 163, 850174]) {
    const ticks = axisTicks(measurement, measurement);
    assert(ticks[0] < measurement && ticks.at(-1) > measurement);
  }
  const changes = axisTicks(-250, 163);
  assert(changes[0] <= -250 && changes.at(-1) >= 163);
  assert(changes.includes(0));
});

test('publication history preserves legacy records and validates new global counts', () => {
  const older = publicationRecord(statistics('2026-12-01T01:00:00.000Z'));
  const current = statistics('2026-12-01T02:00:00.000Z');
  current.globalStatistics = { uniqueBlockedDomainEntries: 10, duplicateDomainEntries: 5,
    blockingRules: 100, exceptionRules: 0, subscriptionCount: 5 };
  const newer = publicationRecord(current);
  const history = appendPublication([older], newer);
  assert.equal(history.publications[0].globalStatistics, undefined);
  assert.deepEqual(history.publications[1].globalStatistics, current.globalStatistics);
  const bad = { ...newer, globalStatistics: { ...newer.globalStatistics, exceptionRules: 1 } };
  assert.throws(() => appendPublication([older], bad), /Invalid production publication history/);
});
