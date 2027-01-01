// OpenSearch's timer, deployed as the "opensearch-blocklist-refresh" Worker.
// Every six hours it rebuilds the site (fresh blocklists); every two minutes it moves crawling along.
// DEPLOY_HOOK is a secret Pages deploy hook.
export default {
  async scheduled(event, env) {
    const res = event.cron === '17 */6 * * *'
      ? await fetch(env.DEPLOY_HOOK, { method: 'POST' })
      : await fetch('https://multiport-opensearch.pages.dev/api/tick', { method: 'POST' });
    if (!res.ok) throw new Error(`scheduled call answered ${res.status}`);
  },
};
