# OpenSearch

Private web search by Multiport. Results come from the SearXNG server at `search.multiportllc.com`.

- **Tabs:** All, Images, Videos and News, with time range and safe search.
- **Instant Answer**, first match wins: calculator and unit conversion, live weather, time, currency and definitions (PortAI's tools), Multiport knowledge from PortAI, then DuckDuckGo.
- **Ask PortAI:** an AI answer on request, grounded in PortAI's knowledge and the top results. It runs on Cloudflare Workers AI.
- **Private:** no analytics or cookies. The browser talks to OpenSearch for searches; thumbnails on Images and Videos load from their own sites.

## Deploy (Cloudflare Pages)

```bash
npx wrangler pages project create opensearch --production-branch main
```

```bash
npx wrangler pages secret put SEARXNG_KEY --project-name opensearch
```

```bash
npx wrangler pages deploy
```

The key is the one PortAI sends as `X-PortAI-Key`. Without it the server answers 403.
To use a domain such as `opensearch.multiportllc.com`, add it under the project's **Custom domains**.

## Develop

Put `SEARXNG_KEY=…` in `.dev.vars` (ignored by Git), then run `npm run dev`. Run `npm test` for the tests.

## PortAI knowledge

`lib/portai/` is a copy of PortAI's library. After editing `MULTIPORT_KNOWLEDGE.md` in PortAI (and running `npm run knowledge` there):

```bash
npm run sync -- ../PortAI
```

## Limits

Per visitor: 30 searches a minute and 600 a day; 4 AI answers a minute and 20 a day.
Without a D1 database (see `wrangler.toml`) these are counted per Cloudflare server, so they are only approximate.
AI answers share the account's free Workers AI allowance with PortAI.

Licensed under MPL-2.0.
