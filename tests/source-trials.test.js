import assert from 'node:assert/strict';
import test from 'node:test';
import { compareTrialRules } from '../scripts/source-trials.js';

test('coverage and exception intersections respect exact matches and DNS label boundaries', () => {
  const baseline = new Set([
    '||covered.example^', '|narrow.example^', '||blocked.example^',
    '@@||allow.example^', '||obsolete.example^',
  ]);
  const candidate = new Set([
    '|sub.covered.example^', '||narrow.example^', '||notcovered.example^',
    '||sub.allow.example^', '@@|child.blocked.example^', '@@/pattern/', '/pattern/',
  ]);
  const experiment = baseline.union(candidate);
  experiment.delete('|narrow.example^');
  experiment.delete('||obsolete.example^');

  const result = compareTrialRules(baseline, experiment, candidate);
  assert.equal(result.exactOverlap, 3);
  assert.equal(result.candidateExactOverlap, 0);
  assert.equal(result.candidateExactRulesInAdditions, 7);
  assert.equal(result.addedBlockingRules, 5);
  assert.equal(result.addedExceptionRules, 2);
  assert.deepEqual(result.addedBlockingCoverage, { alreadyCovered: 1, addsScope: 3, unclassified: 1 });
  assert.deepEqual(result.removedBlockingCoverage, { stillCovered: 1, losesScope: 1, unclassified: 0 });
  assert.deepEqual(result.baselineBlockersIntersectingAddedExceptions, { affected: 1, unclassified: 0 });
  assert.deepEqual(result.addedBlockersIntersectingBaselineExceptions, { affected: 1, unclassified: 1 });
  assert.equal(result.unclassifiedAddedExceptions, 1);
});
