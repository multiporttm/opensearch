// Rebuilds OpenSearch every six hours so its blocklists stay current.
// Deployed as the "opensearch-blocklist-refresh" Worker; DEPLOY_HOOK is a secret Pages deploy hook.
export default {
  async scheduled(event, env) {
    const res = await fetch(env.DEPLOY_HOOK, { method: 'POST' });
    if (!res.ok) throw new Error(`deploy hook answered ${res.status}`);
  },
};
