import { createReadStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { stageLists } from './compilation.js';
import { isComment, textLines } from './filter-format.js';
import { validateProfile } from './production.js';

export function trialConfiguration(configuration, id, candidateId, candidate) {
  if (!candidateId) return configuration;
  if (Object.hasOwn(configuration.sources, candidateId)) throw new Error(`Trial source ID already exists: ${candidateId}`);
  const { profileConfig, sources } = configuration;
  const profile = profileConfig.profiles[id];
  return {
    sources: { ...sources, [candidateId]: candidate },
    profileConfig: {
      ...profileConfig,
      profiles: { ...profileConfig.profiles, [id]: { ...profile, sources: [...profile.sources, candidateId] } },
    },
  };
}

export async function compileTrialProfile({ root, configuration, id, directory, snapshots, updatedAt }) {
  const started = performance.now();
  await mkdir(directory);
  const transport = {
    fetch: async (url) => {
      if (!Object.hasOwn(snapshots, url)) throw new Error(`Missing frozen source: ${url}`);
      return new Response(Readable.toWeb(createReadStream(snapshots[url])));
    },
    attempts: 1,
  };
  const { stats, outputs } = await stageLists({
    root, configuration, ids: [id], directory, outputDirectory: directory,
    transport, production: updatedAt, log: () => {},
  });
  const { staged } = outputs[0];
  const profile = stats.profiles[id];
  await validateProfile(staged, profile);
  return {
    staged, profile, sources: stats.sources,
    elapsedMs: Math.round(performance.now() - started), peakRssKiB: process.resourceUsage().maxRSS,
  };
}

export async function readTrialRules(file) {
  const rules = new Set();
  for await (const line of textLines(createReadStream(file))) {
    if (line && !isComment(line)) rules.add(line);
  }
  return rules;
}

function plain(rule) {
  const match = /^(?:@@)?(\|{1,2})([a-z0-9-]+(?:\.[a-z0-9-]+)+)\^$/i.exec(rule);
  return match && { domain: match[2].toLowerCase(), suffix: match[1] === '||' };
}

function parents(domain) {
  const result = [];
  for (let dot = domain.indexOf('.'); dot !== -1; dot = domain.indexOf('.', dot + 1)) {
    result.push(domain.slice(dot + 1));
  }
  return result;
}

function scopes(rules, exceptions) {
  const exact = new Set();
  const suffix = new Set();
  for (const rule of rules) {
    if (rule.startsWith('@@') !== exceptions) continue;
    const scope = plain(rule);
    if (scope) (scope.suffix ? suffix : exact).add(scope.domain);
  }
  return { exact, suffix };
}

function fullCoverage(scope, index) {
  return index.suffix.has(scope.domain) || parents(scope.domain).some((name) => index.suffix.has(name))
    || (!scope.suffix && index.exact.has(scope.domain));
}

function intersectionCount(blockers, exceptions) {
  if (!exceptions.size) return { affected: 0, unclassified: 0 };
  const index = scopes(exceptions, true);
  const ancestors = new Set();
  for (const rule of exceptions) {
    const scope = plain(rule);
    if (scope) for (const parent of parents(scope.domain)) ancestors.add(parent);
  }
  let affected = 0;
  let unclassified = 0;
  for (const rule of blockers) {
    if (rule.startsWith('@@')) continue;
    const scope = plain(rule);
    if (!scope) unclassified += 1;
    else if (fullCoverage(scope, index) || (scope.suffix
      && (index.exact.has(scope.domain) || ancestors.has(scope.domain)))) affected += 1;
  }
  return { affected, unclassified };
}

export function compareTrialRules(baseline, experiment, candidate) {
  const additions = experiment.difference(baseline);
  const removals = baseline.difference(experiment);
  const sourceOverlap = candidate.intersection(baseline).size;
  const addedExceptions = new Set();
  const existingExceptions = new Set([...baseline].filter((rule) => rule.startsWith('@@')));
  const baselineBlocks = scopes(baseline, false);
  const experimentBlocks = scopes(experiment, false);
  const addedBlockingCoverage = { alreadyCovered: 0, addsScope: 0, unclassified: 0 };
  const removedBlockingCoverage = { stillCovered: 0, losesScope: 0, unclassified: 0 };
  for (const rule of additions) {
    if (rule.startsWith('@@')) {
      addedExceptions.add(rule);
      continue;
    }
    const scope = plain(rule);
    if (!scope) addedBlockingCoverage.unclassified += 1;
    else if (fullCoverage(scope, baselineBlocks)) addedBlockingCoverage.alreadyCovered += 1;
    else addedBlockingCoverage.addsScope += 1;
  }
  let removedExceptions = 0;
  for (const rule of removals) {
    if (rule.startsWith('@@')) {
      removedExceptions += 1;
      continue;
    }
    const scope = plain(rule);
    if (!scope) removedBlockingCoverage.unclassified += 1;
    else if (fullCoverage(scope, experimentBlocks)) removedBlockingCoverage.stillCovered += 1;
    else removedBlockingCoverage.losesScope += 1;
  }
  return {
    exactOverlap: baseline.intersection(experiment).size,
    candidateExactOverlap: sourceOverlap,
    candidateDistinctRules: candidate.size,
    candidateOnlyRules: candidate.size - sourceOverlap,
    candidateExactRulesInAdditions: candidate.intersection(additions).size,
    candidateExceptionRules: [...candidate].filter((rule) => rule.startsWith('@@')).length,
    addedBlockingRules: additions.size - addedExceptions.size,
    addedExceptionRules: addedExceptions.size,
    removedBlockingRules: removals.size - removedExceptions,
    removedExceptionRules: removedExceptions,
    addedBlockingCoverage, removedBlockingCoverage,
    baselineBlockersIntersectingAddedExceptions: intersectionCount(baseline, addedExceptions),
    addedBlockersIntersectingBaselineExceptions: intersectionCount(additions, existingExceptions),
    unclassifiedAddedExceptions: [...addedExceptions].filter((rule) => !plain(rule)).length,
    unclassifiedBaselineExceptions: [...existingExceptions].filter((rule) => !plain(rule)).length,
  };
}
