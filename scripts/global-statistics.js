const domain = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const host = `${domain}(?:\\.${domain})+\\.?`;
const literalBlock = new RegExp(`^\\|{1,2}(${host})\\^\\|?(?:\\$important)?$`, 'i');
const sinkhole = new RegExp(`^(?:0\\.0\\.0\\.0|127\\.0\\.0\\.1|::|::1) (${host})$`, 'i');

export function blockedDomainEntry(rule) {
  const match = literalBlock.exec(rule) ?? sinkhole.exec(rule);
  return match?.[1].replace(/\.$/, '').toLowerCase();
}

export function domainEntries() {
  const subscriptions = new Map();
  let duplicates = 0;
  return {
    add(rule, id) {
      const hostname = blockedDomainEntry(rule);
      const previous = subscriptions.get(hostname);
      if (!hostname || previous === id) return;
      if (previous !== undefined) duplicates += 1;
      subscriptions.set(hostname, id);
    },
    finish(profiles) {
      const result = {
        uniqueBlockedDomainEntries: subscriptions.size,
        duplicateDomainEntries: duplicates,
        ...ruleTotals(profiles),
      };
      subscriptions.clear();
      return result;
    },
  };
}

function ruleTotals(profiles) {
  const totals = { blockingRules: 0, exceptionRules: 0, subscriptionCount: 0 };
  for (const profile of Object.values(profiles)) {
    totals.blockingRules += profile.blockingRules;
    totals.exceptionRules += profile.exceptionRules;
    totals.subscriptionCount += 1;
  }
  return totals;
}

export function validGlobalStatistics(global, profiles) {
  if (!global || typeof global !== 'object' || Array.isArray(global)) return false;
  const { uniqueBlockedDomainEntries: unique, duplicateDomainEntries: duplicates } = global;
  const totals = ruleTotals(profiles);
  return [unique, duplicates].every((value) => Number.isSafeInteger(value) && value >= 0)
    && unique + duplicates <= totals.blockingRules
    && Object.entries(totals).every(([key, value]) => global[key] === value)
    && (totals.subscriptionCount > 1 || duplicates === 0)
    && (unique > 0 || duplicates === 0);
}
