import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyFeedProposal, createFeedProposal } from '../../scripts/feed-proposal.js';
import { sourceLicenses } from '../../scripts/source-licenses.js';

export const standaloneFixtureId = 'standalone-fixture';

export async function standaloneFixture(t, license = 'GPL-3.0') {
  const directory = await mkdtemp(join(tmpdir(), 'udns-standalone-fixture-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const root = pathToFileURL(directory + '/');
  for (const file of ['config', 'custom', 'licenses', 'LICENSE']) {
    await cp(new URL('../../' + file, import.meta.url), new URL(file, root), { recursive: true });
  }
  const read = (file) => readFile(new URL(file, root), 'utf8');
  const json = async (file) => JSON.parse(await read(file));
  const write = (file, value) => writeFile(new URL(file, root), JSON.stringify(value, null, 2) + '\n');

  // Retain provider configuration and replace live standalone inputs with
  // a fixed registration. Tests also run inside proposed feed and rule edits.
  const sources = await json('config/sources.json');
  await write('config/sources.json', Object.fromEntries(Object.entries(sources)
    .filter(([, entry]) => !entry.standaloneKind || !entry.source.startsWith('https://'))));
  const policy = await json('config/source-preservation.json');
  await write('config/source-preservation.json', {
    ...policy, upstreams: policy.upstreams.filter((entry) => !entry.allowStandalone),
  });
  for (const kind of ['blocklist', 'allowlist']) {
    await writeFile(new URL(`custom/${kind}.txt`, root), '! Local fixture\n');
    await writeFile(new URL(`custom/${kind}-sources.txt`, root), '! Standalone fixture\n');
  }
  const proposal = await createFeedProposal({
    id: standaloneFixtureId, kind: 'blocklist', name: 'Standalone fixture', description: 'Fixture data',
    url: 'https://publisher.example.org/fixture.txt', homepage: 'https://publisher.example.org/',
    license,
    ...(license === 'GPL-3.0'
      ? { licenseUrl: 'https://publisher.example.org/LICENSE.txt', licenseFile: join(directory, 'LICENSE') }
      : { licenseUrl: sourceLicenses[license].url, sourceSha256: 'a'.repeat(64) }),
    evidenceUrl: 'https://publisher.example.org/approval', attribution: 'Fixture publisher',
  }, true);
  await applyFeedProposal(proposal, root);
  return { directory, root, read, json, write };
}
