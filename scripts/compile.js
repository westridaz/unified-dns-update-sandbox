import * as http from 'node:http';
import { parseArgs } from 'node:util';
import { buildLists } from './compilation.js';

try {
  const { values } = parseArgs({
    options: { profile: { type: 'string', multiple: true }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) {
    console.log('Usage: npm run compile -- [--profile light|normal|pro|ultimate|security]');
  } else {
    if (values.profile?.length > 1) throw new Error('Specify --profile at most once');
    if (process.env.NODE_USE_ENV_PROXY !== '0') http.setGlobalProxyFromEnv?.();
    const stats = await buildLists({ profile: values.profile?.[0] });
    for (const [id, source] of Object.entries(stats.sources)) {
      console.log(`Source ${id}: ${source.validRules}/${source.inputRules} valid rules, ${source.bytes} bytes, ${source.attempts} download attempt(s)`);
    }
    for (const [id, profile] of Object.entries(stats.profiles)) {
      console.log(`Published ${id}: ${profile.blockingRules} blocking rules, ${profile.exceptionRules} exceptions, ${profile.outputBytes} bytes (${profile.inputRules} input rules)`);
    }
  }
} catch (error) {
  console.error(`Compilation failed: ${error.message}`);
  process.exitCode = 1;
}
