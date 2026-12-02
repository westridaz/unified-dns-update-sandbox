import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { resolveProfile } from '../scripts/resolve-profile.js';

const [sources, profileConfig] = await Promise.all(
  ['sources', 'profiles'].map(async (name) =>
    JSON.parse(await readFile(new URL(`../config/${name}.json`, import.meta.url), 'utf8'))),
);

test('profile resolution includes the selected upstream and only its configured custom inputs', () => {
  for (const [id, profile] of Object.entries(profileConfig.profiles)) {
    const resolved = resolveProfile(sources, profileConfig, id);
    assert.deepEqual(resolved.sources, [...profile.sources, ...(profile.sharedSources ?? profileConfig.sharedSources)]
      .map((sourceId) => {
        const { name, type, source } = sources[sourceId];
        return { name, type, source };
      }));
    assert.equal(resolved.output, `lists/${profile.kind ? id : `unified-${id}`}.txt`);
    assert.deepEqual(resolved.exclusionsSources, profile.exclusionsSources ?? ['custom/exclusions.txt']);
  }
});

test('disabled upstream and shared inputs are omitted and can be restored by enabling them', () => {
  const registry = structuredClone(sources);
  registry['hagezi-light'].enabled = false;
  registry['custom-blacklist'].enabled = false;

  const light = resolveProfile(registry, profileConfig, 'light');
  assert.deepEqual(light.sources.map(({ source }) => source), ['custom/whitelist.txt']);
  assert.deepEqual(light.exclusionsSources, ['custom/exclusions.txt']);

  const normal = resolveProfile(registry, profileConfig, 'normal');
  assert.deepEqual(normal.sources.map(({ source }) => source), [
    registry['hagezi-normal'].source, 'custom/whitelist.txt',
  ]);

  registry['hagezi-light'].enabled = true;
  registry['custom-blacklist'].enabled = true;
  assert.deepEqual(resolveProfile(registry, profileConfig, 'light'),
    resolveProfile(sources, profileConfig, 'light'));
});
