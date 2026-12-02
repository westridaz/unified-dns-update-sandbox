import { isIP } from 'node:net';
import { domainToASCII } from 'node:url';

const HOSTNAME = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const LOCAL_HOSTS = new Set(['localhost', 'localhost.localdomain', 'broadcasthost',
  'ip6-localhost', 'ip6-loopback', 'ip6-localnet', 'ip6-mcastprefix', 'ip6-allnodes', 'ip6-allrouters']);

export function normalizeHostname(value) {
  // Reject URL delimiters before conversion, which uses WHATWG URL parsing.
  if (!/^[\p{L}\p{M}\p{N}.-]+$/u.test(value)) return null;
  const ascii = domainToASCII(value).replace(/\.$/, '').toLowerCase();
  return HOSTNAME.test(ascii) && !isIP(ascii) ? ascii : null;
}

export function isComment(line) {
  return /^[!#]/.test(line) || /^\[Adblock(?: Plus)?(?: [\d.]+)?\]$/i.test(line);
}

export async function* textLineBatches(chunks) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let pending = '';
  for await (const chunk of chunks) {
    const lines = (pending + decoder.decode(chunk, { stream: true })).split('\n');
    pending = lines.pop();
    yield checkedLines(lines);
    if (pending.length > 64 * 1024) throw new Error('Line exceeds 64 KiB');
  }
  pending += decoder.decode();
  if (pending) yield checkedLines([pending]);
}

export async function* textLines(chunks) {
  for await (const lines of textLineBatches(chunks)) yield* lines;
}

function* checkedLines(lines) {
  for (const line of lines) yield checkedLine(line);
}

function checkedLine(line) {
  if (line.length > 64 * 1024 || line.replace(/\r$/, '').includes('\r') || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(line)) {
    throw new Error('Oversized line or invalid control character');
  }
  return line.trim();
}

export function normalizeRule(line, type) {
  if (type === 'hosts') {
    const [address, ...names] = line.split('#', 1)[0].trim().split(/\s+/);
    if (isIP(address) && names.length) {
      return names.filter((name) => !LOCAL_HOSTS.has(name.toLowerCase())).map((name) => {
        const hostname = normalizeHostname(name);
        if (!hostname) throw new Error('Invalid hosts hostname');
        return `${address.toLowerCase()} ${hostname}`;
      });
    }
  }

  const hostname = normalizeHostname(line);
  if (hostname) return [`|${hostname}^`];

  if (type === 'adblock') {
    const simple = /^(@@)?(\|{1,2})([^|^$]+)\^(\|?)(\$.*)?$/.exec(line);
    if (simple) {
      const [, exception = '', anchor, value, end, modifiers = ''] = simple;
      const canonical = normalizeHostname(value);
      if (canonical && /^[a-zA-Z0-9.-]+$/.test(value)) return [line];
      if (canonical) return [`${exception}${anchor}${canonical}^${end}${modifiers}`];
    }
    const pattern = line.replace(/^@@/, '').split('$', 1)[0];
    if (/^\/(?:[^/\\]|\\.)+\/(?:\$[^\s]+)?$/.test(line.replace(/^@@/, ''))) return [line];
    if (/^(?:\|{1,2})?[a-zA-Z0-9.*-]+\^?\|?$/.test(pattern)
        && /[.*^|]/.test(pattern) && !/\s/.test(line)) return [line];
  }
  throw new Error('Invalid or unsupported DNS filtering rule');
}

export function normalizeStandaloneRule(line, kind) {
  const hostname = normalizeHostname(line);
  if (hostname) return [`${kind === 'allowlist' ? '@@' : ''}|${hostname}^`];
  if (line.startsWith('@@') !== (kind === 'allowlist')) {
    throw new Error(kind === 'allowlist' ? 'Allowlist rules must be AdGuard exceptions (start with @@)'
      : 'Blocklist rules must block, not create exceptions');
  }
  const rule = normalizeRule(line, 'adblock')[0];
  const modifiers = (rule.startsWith('/') || rule.startsWith('@@/'))
    ? /\/\$(.*)$/.exec(rule)?.[1] : rule.split('$')[1];
  if (modifiers !== undefined && !modifiers.split(',').every((modifier) =>
    /^(?:important|(?:client|ctag|dnstype|denyallow)=[^,\s]+)$/.test(modifier))) {
    throw new Error('Unsupported or inappropriate standalone DNS modifier');
  }
  const anchored = /^(@@)?(\|{1,2})([^|^$]+)(\^.*)$/.exec(rule);
  const canonical = anchored && normalizeHostname(anchored[3]);
  return [canonical ? `${anchored[1] ?? ''}${anchored[2]}${canonical}${anchored[4]}` : rule];
}
