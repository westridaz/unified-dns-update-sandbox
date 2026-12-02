import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { loadConfiguration } from '../scripts/configuration.js';
import { isComment, normalizeStandaloneRule, textLines } from '../scripts/filter-format.js';

export async function managementConfiguration(root, revision) {
  const { sources, profileConfig } = await loadConfiguration(root);
  const profiles = {};
  const feeds = {};
  for (const kind of ['blocklist', 'allowlist']) {
    const localPath = `custom/${kind}.txt`;
    const bytes = await readFile(new URL(localPath, root));
    const rules = new Set();
    let invalidLines = 0;
    for await (const line of textLines([bytes])) {
      if (!line || isComment(line)) continue;
      try {
        rules.add(normalizeStandaloneRule(line, kind)[0]);
      } catch {
        invalidLines += 1;
      }
    }
    profiles[kind] = { rules: [...rules].sort(), invalidLines,
      sha256: createHash('sha256').update(bytes).digest('hex') };
    for (const id of profileConfig.profiles[kind].sources) {
      const entry = sources[id];
      if (!entry.enabled || !entry.source.startsWith('https://')) continue;
      feeds[id] = {
        name: entry.name, url: entry.source, kind, license: entry.license, licenseUrl: entry.licenseUrl,
        attribution: entry.attribution, homepage: entry.homepage, review: entry.licenseReview,
      };
    }
  }
  return { schemaVersion: 1, revision, profiles, feeds };
}
