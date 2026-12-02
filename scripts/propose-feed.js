import { readFile } from 'node:fs/promises';
import { createFeedProposal } from './feed-proposal.js';

try {
  const [approval, confirmation, ...extra] = process.argv.slice(2);
  if (!approval || confirmation !== '--confirm-redistribution' || extra.length) {
    throw new Error('Usage: npm run propose:feed -- approval.json --confirm-redistribution');
  }
  let receipt;
  try {
    receipt = JSON.parse(await readFile(approval, 'utf8'));
  } catch {
    throw new Error('Could not read the approval JSON document');
  }
  console.log(JSON.stringify(await createFeedProposal(receipt, true), null, 2));
} catch (error) {
  console.error(`Feed proposal failed: ${error.message}`);
  process.exitCode = 1;
}
