import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import compile from '@adguard/hostlist-compiler';

test('Hostlist Compiler deduplicates rules, preserves exceptions, and applies exclusions', async (context) => {
  const directory = await mkdtemp(join(tmpdir(), 'unified-dns-'));
  context.after(() => rm(directory, { recursive: true, force: true }));

  const input = join(directory, 'input.txt');
  const exclusions = join(directory, 'exclusions.txt');
  const blocked = '||blocked.example.com^';
  const excluded = '||excluded.example.com^';
  const exception = '@@||allowed.example.com^';

  await Promise.all([
    writeFile(input, [blocked, blocked, excluded, exception, ''].join('\n')),
    writeFile(exclusions, `${excluded}\n`),
  ]);

  const result = await compile({
    name: 'Unified-DNS smoke test',
    sources: [{ source: input, type: 'adblock' }],
    transformations: ['Deduplicate'],
    exclusions_sources: [exclusions],
  });

  const rules = result.filter((line) => line && !line.startsWith('!'));
  assert.deepEqual(rules.sort(), [blocked, exception].sort());
});

test('Hostlist Compiler reports an invalid nested source type', async () => {
  await assert.rejects(compile({
    name: 'Unified-DNS validation test',
    sources: [{ source: 'unused.txt', type: 'adbock' }],
  }), { message: 'Failed to validate configuration' });
});
