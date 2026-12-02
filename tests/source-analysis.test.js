import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { analyzeSources } from '../scripts/source-analysis.js';
import { healthMarkdown, sourceSize } from '../scripts/statistics.js';

test('analysis preserves exact syntax and counts pairwise and exclusive rules', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'unified-dns-analysis-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const files = {
    a: '||shared.example^\n||shared.example^\n||a.example^\n||com^\n<invalid>\n',
    b: '||shared.example^\n@@||a.example^\n||b.example^\n',
    c: '0.0.0.0 shared.example\n0.0.0.0 c.example\n',
  };
  await Promise.all(Object.entries(files).map(([name, body]) => writeFile(join(directory, name), body)));
  const entries = Object.keys(files).map((id) => ({ id, type: id === 'c' ? 'hosts' : 'adblock', source: id }));
  const root = pathToFileURL(directory + '/');
  const result = await analyzeSources(entries, { root });
  assert.equal(result.combinedRules, 6);
  assert.equal(result.duplicateRulesRemoved, 2);
  assert.equal(result.sharedDistinctRules, 1);
  assert.deepEqual(result.sources.map((s) => [s.validRules, s.exclusiveRules]), [[3, 1], [3, 2], [2, 2]]);
  assert.equal(result.sources[0].rejectedRules, 1);
  assert.equal(result.sources[0].malformedLines, 1);
  assert.deepEqual(result.pairs[0], { a: 'a', b: 'b', shared: 1, aOverlapPercent: 50,
    bOverlapPercent: 33.33, aOnly: 1, bOnly: 2, combinedRules: 4 });
  assert.equal(result.pairs[1].shared, 0);
  assert(result.peakRssKiB > 0);
  await assert.rejects(analyzeSources([entries[0], entries[0]], { root }), /unique lowercase id/);
});

test('size anomalies use the matching last release source and health reports escape malformed errors', () => {
  const source = 'https://fixture.example/filter.txt';
  const previous = { source, validRules: 100 };
  const ratio = { minimum: 0.5, maximum: 1.5 };
  assert.equal(sourceSize(source, 49, previous, ratio).sizeStatus, 'small');
  assert.equal(sourceSize(source, 151, previous, ratio).sizeStatus, 'large');
  assert.equal(sourceSize(source, 50, previous, ratio).sizeStatus, 'normal');
  assert.equal(sourceSize(source + '?next', 1, previous, ratio).sizeStatus, 'no baseline');

  const markdown = healthMarkdown([{
    id: 'fixture', status: 'unavailable', attempts: 2, downloadDurationMs: 42,
    failures: [{ attempt: 1, reason: 'HTTP 503' }, { attempt: 2, reason: 'HTTP 503' }],
  }], '<script>|Failure\nnew line');
  assert.match(markdown, /unavailable \| 2 \| 42/);
  assert.match(markdown, /Attempt 1: HTTP 503 \/ Attempt 2: HTTP 503/);
  assert.match(markdown, /&lt;script&gt;&#124;Failure new line/);
});
