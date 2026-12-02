import { createReadStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { downloadSource } from './download-source.js';
import { textLines } from './filter-format.js';
import { prepareSource } from './prepare-source.js';

function percentage(count, total) {
  return total ? Math.round((10000 * count) / total) / 100 : null;
}

export async function analyzeSources(entries, { root, transport } = {}) {
  const started = performance.now();
  if (!Array.isArray(entries) || entries.length < 2 || entries.length > 30) {
    throw new Error('Provide between 2 and 30 sources');
  }
  const names = new Set();
  for (const entry of entries) {
    if (!entry || typeof entry.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(entry.id) || names.has(entry.id)
        || !['adblock', 'hosts'].includes(entry.type) || typeof entry.source !== 'string'
        || !entry.source || /^(?!https:)[a-z]+:\/\//i.test(entry.source)) {
      throw new Error('Each source needs a unique lowercase id, adblock or hosts type, and an HTTPS URL or local path');
    }
    if (entry.source.startsWith('https://')) {
      const url = new URL(entry.source);
      if (url.username || url.password) throw new Error('Analysis URLs must not contain credentials');
    }
    names.add(entry.id);
  }

  const work = await mkdtemp(join(tmpdir(), 'unified-dns-analysis-'));
  const membership = new Map();
  const sources = [];
  let preparationDurationMs = 0;
  let compilationDurationMs = 0;
  try {
    for (const [index, entry] of entries.entries()) {
      const began = performance.now();
      const source = entry.source.startsWith('https://') ? entry.source
        : pathToFileURL(resolve(root ? fileURLToPath(root) : process.cwd(), entry.source)).href;
      const prepared = await prepareSource({ ...entry, source, name: entry.id }, root, work, index, async (url) => {
        const raw = join(work, `download-${index}.txt`);
        return { raw, ...await downloadSource(url, raw, transport) };
      }, { allowMalformed: true }).catch((error) => {
        throw new Error(`Source ${entry.id}: ${error.message}`, { cause: error });
      });
      const { validRules, inputRules, malformedLines, downloadDurationMs } = prepared;
      preparationDurationMs += performance.now() - began;
      compilationDurationMs += prepared.compilerDurationMs;
      if (!validRules) throw new Error(`Source ${entry.id} has no valid rules`);
      const bit = 1 << index;
      let distinctRules = 0;
      for await (const rule of textLines(createReadStream(prepared.filename))) {
        const existing = membership.get(rule) ?? 0;
        if (!(existing & bit)) distinctRules += 1;
        membership.set(rule, existing | bit);
      }
      sources.push({ id: entry.id, source: entry.source, type: entry.type, validRules,
        rejectedRules: inputRules - validRules, malformedLines, distinctRules,
        duplicateInputRules: validRules - distinctRules, exclusiveRules: 0,
        downloadDurationMs: downloadDurationMs ?? null });
    }

    const intersections = entries.map(() => Array(entries.length).fill(0));
    for (const mask of membership.values()) {
      const first = 31 - Math.clz32(mask & -mask);
      if ((mask & (mask - 1)) === 0) sources[first].exclusiveRules += 1;
      for (let left = mask; left; left &= left - 1) {
        const i = 31 - Math.clz32(left & -left);
        for (let right = left & (left - 1); right; right &= right - 1) {
          const j = 31 - Math.clz32(right & -right);
          intersections[i][j] += 1;
        }
      }
    }

    const pairs = sources.flatMap((a, i) => sources.slice(i + 1).map((b, offset) => {
      const shared = intersections[i][i + offset + 1];
      return { a: a.id, b: b.id, shared, aOverlapPercent: percentage(shared, a.distinctRules),
        bOverlapPercent: percentage(shared, b.distinctRules), aOnly: a.distinctRules - shared,
        bOnly: b.distinctRules - shared, combinedRules: a.distinctRules + b.distinctRules - shared };
    }));
    for (const source of sources) {
      source.overlapPercent = percentage(source.distinctRules - source.exclusiveRules, source.distinctRules);
    }
    const combinedRules = membership.size;
    return {
      schemaVersion: 1, method: 'exact normalized DNS rule strings', combinedRules,
      duplicateRulesRemoved: sources.reduce((sum, source) => sum + source.validRules, 0) - combinedRules,
      sharedDistinctRules: combinedRules - sources.reduce((sum, source) => sum + source.exclusiveRules, 0),
      preparationDurationMs: Math.round(preparationDurationMs),
      compilationDurationMs: Math.round(compilationDurationMs),
      durationMs: Math.round(performance.now() - started), peakRssKiB: process.resourceUsage().maxRSS,
      sources, pairs,
    };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
