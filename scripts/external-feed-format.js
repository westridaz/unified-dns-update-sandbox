import { isIP } from 'node:net';
import { isComment, normalizeHostname, normalizeStandaloneRule } from './filter-format.js';

const cosmetics = /^(?:[\w.*~,\-]+)?(?:##|#@#|#\?#|#@\?#|#\$#|#@\$#|#\$\?#|#@\$\?#)/;
const scriptlet = /^(?:[\w.*~,\-]+)?(?:#@?%#|#@?#\+js\s*\(|#@?\$#.*\babp-snippets?\b)/i;
const regexPattern = /^(?:@@)?\/(?:[^/\\]|\\.)+\/(?:\$[^\s]+)?$/;

export function classifyFeedLine(line, kind) {
  if (!line) return { type: 'blank' };
  if (scriptlet.test(line) || (/^[\w.*~,\-]*#@?\$#/.test(line) && !line.includes('{'))) return { type: 'scriptlet' };
  if (cosmetics.test(line)) return { type: 'cosmetic' };
  if (/^!#/.test(line)) return { type: 'browser' };
  if (isComment(line)) return { type: 'comment' };

  const regex = regexPattern.test(line);
  const modifiers = (regex ? /\/\$(.*)$/.exec(line)?.[1] : line.split('$')[1])?.split(',') ?? [];
  if (modifiers.some((modifier) => /^~?script$/i.test(modifier))) return { type: 'scriptlet' };
  if ((regex && /https?[:?]|\\?\/\\?\//i.test(line))
      || (!regex && (line.split('$')[0].includes('/') || /^(?:@@)?https?:/i.test(line)))) {
    return { type: 'path' };
  }
  if (modifiers.some((modifier) => !/^(?:important|(?:client|ctag|dnstype|denyallow)=[^,\s]+)$/.test(modifier))) {
    return { type: 'browser' };
  }
  try {
    let rule;
    if (line.startsWith('@@')) [rule] = normalizeStandaloneRule(line, 'allowlist');
    else if (kind === 'allowlist') {
      // Only a bare domain can be interpreted as an exception. Explicit DNS
      // block syntax is counted as a block and makes an allowlist incompatible.
      try {
        [rule] = normalizeStandaloneRule(line, 'allowlist');
      } catch {
        [rule] = normalizeStandaloneRule(line, 'blocklist');
      }
    } else [rule] = normalizeStandaloneRule(line, 'blocklist');
    const pattern = rule.replace(/^@@/, '');
    const shape = regex ? 'regex' : pattern.split('$')[0].includes('*') ? 'wildcard'
      : pattern.startsWith('||') ? 'subdomain' : pattern.startsWith('|') ? 'exactHost' : 'otherDns';
    return { type: 'candidate', rule, shape, format: normalizeHostname(line) ? 'domains' : 'adguard' };
  } catch {
    return { type: 'invalid' };
  }
}

const blockingAddresses = new Set(['0.0.0.0', '127.0.0.1', '::', '::1']);
const loopbackNames = new Set(['localhost', 'localhost.localdomain', 'ip6-localhost', 'ip6-loopback']);
const standardMappings = new Map([
  ['255.255.255.255', 'broadcasthost'],
  ['fe00::0', 'ip6-localnet'],
  ['ff00::0', 'ip6-mcastprefix'],
  ['ff02::1', 'ip6-allnodes'],
  ['ff02::2', 'ip6-allrouters'],
]);

export function parseExternalFeedLine(line, kind) {
  const address = line.split(/[\s#]/, 1)[0].toLowerCase();
  if (!isIP(address)) {
    const { type, rule, shape, format } = classifyFeedLine(line, kind);
    return { type, format, shape, rules: rule ? [rule] : [], notice: type === 'comment' ? line : undefined };
  }
  const comment = line.indexOf('#');
  const notice = comment === -1 ? undefined : line.slice(comment);
  const names = (comment === -1 ? line : line.slice(0, comment)).trim().split(/\s+/).slice(1);
  const blocking = blockingAddresses.has(address);
  const rules = [];
  let boilerplate = 0;
  let unsupported = 0;
  let invalid = names.length ? 0 : 1;
  for (const name of names) {
    const canonical = name.toLowerCase().replace(/\.$/, '');
    if ((blocking && loopbackNames.has(canonical)) || standardMappings.get(address) === canonical) {
      boilerplate += 1;
      continue;
    }
    const hostname = normalizeHostname(name);
    if (!hostname || loopbackNames.has(canonical)) invalid += 1;
    else if (!blocking) unsupported += 1;
    else rules.push(`|${hostname}^`);
  }
  return { type: 'hosts', format: 'hosts', shape: 'exactHost', rules, boilerplate, unsupported, invalid, notice };
}

export function externalFeedLineError(parsed, kind) {
  if (parsed.invalid) return 'Invalid or missing hostname in hosts entry';
  if (parsed.unsupported) return 'Unsupported non-blocking hosts mapping';
  if (['invalid', 'browser', 'cosmetic', 'scriptlet', 'path'].includes(parsed.type)) {
    return `Unsupported DNS input (${parsed.type})`;
  }
  if (parsed.rules.some((rule) => rule.startsWith('@@') !== (kind === 'allowlist'))) {
    return 'Rule polarity does not match the subscription';
  }
  return undefined;
}
