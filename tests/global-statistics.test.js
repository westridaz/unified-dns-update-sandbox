import assert from 'node:assert/strict';
import test from 'node:test';
import { blockedDomainEntry, domainEntries, validGlobalStatistics } from '../scripts/global-statistics.js';
import { productionHealth } from '../website/public/production-health.js';

test('literal block entries retain domain labels and exclude complex or non-blocking forms', () => {
  for (const rule of ['|Example.COM^', '||example.com.^', '0.0.0.0 example.com', '::1 example.com', '||example.com^$important']) {
    assert.equal(blockedDomainEntry(rule), 'example.com');
  }
  assert.equal(blockedDomainEntry('||sub.example.com^'), 'sub.example.com');
  for (const rule of ['@@||example.com^', '||*.example.com^', '/example\\.com/', '||example.*^',
    '||example.com^$badfilter', '1.2.3.4 example.com']) {
    assert.equal(blockedDomainEntry(rule), undefined);
  }
});

test('global totals deduplicate each hostname within a subscription and across subscriptions', () => {
  const aggregate = domainEntries();
  for (const rule of ['||example.com^', '|EXAMPLE.COM^', '||sub.example.com^', '||*.example.com^']) {
    aggregate.add(rule, 'one');
  }
  aggregate.add('0.0.0.0 example.com', 'two');
  aggregate.add('||example.com^', 'three');
  const profiles = { one: { blockingRules: 4, exceptionRules: 1 }, two: { blockingRules: 1, exceptionRules: 0 },
    three: { blockingRules: 1, exceptionRules: 0 } };
  const expected = { uniqueBlockedDomainEntries: 2, duplicateDomainEntries: 2,
    blockingRules: 6, exceptionRules: 1, subscriptionCount: 3 };
  assert.deepEqual(aggregate.finish(profiles), expected);
  assert(validGlobalStatistics(expected, profiles));
  assert(!validGlobalStatistics({ ...expected, blockingRules: 7 }, profiles));
});

test('health uses completed production evidence and accepts a successful unchanged run', () => {
  const now = Date.parse('2026-12-02T18:00:00Z');
  const old = '2026-11-30T00:00:00Z';
  const recent = '2026-12-02T17:00:00Z';
  const run = { status: 'completed', head_branch: 'main', updated_at: recent, conclusion: 'success' };
  assert.equal(productionHealth(old, run, now).label, 'Operational');
  assert.equal(productionHealth(old, { ...run, updated_at: old }, now).label, 'Publication stale');
  assert.equal(productionHealth(old, undefined, now).label, 'Publication stale');
  assert.equal(productionHealth(recent, undefined, now).label, 'Health unavailable');
  assert.equal(productionHealth(undefined, run, now).label, 'Publication unavailable');
  assert.equal(productionHealth(recent, { ...run, conclusion: 'cancelled' }, now).label, 'Health unavailable');
  assert.equal(productionHealth(recent, { ...run, conclusion: 'failure', head_branch: 'topic' }, now).label, 'Health unavailable');
  assert.equal(productionHealth(recent, { ...run, conclusion: 'failure' }, now).label, 'Workflow failed');
});
