export const intervalHours = 6;
const staleAfter = 2 * intervalHours * 60 * 60 * 1000;

export function productionHealth(publishedAt, workflow, now = Date.now()) {
  const publication = Date.parse(publishedAt);
  const completed = Date.parse(workflow?.updated_at);
  const known = Number.isFinite(completed) && completed <= now && workflow.status === 'completed'
    && workflow.head_branch === 'main';
  if (known && ['failure', 'timed_out', 'startup_failure'].includes(workflow.conclusion)) {
    return { state: 'failed', label: 'Workflow failed', message: 'Latest completed production run reported a failure. The previous publication may still be available.' };
  }
  if (!Number.isFinite(publication)) {
    return { state: 'unknown', label: 'Publication unavailable', message: 'The current publication could not be verified.' };
  }
  if (known && workflow.conclusion === 'success') {
    if (now - Math.max(completed, publication) <= staleAfter) {
      return { state: 'ok', label: 'Operational', message: 'Latest completed production run succeeded. Successful unchanged builds keep the previous publication time.' };
    }
    return { state: 'stale', label: 'Publication stale', message: 'No verified publication or successful completed run in the last 12 hours.' };
  }
  if (now - publication > staleAfter) {
    return { state: 'stale', label: 'Publication stale', message: 'The publication is over 12 hours old. Current workflow health could not be confirmed.' };
  }
  return { state: 'unknown', label: 'Health unavailable', message: 'Publication verified. A successful completed production run could not be confirmed.' };
}
