import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { stageLists } from '../scripts/compilation.js';

const kinds = ['blocklist', 'allowlist'];
const politie = 'https://politie-dns.fournine.nl/politie-adguard.txt';
const lines = (text) => text.trimEnd().split('\n');
const rules = (text) => lines(text).filter((line) => line && !line.startsWith('!'));

for (const count of [0, 1, 5, 100]) {
  test(`standalone headers and attribution with ${count} external sources per list`, async (t) => {
    const directory = await mkdtemp(join(tmpdir(), 'unified-dns-attribution-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const root = pathToFileURL(directory + '/');
    const profiles = {};
    const sources = {};
    const responses = new Map();
    const common = { type: 'adblock', enabled: true, homepage: 'https://example.com/',
      attribution: 'Fixture contributor', license: 'GPL-3.0', licenseUrl: 'https://www.gnu.org/licenses/gpl-3.0.html' };
    await mkdir(join(directory, 'custom'));
    for (const kind of kinds) {
      const prefix = kind === 'allowlist' ? '@@' : '';
      const name = kind === 'allowlist' ? 'Allowlist' : 'Blocklist';
      profiles[kind] = { kind, name, description: `Independent AdGuard Home ${kind}.`,
        sources: [kind], output: `lists/${kind}.txt` };
      sources[kind] = { ...common, name, source: `custom/${kind}.txt`, standaloneKind: kind };
      await writeFile(new URL(sources[kind].source, root), `${prefix}||local.example.com^\n`);
      for (let index = 0; index < count; index += 1) {
        const id = `${kind}-${index}`;
        const url = kind === 'blocklist' && index === 0 ? politie : `https://example.com/${id}.txt`;
        sources[id] = { ...common, name: `Fixture ${id}`, source: url, standaloneKind: kind };
        profiles[kind].sources.push(id);
        const legal = index === 0 ? '! Copyright Fixture\n! License: GPL-3.0\n! Modified by Fixture\n! Onbekende kennisgeving\n' : '';
        const dutch = url === politie ? '! Gegenereerd: 2026-12-01\n! Unieke domeinen: 163\n' : '';
        responses.set(url, `! Title: Oorspronkelijke titel ${id}\n! Version: 1.0\n${legal}${dutch}${prefix}||${id}.example.com^\n`);
      }
    }

    async function build(variant, compact) {
      const work = join(directory, variant);
      await mkdir(work);
      const attributionDirectory = compact ? join(work, 'attribution') : undefined;
      if (attributionDirectory) await mkdir(attributionDirectory);
      await stageLists({
        root, ids: kinds, configuration: { sources, profileConfig: { profiles, exclusionsSources: [], sharedSources: [] } },
        directory: work, outputDirectory: work, production: '2026-12-01T00:00:00.000Z',
        attributionDirectory, log: () => {}, transport: { fetch: async (url) => new Response(responses.get(url)) },
      });
      return work;
    }

    const verbose = await build('verbose', false);
    const compact = await build('compact', true);
    for (const kind of kinds) {
      const filename = `${kind}.txt`;
      const text = await readFile(join(compact, filename), 'utf8');
      const detail = await readFile(join(compact, 'attribution', filename), 'utf8');
      assert.deepEqual(rules(text), rules(await readFile(join(verbose, filename), 'utf8')));
      assert.equal(rules(text).length, count + 1);
      assert(lines(text).length - rules(text).length <= 21);
      assert(text.includes(`! External source count: ${count}\n`));
      assert(text.includes(`/production/attribution/${filename}\n`));
      assert.match(text, /! Format: AdGuard Home DNS filtering rules/);
      assert.match(text, /! Modified by Unified-DNS/);
      assert.equal((detail.match(/Oorspronkelijke titel/g) ?? []).length, count);
      assert.doesNotMatch(text, /Oorspronkelijke titel|Gegenereerd|Unieke domeinen/);
      if (count) {
        for (const notice of ['Copyright Fixture', 'License: GPL-3.0', 'Modified by Fixture', 'Onbekende kennisgeving']) {
          assert(text.includes(notice));
          assert(detail.includes(notice));
        }
      }
      if (count && kind === 'blocklist') assert.match(detail, /Gegenereerd: 2026-12-01/);
    }
  });
}
