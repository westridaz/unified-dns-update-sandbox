import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { chmod, mkdtemp, mkdir, readFile, readdir, readlink, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { loadConfiguration } from '../scripts/configuration.js';
import { compileTrialProfile, readTrialRules, trialConfiguration } from '../scripts/source-trials.js';
import { buildLists } from '../scripts/compilation.js';
import { downloadSource } from '../scripts/download-source.js';
import { externalUrl, isPublicIPv4 } from '../scripts/standalone.js';
import { buildProduction } from '../scripts/production.js';
import { prepareRelease, publishRelease, verifySnapshot } from '../scripts/release.js';
import { applyLifecycleProposal, selectStandalone } from '../scripts/feed-lifecycle.js';
import { createFeedProposal } from '../scripts/feed-proposal.js';
import { sourceLicenses } from '../scripts/source-licenses.js';
import { verifySourceArchive } from '../scripts/source-preservation.js';
import { acquireBuildLock, publishLists } from '../scripts/publish-lists.js';

const exec = promisify(execFile);
const ids = ['light', 'normal', 'pro', 'ultimate', 'security'];
const fixture = (name) => readFile(new URL(`fixtures/${name}.txt`, import.meta.url), 'utf8');
const read = (root, id) => readFile(new URL(`lists/unified-${id}.txt`, root), 'utf8');
const rules = (text) => text.split('\n').filter((line) => line && !line.startsWith('!'));

async function temporary(t) {
  const directory = await mkdtemp(join(tmpdir(), 'unified-dns-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

async function setup(t, overrides = {}) {
  const directory = await temporary(t);
  const root = pathToFileURL(`${directory}/`);
  for (const dir of ['config', 'custom', 'lists']) await mkdir(join(directory, dir));
  const upstream = {
    name: 'Fixture upstream', type: 'adblock', enabled: true, category: 'general',
    source: 'https://fixture.example/adblock', description: 'Fixture DNS rules',
    homepage: 'https://fixture.example', license: 'GPL-3.0', licenseUrl: 'https://fixture.example/license',
    attribution: 'Fixture Maintainer',
  };
  const registry = {
    adblock: upstream,
    alias: { ...upstream, name: 'Alias for fixture upstream' },
    hosts: { ...upstream, type: 'hosts', source: 'https://fixture.example/hosts' },
    disabled: { ...upstream, enabled: false, source: 'https://fixture.example/disabled' },
    blacklist: { ...upstream, category: 'custom', source: 'custom/blacklist.txt' },
    whitelist: { ...upstream, category: 'custom', source: 'custom/whitelist.txt' },
  };
  const profiles = Object.fromEntries(ids.map((id) => [id, {
    name: id[0].toUpperCase() + id.slice(1),
    description: 'Test profile',
    output: `lists/unified-${id}.txt`,
    sources: id === 'light' ? ['adblock', 'hosts', 'disabled'] : ['alias'],
  }]));
  const profileConfig = { profiles, sharedSources: ['blacklist', 'whitelist'], exclusionsSources: ['custom/exclusions.txt'] };
  overrides.configure?.(registry, profileConfig);
  const files = {
    'config/sources.json': JSON.stringify(registry),
    'config/profiles.json': JSON.stringify(profileConfig),
    'config/production.json': JSON.stringify({
      maxBlockingRuleDropFraction: 0.2, minBlockingRules: Object.fromEntries(ids.map((id) => [id, 1])),
    }),
    'custom/blacklist.txt': '||blocked.example.com^\n||local.example.com^\n',
    'custom/whitelist.txt': '@@||allowed.example.com^\n@@||allowed.example.com^\n',
    'custom/exclusions.txt': '# comment\n\n  ||excluded.*  \n@@||allowed.example.com^\n',
    ...overrides.files,
  };
  await Promise.all(Object.entries(files).map(([file, body]) => writeFile(new URL(file, root), body)));

  const requests = [];
  const bodies = { '/adblock': await fixture('adblock'), '/hosts': await fixture('hosts') };
  const server = createServer((request, response) => {
    requests.push(request.url);
    if (overrides.respond?.(request, response, requests)) return;
    if (!Object.hasOwn(bodies, request.url)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'content-type': 'text/plain' }).end(bodies[request.url]);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const transport = {
    fetch: (url, options) => fetch(new URL(new URL(url).pathname, `http://127.0.0.1:${server.address().port}`), options),
    timeoutMs: 2000, attempts: 2, retryDelayMs: 0,
  };
  return { root, directory, requests, options: { root, transport, log: () => {} } };
}

test('all profiles share downloads and compile real multi-source fixtures', async (t) => {
  const { root, requests, options } = await setup(t);
  const stats = await buildLists(options);
  assert.deepEqual(requests, ['/adblock', '/hosts']);
  assert.deepEqual(Object.keys(stats.profiles), ids);
  assert.deepEqual(Object.keys(stats.sources), ['adblock', 'hosts', 'blacklist', 'whitelist', 'alias']);
  assert.deepEqual(stats.sources.adblock, {
    bytes: Buffer.byteLength(await fixture('adblock')), attempts: 1, inputRules: 5, validRules: 5,
  });
  assert.equal(stats.sources.hosts.validRules, 3);

  const light = await read(root, 'light');
  const normal = await read(root, 'normal');
  assert.match(light, /! Attribution: Fixture Maintainer/);
  assert.match(light, /! License: GPL-3.0 \(https:\/\/fixture.example\/license\)/);
  assert.match(light, /! Upstream: ! Version: fixture-1/);
  assert.match(light, /Copyright Fixture Maintainer/);
  assert.doesNotMatch(light, /^!#include|\.compile-/m);
  assert.deepEqual(rules(light), [
    '||sub.blocked.example.com^', '@@||upstream-exception.example.com^',
    '|bare.example.com^', '0.0.0.0 host.example.com', '0.0.0.0 another.example.com',
    '192.0.2.4 redirect.example.com', '||blocked.example.com^', '||local.example.com^', '@@||allowed.example.com^',
  ]);
  assert.deepEqual(rules(normal), [
    '||blocked.example.com^', '@@||upstream-exception.example.com^', '|bare.example.com^',
    '||local.example.com^', '@@||allowed.example.com^',
  ]);
  assert.deepEqual(stats.profiles.light, {
    inputRules: 12, blockingRules: 7, exceptionRules: 2, outputRules: 9,
    outputBytes: Buffer.byteLength(light), compression: false,
  });
  assert.equal(stats.profiles.normal.outputRules, 5);
  assert.deepEqual((await readdir(new URL('lists/', root))).sort(),
    ids.map((id) => `unified-${id}.txt`).sort());
  t.diagnostic(`Fixture statistics: ${JSON.stringify(stats)}`);

  await buildLists({ ...options, profile: 'normal' });
  assert.deepEqual(rules(await read(root, 'normal')), rules(normal));
  assert.equal(await read(root, 'light'), light);
  assert.deepEqual(requests, ['/adblock', '/hosts', '/adblock']);
});

test('a later required source failure preserves every previous profile', async (t) => {
  const { root, requests, options } = await setup(t, {
    configure(registry, { profiles }) {
      registry.missing = { ...registry.adblock, source: 'https://fixture.example/missing' };
      profiles.security.sources = ['missing'];
    },
  });
  for (const id of ids) await writeFile(new URL(`lists/unified-${id}.txt`, root), `previous ${id}\n`);

  await assert.rejects(buildLists(options), /Profile security: Source missing .*HTTP 404.*attempt 1\/2/);
  assert.equal(requests.filter((url) => url === '/missing').length, 1);
  for (const id of ids) assert.equal(await read(root, id), `previous ${id}\n`);
  assert.equal((await readdir(new URL('lists/', root))).length, ids.length);
});

for (const [label, body, contentType, error] of [
  ['empty body', '', 'text/plain', /Empty response/],
  ['comment-only feed', '! header\n', 'text/plain', /contains no filtering rules/],
  ['HTML', '<html>error</html>', 'text/html', /Expected a full text list/],
  ['disguised HTML', '<html>error</html>', 'text/plain', /line 1: Invalid/],
  ['malformed UTF-8', Buffer.from([255]), 'text/plain', /utf-8/i],
  ['unsupported DNS rules', '||com^\n', 'text/plain', /accepted 0 of 1 rules/],
]) {
  test(`required feed rejects ${label}`, async (t) => {
    const { options, root } = await setup(t, {
      respond(_request, response) {
        response.writeHead(200, { 'content-type': contentType }).end(body);
        return true;
      },
    });
    await assert.rejects(buildLists({ ...options, profile: 'normal' }), error);
    assert.deepEqual(await readdir(new URL('lists/', root)), []);
  });
}

test('HTTP 503 retries with bounded attempts and a later success is counted', async (t) => {
  const { options, requests } = await setup(t, {
    respond(_request, response, seen) {
      if (seen.length !== 1) return false;
      response.writeHead(503).end();
      return true;
    },
  });
  const stats = await buildLists({ ...options, profile: 'normal' });
  assert.deepEqual(requests, ['/adblock', '/adblock']);
  assert.equal(stats.sources.alias.attempts, 2);
});

test('production records a recovered retry and the total download duration', async (t) => {
  const { options } = await setup(t, {
    respond(_request, response, seen) {
      if (seen.length !== 1) return false;
      response.writeHead(503).end();
      return true;
    },
  });
  const stats = await buildProduction(options);
  assert.equal(stats.sources.adblock.downloadStatus, 'downloaded');
  assert.equal(stats.sources.adblock.attempts, 2);
  assert.deepEqual(stats.sources.adblock.failures, [{ attempt: 1, reason: 'HTTP 503' }]);
  assert(Number.isSafeInteger(stats.sources.adblock.downloadDurationMs));
});

test('download timeout covers a stalled response body and retries exhaust', async (t) => {
  const { directory, options, requests } = await setup(t, {
    respond(_request, response) {
      response.writeHead(200, { 'content-type': 'text/plain' }).write('||valid.example.com^\n');
      return true;
    },
  });
  await assert.rejects(downloadSource('https://fixture.example/adblock', join(directory, 'download.txt'), {
    ...options.transport, timeoutMs: 100, log: () => {},
  }), /timed out after 100 ms \(attempt 2\/2\)/);
  assert.equal(requests.length, 2);
});

test('exclusions that remove all blocking rules reject the profile', async (t) => {
  const { options, root } = await setup(t, {
    files: { 'custom/exclusions.txt': '*\n' },
  });
  await assert.rejects(buildLists({ ...options, profile: 'normal' }), /produced no blocking rules/);
  assert.deepEqual(await readdir(new URL('lists/', root)), []);
});

test('missing selected local input fails while a disabled missing file is ignored', async (t) => {
  const { options, root } = await setup(t, {
    configure(registry) {
      registry.whitelist.enabled = false;
    },
  });
  await rm(new URL('custom/whitelist.txt', root));
  await buildLists({ ...options, profile: 'normal' });
  await rm(new URL('custom/blacklist.txt', root));
  const previous = await read(root, 'normal');
  await assert.rejects(buildLists({ ...options, profile: 'normal' }), /Source blacklist .*ENOENT/);
  assert.equal(await read(root, 'normal'), previous);
});

test('publication rolls back replacements and newly created files if a later rename fails', async (t) => {
  const directory = await temporary(t);
  const previous = join(directory, 'existing.txt');
  const created = join(directory, 'new.txt');
  const staged = join(directory, 'staged.txt');
  const stagedNew = join(directory, 'staged-new.txt');
  await writeFile(previous, 'previous');
  await writeFile(staged, 'replacement');
  await writeFile(stagedNew, 'new');
  await assert.rejects(publishLists([
    { destination: previous, staged },
    { destination: created, staged: stagedNew },
    { destination: join(directory, 'later.txt'), staged: join(directory, 'missing.txt') },
  ], directory), /ENOENT/);
  assert.equal(await readFile(previous, 'utf8'), 'previous');
  await assert.rejects(readFile(created, 'utf8'), /ENOENT/);
});

test('a concurrent build cannot acquire the output lock', async (t) => {
  const { directory, options, requests } = await setup(t);
  const unlock = await acquireBuildLock(join(directory, 'lists'));
  try {
    await assert.rejects(buildLists(options), /Another build holds/);
    assert.deepEqual(requests, []);
  } finally {
    await unlock();
  }
});

test('CLI validates options before requesting upstream data', async () => {
  const script = new URL('../scripts/compile.js', import.meta.url).pathname;
  const { stdout } = await exec(process.execPath, [script, '--help']);
  assert.match(stdout, /Usage: npm run compile/);
  for (const [args, error] of [
    [['--profile', 'toString'], /Unknown profile/],
    [['--profile', 'light', '--profile', 'pro'], /at most once/],
    [['--unexpected'], /Unknown option/],
  ]) {
    await assert.rejects(exec(process.execPath, [script, ...args]), { code: 1, stderr: error });
  }
});

test('DNS modifiers keep parent and child rules available for badfilter', async (t) => {
  const { root, options } = await setup(t, {
    files: { 'custom/blacklist.txt': '||blocked.example.com^$badfilter\n' },
  });
  const stats = await buildLists({ ...options, profile: 'normal' });
  assert.equal(stats.profiles.normal.compression, false);
  assert.deepEqual(rules(await read(root, 'normal')).slice(0, 2), [
    '||blocked.example.com^', '||sub.blocked.example.com^',
  ]);
  assert.match(await read(root, 'normal'), /\$badfilter/m);
});

test('one URL is downloaded once even if two registry entries use different formats', async (t) => {
  const { options, requests } = await setup(t, {
    configure(registry, { profiles }) {
      registry.hosts.source = registry.adblock.source;
      profiles.light.sources = ['adblock', 'hosts'];
    },
    respond(_request, response) {
      response.end('shared.example.com\n');
      return true;
    },
  });
  const stats = await buildLists({ ...options, profile: 'light' });
  assert.deepEqual(requests, ['/adblock']);
  assert.equal(stats.sources.adblock.validRules, 1);
  assert.equal(stats.sources.hosts.validRules, 1);
});

test('redirects must stay on HTTPS and partial responses are rejected', async (t) => {
  const { directory, options, requests } = await setup(t, {
    respond(request, response) {
      if (request.url === '/redirect') {
        response.writeHead(302, { location: 'http://fixture.example/hosts' }).end();
      } else {
        response.writeHead(206).end('||valid.example.com^\n');
      }
      return true;
    },
  });
  const destination = join(directory, 'download.txt');
  await assert.rejects(downloadSource('https://fixture.example/redirect', destination, options.transport),
    /Redirect must use HTTPS/);
  await assert.rejects(downloadSource('https://fixture.example/partial', destination, options.transport), /HTTP 206/);
  assert.deepEqual(requests, ['/redirect', '/partial']);
});

test('production publishes complete snapshots with verified counts, checksums and sorted rules', async (t) => {
  const { root, options } = await setup(t);
  const production = new URL('production/lists/', root);
  const first = await buildProduction(options);
  const previous = await readlink(new URL('production/lists', root));
  const files = ['checksums.sha256', 'metadata.json', ...ids.map((id) => `unified-${id}.txt`)].sort();
  assert.deepEqual((await readdir(production)).sort(), files);
  const metadataText = await readFile(new URL('metadata.json', production), 'utf8');
  assert.deepEqual(JSON.parse(metadataText), first);
  const manifest = await readFile(new URL('checksums.sha256', production), 'utf8');
  assert.equal(manifest.trim().split('\n').length, 6);
  assert(manifest.includes(`${createHash('sha256').update(metadataText).digest('hex')}  metadata.json\n`));
  assert.equal(first.sources.adblock.downloadStatus, 'downloaded');
  assert.equal(first.profiles.light.duplicateInputRules, 2);
  assert.equal(first.sources.adblock.attribution, 'Fixture Maintainer');
  assert.equal(first.sources.blacklist.downloadStatus, 'local');
  const second = await buildProduction(options);
  assert.notEqual(await readlink(new URL('production/lists', root)), previous);

  for (const id of ids) {
    const { filename, outputBytes, outputRules, blockingRules, exceptionRules, sha256 } = first.profiles[id];
    const file = await readFile(new URL(`production/${previous}/${filename}`, root), 'utf8');
    const actualRules = rules(file);
    assert.deepEqual(actualRules, [...new Set(actualRules)].sort());
    assert.deepEqual(actualRules, rules(await readFile(new URL(filename, production), 'utf8')));
    assert.equal(second.profiles[id].outputRules, actualRules.length);
    assert.equal(outputRules, actualRules.length);
    assert.equal(blockingRules, actualRules.filter((line) => !line.startsWith('@@')).length);
    assert.equal(exceptionRules, actualRules.filter((line) => line.startsWith('@@')).length);
    assert.equal(outputBytes, Buffer.byteLength(file));
    assert.equal(sha256, createHash('sha256').update(file).digest('hex'));
    assert(manifest.includes(`${sha256}  ${filename}\n`));
    assert.match(file, /Copyright Fixture Maintainer/);
    assert.match(file, /! Format: AdGuard Home DNS filtering rules/);
    assert(actualRules.includes('||local.example.com^'));
    assert(actualRules.includes('@@||allowed.example.com^'));
    assert(!actualRules.some((line) => line.includes('excluded.example')));
  }
  assert.deepEqual(await readdir(new URL('lists/', root)), []);
});

test('production keeps the previous complete snapshot on source failure, empty output or a large reduction', async (t) => {
  let responseBody;
  let failed = false;
  const { root, options } = await setup(t, {
    configure(registry, { profiles }) {
      registry.security = { ...registry.adblock, source: 'https://fixture.example/security' };
      profiles.security.sources = ['security'];
    },
    respond(request, response) {
      if (request.url !== '/security') return false;
      if (failed) response.writeHead(404).end();
      else response.end(responseBody);
      return true;
    },
  });
  const pointer = new URL('production/lists', root);
  const metadata = new URL('production/lists/metadata.json', root);
  const events = [];
  failed = true;
  await assert.rejects(buildProduction({ ...options, onSource: (event) => events.push(event) }),
    /Profile security: Source security .*HTTP 404/);
  assert.equal(events.at(-1).status, 'unavailable');
  assert.equal(events.at(-1).id, 'security');
  assert.equal(events.at(-1).attempts, 1);
  assert.deepEqual(events.at(-1).failures, [{ attempt: 1, reason: 'HTTP 404' }]);
  await assert.rejects(readlink(pointer), /ENOENT/);

  failed = false;
  responseBody = `${await fixture('adblock')}\n||com^\n`;
  const successful = await buildProduction(options);
  assert.equal(successful.sources.security.rejectedRules, 1);
  assert.equal(successful.profiles.security.rejectedRules, 1);
  const original = await readlink(pointer);
  const originalMetadata = await readFile(metadata, 'utf8');

  failed = true;
  await assert.rejects(buildProduction(options), /Profile security: Source security .*HTTP 404/);
  failed = false;
  responseBody = '||blocked.example.com^\n';
  await assert.rejects(buildProduction(options), /Profile security: .*below minimum/);
  await writeFile(new URL('custom/exclusions.txt', root), '*\n');
  await assert.rejects(buildProduction(options), /produced no blocking rules/);

  assert.equal(await readlink(pointer), original);
  assert.equal(await readFile(metadata, 'utf8'), originalMetadata);
  assert.deepEqual((await readdir(new URL('production/', root))).sort(), [original, 'lists'].sort());
});

test('production applies the configured minimum on its first build', async (t) => {
  const { root, options } = await setup(t, {
    files: { 'config/production.json': JSON.stringify({
      maxBlockingRuleDropFraction: 1, minBlockingRules: Object.fromEntries(ids.map((id) => [id, 100])),
    }) },
  });
  await assert.rejects(buildProduction(options), /Profile light: .*below minimum 100/);
  assert.deepEqual(await readdir(new URL('production/', root)), []);
});

test('interruption after staging four profiles leaves the production pointer intact', async (t) => {
  const { root, options } = await setup(t);
  await buildProduction(options);
  const pointer = new URL('production/lists', root);
  const current = await readlink(pointer);
  const moduleUrl = new URL('../scripts/production.js', import.meta.url);
  const script = `
    import { buildProduction } from ${JSON.stringify(moduleUrl.href)};
    const bodies = ${JSON.stringify({ '/adblock': await fixture('adblock'), '/hosts': await fixture('hosts') })};
    await buildProduction({
      root: new URL(${JSON.stringify(root.href)}),
      transport: { fetch: async (url) => new Response(bodies[new URL(url).pathname]) },
      log(message) {
        if (message === 'Compiling profile security') process.kill(process.pid, 'SIGKILL');
      },
    });
  `;
  await assert.rejects(exec(process.execPath, ['--input-type=module', '--eval', script]), { signal: 'SIGKILL' });
  assert.equal(await readlink(pointer), current);
  assert.equal((await readdir(new URL('production/lists/', root))).length, 7);
  await assert.rejects(buildProduction(options), /Another build holds/);
});

test('publishes atomically to a new Git branch, skips unchanged builds and rejects stale pushes', async (t) => {
  const adblock = await fixture('adblock');
  let stamp = '1508';
  let matchingOisd = false;
  const revision = 'a'.repeat(40);
  const fixtureLicense = 'Fixture license';
  const { directory, root, options } = await setup(t, {
    respond(request, response) {
      if (/^(?:\/[a-f]+)?\/oisd-[a-z-]+$/.test(request.url)) {
        const name = request.url.split('/').at(-1);
        response.end(`||${name}.example.com^\n${request.url.startsWith(`/${revision}/`) && !matchingOisd ? '||different.example.com^\n' : ''}`);
        return true;
      }
      if (request.url === `/${revision}/adblock`) {
        response.end(`! Last modified: 01 Dec 2026 15:08 UTC\n! Version: 2026.1201.1508.16\n${adblock}`);
        return true;
      }
      if (request.url !== '/adblock') return false;
      response.end(`! Last modified: 01 Dec 2026 15:${stamp.slice(-2)} UTC\n! Version: 2026.1201.${stamp}.16\n${adblock}`);
      return true;
    },
  });
  const remote = await temporary(t);
  const work = await temporary(t);
  const git = async (cwd, ...args) => (await exec('git', args, { cwd })).stdout.trim();
  const tip = () => git(remote, 'rev-parse', 'refs/heads/production');
  const prepare = async (name) => {
    const release = join(work, name);
    const baselinePath = await prepareRelease(directory, release);
    const baseline = baselinePath && JSON.parse(await readFile(baselinePath, 'utf8'));
    return { release, baseline };
  };

  await git(remote, 'init', '--bare');
  await git(directory, 'init');
  await git(directory, 'remote', 'add', 'origin', pathToFileURL(remote).href);
  await git(directory, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '--allow-empty', '-m', 'source');
  await mkdir(join(directory, 'docs'));
  await writeFile(join(directory, 'LICENSE'), fixtureLicense);
  await writeFile(join(directory, 'package.json'), '{}');
  await writeFile(join(directory, 'package-lock.json'), '{}');
  await writeFile(join(directory, 'config/source-preservation.json'), JSON.stringify({ upstreams: [{
    prefix: 'https://fixture.example/',
    git: 'https://fixture.example/upstream.git',
    ref: 'refs/heads/main',
    immutablePrefix: 'https://fixture.example/{commit}/',
    license: 'GPL-3.0',
    licenseUrl: 'https://fixture.example/license',
    licenseSha256: createHash('sha256').update(fixtureLicense).digest('hex'),
  }] }));
  const build = (extra = {}) => buildProduction({ ...options, preservation: { resolve: () => revision }, ...extra });
  await writeFile(join(directory, 'docs', 'upstream-sources.md'), 'Fixture attribution');
  await writeFile(join(directory, 'docs', 'release-readme.md'), 'Fixture README\n<!-- PRODUCTION_SUBSCRIPTIONS -->');

  const first = await prepare('first');
  assert.equal(first.baseline, '');
  const metadata = await build();
  assert.match(await publishRelease(directory, first.release), /Published production commit/);
  const published = await tip();
  const tree = (await git(remote, 'ls-tree', '-r', published)).split('\n');
  const sourceManifest = JSON.parse(await git(remote, 'show', `${published}:sources/manifest.json`));
  assert.equal(sourceManifest.sourceCommit, await git(directory, 'rev-parse', 'HEAD'));
  assert.equal(sourceManifest.compilerVersion, '3.0.0');
  assert.equal(sourceManifest.upstreamInputs.adblock.immutableUrl, `https://fixture.example/${revision}/adblock`);
  assert.equal(sourceManifest.upstreamInputs.hosts.immutableUrl, null);
  const archivedHosts = await git(remote, 'show', `${published}:sources/${sourceManifest.upstreamInputs.hosts.archive}`);
  assert.equal(archivedHosts, (await fixture('hosts')).trim());
  assert.equal(sourceManifest.upstreamInputs.adblock.sha256, sourceManifest.upstreamInputs.alias.sha256);
  assert.equal(tree.filter((entry) => entry.includes('sources/inputs/')).length, 2);
  assert.equal(tree.filter((entry) => entry.includes('lists/')).length, 7);
  assert(tree.every((entry) => entry.startsWith('100644 blob ')));
  assert.match(await git(remote, 'show', `${published}:lists/metadata.json`), /"schemaVersion": 1/);

  const firstStats = JSON.parse(await git(remote, 'show', `${published}:statistics.json`));
  assert.equal(firstStats.previousRelease, null);
  assert.equal(firstStats.updatedAt, metadata.updatedAt);
  for (const id of ids) {
    assert.equal(firstStats.profiles[id].changes, null);
    assert.equal(firstStats.profiles[id].sha256, metadata.profiles[id].sha256);
    assert(tree.some((entry) => entry.endsWith(`\tlists/unified-${id}.txt`)));
  }
  assert.match(await git(remote, 'show', `${published}:STATISTICS.md`), /Last successful publication/);

  const unchanged = await prepare('unchanged');
  assert.deepEqual(unchanged.baseline, metadata);
  const current = new URL('production/lists/', root);
  const originalExclusions = await readFile(new URL('custom/exclusions.txt', root), 'utf8');
  await rm(new URL('production/', root), { recursive: true });
  await new Promise((resolve) => setTimeout(resolve, 5));
  stamp = '1509';
  const later = await build({ baseline: unchanged.baseline });
  assert.notEqual(later.updatedAt, metadata.updatedAt);
  const pointer = await readlink(new URL('production/lists', root));
  await writeFile(join(directory, 'LICENSE'), 'Unreviewed license');
  await assert.rejects(build({ baseline: unchanged.baseline }), /Source license checksum does not match/);
  assert.equal(await readlink(new URL('production/lists', root)), pointer);
  assert.equal(await tip(), published);
  await writeFile(join(directory, 'LICENSE'), fixtureLicense);
  const currentManifest = JSON.parse(await readFile(new URL('sources/manifest.json', current)));
  assert.equal(currentManifest.upstreamInputs.adblock.immutableUrl, null);
  const archived = new URL(`sources/${currentManifest.upstreamInputs.adblock.archive}`, current);
  const archiveBytes = await readFile(archived);
  await writeFile(archived, 'corrupted input');
  await assert.rejects(publishRelease(directory, unchanged.release), /corrupt source archive/);
  assert.equal(await tip(), published);
  await writeFile(archived, archiveBytes);
  assert.match(await publishRelease(directory, unchanged.release), /Unchanged/);
  assert.equal(await tip(), published);
  assert.equal((await verifySnapshot(join(unchanged.release, 'lists'))).updatedAt, metadata.updatedAt);

  await writeFile(new URL('custom/exclusions.txt', root), '*\n');
  await assert.rejects(build({ baseline: unchanged.baseline }), /no blocking rules/);
  assert.equal(await tip(), published);
  await writeFile(new URL('custom/exclusions.txt', root), originalExclusions);
  await writeFile(new URL('custom/blacklist.txt', root), '');
  await rm(new URL('production/', root), { recursive: true });
  await assert.rejects(build({ baseline: unchanged.baseline }), /below minimum/);
  assert.equal(await tip(), published);

  const stale = await prepare('stale');
  await writeFile(new URL('custom/blacklist.txt', root), '||local.example.com^\n||new.example.com^\n');
  await build({ baseline: unchanged.baseline });
  await assert.rejects(async () => {
    await writeFile(new URL('unified-light.txt', current), 'corrupted');
    await publishRelease(directory, unchanged.release);
  }, /Checksum mismatch for unified-light.txt/);
  assert.equal(await tip(), published);
  await build({ baseline: unchanged.baseline });
  await publishRelease(directory, unchanged.release);
  const updated = await tip();
  assert.notEqual(updated, published);
  const statistics = JSON.parse(await git(remote, 'show', `${updated}:statistics.json`));
  assert.equal(statistics.previousRelease, published);
  assert(Number.isFinite(Date.parse(statistics.publishedAt)));
  assert.equal(statistics.profiles.normal.changes.outputRules, 1);
  assert.equal(statistics.sources.adblock.sizeStatus, 'normal');
  assert(Number.isFinite(statistics.sources.adblock.downloadDurationMs));
  assert.match(await git(remote, 'show', `${updated}:STATISTICS.md`), /Last successful publication/);
  assert.equal(await git(remote, 'rev-parse', `${updated}^`), published);
  await writeFile(new URL('custom/blacklist.txt', root), '||local.example.com^\n||other.example.com^\n');
  await build({ baseline: stale.baseline });
  await assert.rejects(publishRelease(directory, stale.release), /stale info/);
  assert.equal(await tip(), updated);

  // Seed the pre-PR #8 release layout with unchanged rules and current docs.
  await git(unchanged.release, 'rm', '-r', 'statistics.json', 'STATISTICS.md', 'history');
  await git(unchanged.release, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-m', 'Legacy release');
  await git(unchanged.release, 'push', 'origin', 'HEAD:refs/heads/production');
  const legacyTip = await tip();
  const legacy = await prepare('legacy');
  await writeFile(new URL('custom/blacklist.txt', root), '||local.example.com^\n||new.example.com^\n');
  const upgrade = await build({ baseline: legacy.baseline });

  // Prevent the JSON report from being written. Publication must fail before pushing.
  const statisticsPath = join(legacy.release, 'statistics.json');
  await mkdir(statisticsPath);
  await assert.rejects(publishRelease(directory, legacy.release), { code: 'ERR_FS_EISDIR' });
  assert.equal(await tip(), legacyTip);
  await rm(statisticsPath, { recursive: true });

  assert.match(await publishRelease(directory, legacy.release), /Published production commit/);
  const upgraded = await tip();
  assert.equal(await git(remote, 'rev-parse', `${upgraded}^`), legacyTip);
  assert.deepEqual(await verifySnapshot(join(legacy.release, 'lists')), upgrade);
  const upgradedStats = JSON.parse(await git(remote, 'show', `${upgraded}:statistics.json`));
  assert.equal(upgradedStats.previousRelease, legacyTip);
  assert.equal(upgradedStats.updatedAt, upgrade.updatedAt);
  assert.deepEqual(upgradedStats.sources, upgrade.sources);
  for (const id of ids) {
    assert.equal(upgradedStats.profiles[id].changes.outputRules, 0);
    assert.equal(upgradedStats.profiles[id].sha256, upgrade.profiles[id].sha256);
  }
  assert.match(await git(remote, 'show', `${upgraded}:STATISTICS.md`), /Last successful publication/);

  await writeFile(statisticsPath, JSON.stringify({ ...upgradedStats, schemaVersion: 0 }));
  await git(legacy.release, 'add', 'statistics.json');
  await git(legacy.release, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-m', 'Older statistics schema');
  await git(legacy.release, 'push', 'origin', 'HEAD:refs/heads/production');
  const oldSchema = await prepare('old-schema');
  assert.match(await publishRelease(directory, oldSchema.release), /Published production commit/);
  const refreshed = await tip();
  const refreshedStats = JSON.parse(await git(remote, 'show', `${refreshed}:statistics.json`));
  assert.equal(refreshedStats.previousRelease, await git(remote, 'rev-parse', `${refreshed}^`));
  assert.equal(refreshedStats.schemaVersion, upgradedStats.schemaVersion);

  const currentStatistics = await prepare('current-statistics');
  assert.match(await publishRelease(directory, currentStatistics.release), /Unchanged/);
  assert.equal(await tip(), refreshed);

  await t.test('migrates five published profiles to nine after review and preserves the prior tip on failure', async () => {
    const added = ['oisd-big', 'oisd-small', 'oisd-nsfw', 'oisd-nsfw-small'];
    const { sources, profileConfig } = await loadConfiguration(root);
    const productionPolicy = JSON.parse(await readFile(new URL('config/production.json', root)));
    const archivePolicy = JSON.parse(await readFile(new URL('config/source-preservation.json', root)));
    const references = {};
    for (const id of added) {
      const adult = id.includes('nsfw');
      const url = `https://fixture.example/${id}`;
      sources[id] = { ...sources.adblock, source: url, category: adult ? 'adult-content' : 'general' };
      profileConfig.profiles[id] = {
        ...profileConfig.profiles.light, name: id, output: `lists/unified-${id}.txt`,
        sources: [id], publish: false, purpose: adult ? 'adult-content' : 'general',
        ...(adult && { sharedSources: [], exclusionsSources: [] }),
      };
      references[url] = `https://fixture.example/{commit}/${id}`;
      productionPolicy.minBlockingRules[id] = 1;
    }
    archivePolicy.upstreams.unshift({ ...archivePolicy.upstreams[0], references, prefix: undefined, requireImmutableMatch: true });
    const writeConfig = (file, value) => writeFile(new URL(`config/${file}.json`, root), JSON.stringify(value));
    await writeConfig('sources', sources);
    await writeConfig('profiles', profileConfig);
    await writeConfig('production', productionPolicy);
    await writeConfig('source-preservation', archivePolicy);

    await buildLists({ ...options, profile: 'oisd-nsfw-small' });
    assert.deepEqual(rules(await read(root, 'oisd-nsfw-small')), ['||oisd-nsfw-small.example.com^']);

    const beforeMigration = await prepare('before-migration');
    const normal = await build({ baseline: beforeMigration.baseline });
    assert.equal(Object.keys(normal.profiles).length, 5);
    await assert.rejects(build({ includeReview: true, baseline: beforeMigration.baseline }),
      /No matching immutable upstream source verified/);
    assert.equal(await tip(), refreshed);
    matchingOisd = true;
    productionPolicy.minBlockingRules['oisd-nsfw-small'] = 2;
    await writeConfig('production', productionPolicy);
    await assert.rejects(build({ includeReview: true, baseline: beforeMigration.baseline }), /below minimum 2/);
    assert.equal(await tip(), refreshed);
    productionPolicy.minBlockingRules['oisd-nsfw-small'] = 1;
    await writeConfig('production', productionPolicy);
    const review = await build({ includeReview: true, baseline: beforeMigration.baseline });
    assert.equal(Object.keys(review.profiles).length, 9);
    await assert.rejects(publishRelease(directory, beforeMigration.release), /approved production profile set/);
    assert.equal(await tip(), refreshed);
    assert.deepEqual(rules(await readFile(new URL('unified-oisd-nsfw.txt', current), 'utf8')),
      ['||oisd-nsfw.example.com^']);

    for (const id of added) profileConfig.profiles[id].publish = true;
    await writeConfig('profiles', profileConfig);
    await build({ baseline: beforeMigration.baseline });
    const hook = join(remote, 'hooks/pre-receive');
    await writeFile(hook, '#!/bin/sh\nexit 1\n');
    await chmod(hook, 0o755);
    await assert.rejects(publishRelease(directory, beforeMigration.release), /pre-receive hook declined/);
    assert.equal(await tip(), refreshed);
    await rm(hook);
    const retry = await prepare('migration-retry');
    assert.match(await publishRelease(directory, retry.release), /Published production commit/);
    const migrated = await tip();
    assert.equal(await git(remote, 'rev-parse', `${migrated}^`), refreshed);
    const migratedStats = JSON.parse(await git(remote, 'show', `${migrated}:statistics.json`));
    assert.equal(Object.keys(migratedStats.profiles).length, 9);
    const releaseReadme = await git(remote, 'show', `${migrated}:README.md`);
    for (const id of [...ids, ...added]) assert(releaseReadme.includes(`/production/lists/unified-${id}.txt`));
    for (const id of added) assert.equal(migratedStats.profiles[id].changes, null);
    const preserved = JSON.parse(await git(remote, 'show', `${migrated}:sources/manifest.json`));
    for (const id of added) assert.equal(preserved.upstreamInputs[id].immutableUrl, `https://fixture.example/${revision}/${id}`);
  });
});

test('trial output keeps custom filtering and stays outside production paths', async (t) => {
  const { directory, root } = await setup(t);
  const configuration = await loadConfiguration(root);
  const originalSources = [...configuration.profileConfig.profiles.normal.sources];
  const id = 'candidate';
  const candidate = { ...configuration.sources.adblock, source: 'https://candidate.example/list' };
  const trial = trialConfiguration(configuration, 'normal', id, candidate);
  assert.deepEqual(configuration.profileConfig.profiles.normal.sources, originalSources);
  assert.equal(configuration.sources.candidate, undefined);
  const upstreamFile = join(directory, 'upstream.txt');
  const candidateFile = join(directory, 'candidate.txt');
  await writeFile(upstreamFile, await fixture('adblock'));
  await writeFile(candidateFile, '||new.example.com^\n||excluded.candidate.example.com^\n');
  const result = await compileTrialProfile({
    root, configuration: trial, id: 'normal', directory: join(directory, 'trial'),
    snapshots: { [configuration.sources.adblock.source]: upstreamFile, [candidate.source]: candidateFile },
    updatedAt: '2026-12-01T00:00:00.000Z',
  });
  const emitted = await readTrialRules(result.staged);
  assert(emitted.has('||new.example.com^'));
  assert(emitted.has('||local.example.com^'));
  assert(emitted.has('@@||allowed.example.com^'));
  assert(!emitted.has('||excluded.candidate.example.com^'));
  assert.deepEqual(await readdir(new URL('lists/', root)), []);
  await assert.rejects(readdir(new URL('production/', root)), /ENOENT/);
});

test('production reports an upstream growth warning using the existing release baseline', async (t) => {
  const { options } = await setup(t);
  const previous = await buildProduction(options);
  previous.sources.adblock.validRules = 2;
  const current = await buildProduction({ ...options, baseline: previous });
  assert.equal(current.sources.adblock.previousValidRules, 2);
  assert.equal(current.sources.adblock.sizeStatus, 'large');
  assert.equal(current.profiles.light.outputRules, previous.profiles.light.outputRules);
});

test('standalone subscriptions migrate atomically and preserve approved external source bytes', async (t) => {
  let feedStatus = 200;
  const external = '\uFEFF127.0.0.1 localhost\r\n0.0.0.0 outside.example.com # Copyright fixture\r\n|outside.example.com^\r\n||inside.example.com^\r\n';
  let served = external;
  const { directory, root, options } = await setup(t, {
    respond(request, response) {
      if (request.url !== '/external') return false;
      response.writeHead(feedStatus, feedStatus === 302 ? { Location: 'https://127.0.0.1/' } : {});
      response.end(served);
      return true;
    },
  });
  const remote = await temporary(t);
  const work = await temporary(t);
  const git = async (cwd, ...args) => (await exec('git', args, { cwd })).stdout.trim();
  const tip = () => git(remote, 'rev-parse', 'refs/heads/production');
  const write = (file, value) => writeFile(new URL(file, root), value);
  const json = async (file) => JSON.parse(await readFile(new URL(file, root)));
  const put = (file, value) => write(file, JSON.stringify(value));
  const license = 'Fixture GPL-3.0';
  const licenseSha256 = createHash('sha256').update(license).digest('hex');
  await git(remote, 'init', '--bare');
  await git(directory, 'init');
  await git(directory, 'remote', 'add', 'origin', pathToFileURL(remote).href);
  await git(directory, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '--allow-empty', '-m', 'source');
  await mkdir(join(directory, 'docs'));
  await write('LICENSE', license);
  for (const file of ['package.json', 'package-lock.json']) await write(file, '{}');
  for (const file of ['release-readme', 'upstream-sources']) await write(`docs/${file}.md`, 'Fixture');
  const archive = { upstreams: [{
    prefix: 'https://fixture.example/', license: 'GPL-3.0',
    licenseUrl: 'https://fixture.example/license', licenseSha256,
  }] };
  await put('config/source-preservation.json', archive);
  const build = (baseline) => buildProduction({ ...options, baseline, preservation: {} });
  const first = join(work, 'first');
  await prepareRelease(directory, first);
  const original = await build();
  await publishRelease(directory, first);
  const prior = await tip();
  const firstRules = await readFile(join(first, 'lists/unified-light.txt'), 'utf8');

  const config = await json('config/profiles.json');
  const registry = await json('config/sources.json');
  const policy = await json('config/production.json');
  for (const kind of ['blocklist', 'allowlist']) {
    registry[kind] = { ...registry.blacklist, name: kind, source: `custom/${kind}.txt`, standaloneKind: kind };
    config.profiles[kind] = {
      name: kind[0].toUpperCase() + kind.slice(1), description: kind, kind, sources: [kind], sharedSources: [],
      sourcesFile: `custom/${kind}-sources.txt`, output: `lists/${kind}.txt`,
    };
    policy.minBlockingRules[kind] = 0;
    await write(`custom/${kind}.txt`, '! empty\n');
    await write(`custom/${kind}-sources.txt`, '# empty\n');
  }
  await put('config/profiles.json', config);
  await put('config/sources.json', registry);
  await put('config/production.json', policy);
  const empty = await build(original);
  assert.equal(empty.profiles.blocklist.outputRules, 0);
  assert.equal(empty.profiles.allowlist.outputRules, 0);

  await write('custom/blocklist.txt', 'BLOCKED.EXAMPLE.COM\n|blocked.example.com^\n||native.example.com^$important\n');
  await write('custom/allowlist.txt', 'ALLOWED.EXAMPLE.COM\n@@|allowed.example.com^\n@@||native.example.com^\n');
  await write('custom/blocklist-sources.txt', 'https://user:password@feeds.example.org/external\n');
  await assert.rejects(build(original), (error) => /blocklist-sources.txt:1/.test(error.message) && !error.message.includes('password'));
  const url = 'https://feeds.example.org/external';
  await write('custom/blocklist-sources.txt', `${url}\n${url}\n`);
  await assert.rejects(build(original), /explicit redistribution approval/);
  registry.external = { ...registry.adblock, source: url, standaloneKind: 'blocklist' };
  await put('config/sources.json', registry);
  archive.upstreams.push({ allowStandalone: true, references: { [url]: null }, license: 'GPL-3.0',
    licenseUrl: 'https://fixture.example/license', licenseSha256 });
  await put('config/source-preservation.json', archive);

  await write('custom/allowlist.txt', '||wrong.example.com^\n');
  await assert.rejects(build(original), /Allowlist rules must be AdGuard exceptions/);
  await write('custom/allowlist.txt', '@@||native.example.com^$dnsrewrite=0.0.0.0\n');
  await assert.rejects(build(original), /inappropriate standalone DNS modifier/);
  await write('custom/allowlist.txt', 'allowed.example.com\n@@||native.example.com^\n');
  await write('custom/blocklist.txt', '@@||wrong.example.com^\n');
  await assert.rejects(build(original), /Blocklist rules must block/);
  await write('custom/blocklist.txt', 'not a rule\n');
  await assert.rejects(build(original), /line 1: Invalid or unsupported/);
  await write('custom/blocklist.txt', 'BLOCKED.EXAMPLE.COM\n|blocked.example.com^\n||native.example.com^$important\n');
  feedStatus = 302;
  await assert.rejects(build(original), /External feed redirects are not allowed/);
  feedStatus = 503;
  await assert.rejects(build(original), /HTTP 503/);
  assert.equal(await tip(), prior);
  feedStatus = 200;
  served = '0.0.0.0 safe.example.com\n192.0.2.1 mapped.example.com\n';
  await assert.rejects(build(original), /Unsupported non-blocking hosts mapping/);
  assert.equal(await tip(), prior);
  served = external;
  const migration = join(work, 'migration');
  await prepareRelease(directory, migration);
  const complete = await build(original);
  assert.equal(complete.profiles.blocklist.blockingRules, 4);
  assert.equal(complete.profiles.allowlist.exceptionRules, 2);
  assert.deepEqual(complete.profiles.blocklist.sourceIds, ['blocklist', 'external']);
  assert.deepEqual(complete.profiles.allowlist.sourceIds, ['allowlist']);
  const block = await readFile(new URL('production/lists/blocklist.txt', root), 'utf8');
  assert.match(block, /^! Title: Blocklist$/m);
  assert.deepEqual(rules(block), ['|blocked.example.com^', '|outside.example.com^',
    '||inside.example.com^', '||native.example.com^$important']);
  const hook = join(remote, 'hooks/pre-receive');
  await writeFile(hook, '#!/bin/sh\nexit 1\n');
  await chmod(hook, 0o755);
  await assert.rejects(publishRelease(directory, migration), /pre-receive hook declined/);
  assert.equal(await tip(), prior);
  await rm(hook);
  const retry = join(work, 'retry');
  await prepareRelease(directory, retry);
  await publishRelease(directory, retry);
  const published = await tip();
  const metadata = await verifySnapshot(join(retry, 'lists'));
  const detail = await git(remote, 'show', `${published}:attribution/blocklist.txt`);
  assert(detail.includes(url));
  assert(detail.includes('# Copyright fixture'));
  await writeFile(join(retry, 'attribution/blocklist.txt'), 'tampered attribution');
  await assert.rejects(verifySnapshot(join(retry, 'lists')), /Checksum mismatch for attribution\/blocklist.txt/);
  assert.equal(Object.keys(metadata.profiles).length, 7);
  assert.deepEqual(rules(await readFile(join(retry, 'lists/unified-light.txt'), 'utf8')), rules(firstRules));
  const manifest = JSON.parse(await git(remote, 'show', `${published}:sources/manifest.json`));
  assert(Object.hasOwn(manifest.configuration, 'custom/blocklist-sources.txt'));
  assert.equal(manifest.upstreamInputs.external.url, url);
  assert.equal(manifest.upstreamInputs.external.sha256, createHash('sha256').update(external).digest('hex'));
  const archived = await readFile(join(retry, 'sources', manifest.upstreamInputs.external.archive));
  assert.deepEqual(archived, Buffer.from(external));
  served = archived;
  const replay = await build(metadata);
  assert.equal(replay.profiles.blocklist.blockingRules, complete.profiles.blocklist.blockingRules);
  assert.deepEqual(rules(await readFile(new URL('production/lists/blocklist.txt', root), 'utf8')), rules(block));

  // Keep the historical GPL-only snapshot readable before adding a second
  // license to the same subscription.
  assert.equal((await verifySourceArchive(join(retry, 'sources'), metadata)).schemaVersion, 1);
  const cc = 'CC-BY-3.0';
  const policyFile = sourceLicenses[cc].file;
  await mkdir(join(directory, 'licenses'));
  const document = await readFile(new URL(`../${policyFile}`, import.meta.url));
  await write(policyFile, document);
  const approved = Buffer.from('# License: CC-BY-3.0\r\n# Copyright A. Fixture\r\n0.0.0.0 cc.example.com\r\n');
  const proposal = await createFeedProposal({
    id: 'cc-fixture', kind: 'blocklist', name: 'CC Fixture', description: 'Fixture data',
    url: 'https://feeds.example.org/cc', homepage: 'https://feeds.example.org/',
    attribution: 'A. Fixture and contributors', copyright: 'A. Fixture',
    notice: 'Additional credit for contributors', license: cc, licenseUrl: sourceLicenses[cc].url,
    evidenceUrl: 'https://feeds.example.org/grant', sourceSha256: createHash('sha256').update(approved).digest('hex'),
  }, true);
  await put('config/sources.json', { ...registry, ...proposal.registry });
  await put('config/source-preservation.json', { upstreams: [...archive.upstreams, proposal.preservation] });
  await write('custom/blocklist-sources.txt', `${url}\n${proposal.sourceLine}\n`);
  let ccBytes = Buffer.concat([approved, Buffer.from('0.0.0.0 drift.example.com\n')]);
  const fetch = (requested, requestOptions) => requested === proposal.sourceLine
    ? Promise.resolve(new Response(ccBytes)) : options.transport.fetch(requested, requestOptions);
  const buildMixed = () => buildProduction({ ...options, baseline: metadata, preservation: {}, transport: { ...options.transport, fetch } });
  await assert.rejects(buildMixed(), /Approved source bytes changed/);
  assert.equal(await tip(), published);
  ccBytes = approved;
  const mixed = await buildMixed();
  const staged = new URL('production/lists/', root);
  const manifest2 = await verifySourceArchive(fileURLToPath(new URL('sources/', staged)), mixed);
  assert.equal(manifest2.schemaVersion, 2);
  const input = manifest2.upstreamInputs['cc-fixture'];
  assert.equal(input.licenseDocument, 'licenses/CC-BY-3.0.txt');
  assert.deepEqual(await readFile(new URL('sources/' + input.licenseDocument, staged)), document);
  assert.deepEqual(await readFile(new URL('sources/' + input.archive, staged)), approved);
  for (const file of ['blocklist.txt', 'attribution/blocklist.txt']) {
    const list = await readFile(new URL(file, staged), 'utf8');
    assert.match(list, /Additional credit for contributors/);
    assert.match(list, /Modifications: Unified-DNS normalizes/);
    assert.match(list, /License: CC-BY-3.0/);
  }
  const mixedList = await readFile(new URL('blocklist.txt', staged), 'utf8');
  assert.match(mixedList, /Third-party rules retain their respective source terms/);
  assert(rules(mixedList).includes('|cc.example.com^'));
  const release2 = join(work, 'mixed');
  await prepareRelease(directory, release2);
  await writeFile(new URL('sources/' + input.licenseDocument, staged), 'tampered license');
  await assert.rejects(publishRelease(directory, release2), /Missing or corrupt source archive file/);
  assert.equal(await tip(), published);
  await writeFile(new URL('sources/' + input.licenseDocument, staged), document);
  await publishRelease(directory, release2);
  const publishedMixed = await tip();
  assert.notEqual(publishedMixed, published);
  const mixedMetadata = await verifySnapshot(join(release2, 'lists'));
  const verified = await verifySourceArchive(join(release2, 'sources'), mixedMetadata);
  ccBytes = await readFile(join(release2, 'sources', verified.upstreamInputs['cc-fixture'].archive));
  const replayMixed = await buildMixed();
  assert.equal(replayMixed.profiles.blocklist.blockingRules, mixed.profiles.blocklist.blockingRules);
  assert.deepEqual(rules(await readFile(new URL('blocklist.txt', staged), 'utf8')), rules(mixedList));

  // Remove both external sources with no upstream download. The existing
  // standalone floor permits an intentional reduction while provider floors
  // and the historical source snapshots remain intact.
  for (const id of ['cc-fixture', 'external']) {
    await applyLifecycleProposal({ operation: 'remove', target: selectStandalone(await json('config/sources.json'), id) }, root);
  }
  const removalRelease = join(work, 'removed');
  await prepareRelease(directory, removalRelease);
  feedStatus = 503;
  const removed = await buildProduction({ ...options, baseline: mixedMetadata, preservation: {} });
  assert.equal(removed.profiles.blocklist.blockingRules, 2);
  assert(removed.profiles.blocklist.blockingRules < mixed.profiles.blocklist.blockingRules * 0.8);
  assert.deepEqual(rules(await readFile(new URL('unified-light.txt', staged), 'utf8')), rules(firstRules));
  await publishRelease(directory, removalRelease);
  assert.equal(await git(remote, 'rev-parse', 'refs/heads/production^'), publishedMixed);
  const retained = await git(remote, 'show', `${publishedMixed}:sources/manifest.json`);
  assert.equal(JSON.parse(retained).upstreamInputs['cc-fixture'].sha256, verified.upstreamInputs['cc-fixture'].sha256);
});

test('standalone feeds reject credentialed URLs and non-public resolved addresses', () => {
  for (const url of ['http://example.org/', 'https://127.0.0.1/', 'https://[::1]/',
    'https://user:secret@example.org/', 'https://example.org/?token=secret',
    'https://example.org/#secret', 'https://example.org:8443/', 'https://host.local/']) {
    assert.throws(() => externalUrl(url), /Expected a public HTTPS URL/);
  }
  for (const address of ['127.0.0.1', '10.0.0.1', '100.100.100.200', '169.254.169.254', '172.20.1.1',
    '192.168.1.1', '168.63.129.16', '224.0.0.1', '::ffff:127.0.0.1']) assert(!isPublicIPv4(address));
  assert(isPublicIPv4('8.8.8.8'));
});

test('preserves narrow blocking, scoped exceptions, and adult-profile isolation', async (t) => {
  const { root, options } = await setup(t, {
    files: {
      'custom/blacklist.txt': 'ads.example.com\n',
      'custom/whitelist.txt': '@@||allowed.example.net^\n',
      'custom/exclusions.txt': '@@||allowed.example.net^\n',
    },
    configure(registry, configuration) {
      registry['adult-fixture'] = { ...registry.adblock, category: 'adult-content', source: 'https://fixture.example/adult' };
      configuration.profiles.adult = { name: 'Adult fixture', description: 'Isolated adult feed',
        sources: ['adult-fixture'], sharedSources: [], exclusionsSources: [], purpose: 'adult-content',
        output: 'lists/unified-adult.txt' };
    },
    respond(request, response) {
      if (request.url === '/adult') response.end('||adult.example.org^\n');
      else if (request.url === '/adblock') response.end('||example.net^\n||allowed.example.net^$important\n');
      else return false;
      return true;
    },
  });
  await buildLists({ ...options, profile: 'normal' });
  assert.deepEqual(new Set(rules(await read(root, 'normal'))),
    new Set(['|ads.example.com^', '||example.net^', '||allowed.example.net^$important', '@@||allowed.example.net^']));
  await buildLists({ ...options, profile: 'adult' });
  assert.deepEqual(rules(await read(root, 'adult')), ['||adult.example.org^']);
});

test('standalone feed proposal requires explicit confirmation and reviewed license bytes', async (t) => {
  const directory = await temporary(t);
  const approval = join(directory, 'approval.json');
  const licenseFile = join(directory, 'LICENSE');
  const license = await readFile(new URL('../LICENSE', import.meta.url));
  const command = new URL('../scripts/propose-feed.js', import.meta.url).pathname;
  const url = 'https://publisher.example/list.txt';
  await writeFile(approval, JSON.stringify({
    id: 'example-feed', kind: 'blocklist', name: 'Example feed', description: 'Fixture',
    url, homepage: 'https://publisher.example/', license: 'GPL-3.0',
    licenseUrl: 'https://publisher.example/license', licenseFile,
    attribution: 'Example publisher', evidenceUrl: 'https://publisher.example/permission',
  }));
  await assert.rejects(exec(process.execPath, [command, approval]), /confirm-redistribution/);
  const args = [command, approval, '--confirm-redistribution'];
  await writeFile(licenseFile, 'Incorrect license');
  await assert.rejects(exec(process.execPath, args), /must match/);
  await writeFile(licenseFile, license);
  const proposal = JSON.parse((await exec(process.execPath, args)).stdout);
  assert.equal(proposal.registry['example-feed'].standaloneKind, 'blocklist');
  assert.equal(proposal.preservation.allowStandalone, true);
  assert.equal(proposal.preservation.licenseSha256, createHash('sha256').update(license).digest('hex'));
  assert.deepEqual(proposal.preservation.references, { [url]: null });
  assert.equal(proposal.sourceFile, 'custom/blocklist-sources.txt');
  assert.equal(proposal.sourceLine, url);
});
