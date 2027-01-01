# OpenSearch

Private web search by Multiport. Results come from the SearXNG server at `search.multiportllc.com`.

- **Tabs:** All, Images, Videos and News, with time range and safe search.
- **Instant Answer**, first match wins: calculator and unit conversion, live weather, time, currency and definitions (PortAI's tools), Multiport knowledge from PortAI, then DuckDuckGo.
- **PortAI answers:** for web searches, an AI answer pops up by itself, grounded in PortAI's knowledge and the top results (Workers AI). **Continue in PortAI** opens a chat with the question already sent.
- **Fast:** SearXNG gets 1.3 s per search (`SEARXNG_TIMEOUT` changes it), and repeat searches come from a cache for up to an hour.
- **Private:** no analytics or cookies. The browser talks to OpenSearch for searches; thumbnails on Images and Videos load from their own sites.

## API

Keys and code snippets are at `/developers`. `GET /api/v1/search?q=…` takes `Authorization: Bearer os_…`. Only a hash of each key is stored, in the `opensearch-db` D1 database. Limits are in `lib/api.mjs`.

## Multiport index

`lib/site-index.mjs` lists Multiport's own pages, which come first for searches about them. Add new sites there.

## Own index and Console

`/console` lets a site owner prove a domain is theirs with a meta tag or text file, have OpenSearchBot read it, and see how often its pages are shown and clicked. It obeys `robots.txt` and `noindex`. Pages live in D1 (`schema.sql`). Multiport's own sites are refreshed with `POST /api/seed {"host": "…"}`, once an hour per host. Nothing re-reads sites on a schedule.

## Blocked sites

Our own picks are in `lib/blocked.mjs`. `scripts/build-blocklist.mjs` (the Pages build command) packs HaGeZi TIF, CyberHost, romainmarcoux, Phishing Army, OpenPhish, PhishTank and, with a `URLHAUS_AUTH_KEY` variable, URLhaus. The `opensearch-blocklist-refresh` Worker rebuilds the site every six hours.

## Crawling

Verify with a DNS TXT record, a meta tag or a text file. Sites are crawled 10 pages at a time from a queue in D1, up to 500 pages, and again daily. Pages that only appear after running JavaScript are not seen.

## Sign-in

The Console (also at `/dashboard`) requires **Sign in with Multiport** (`oauth.multiportllc.com`, code checked on the server). API keys are only for the search API.

## Console reports

For each verified site: performance (clicks, times shown, click rate, position), visibility, indexing with inspection and indexing requests, errors, SEO tips and AI visibility. Views are counted only for verified domains, per address and day.

## All-sites clicks

`/all-clicks` shows clicks per result address and day (no search words, no visitors), to the account that has verified `multiportllc.com`.

## Default search engine

`/opensearch.xml` describes the engine to browsers, and `/default` explains how to set it. The search address is `/?q=%s`.

## Deploy

Live at https://opensearch.multiportllc.com. The Cloudflare Pages project `multiport-opensearch` is connected to this repository, so each push to `main` deploys.

The search server needs a key, the one PortAI sends as `X-PortAI-Key`; without it the server answers 403. In the Cloudflare dashboard, add it to the project under **Settings → Variables and Secrets** as a secret named `SEARXNG_KEY`, then redeploy.

## Develop

Put `SEARXNG_KEY=…` in `.dev.vars` (ignored by Git), then run `npm run dev`. Run `npm test` for the tests.

## PortAI knowledge

`lib/portai/` is a copy of PortAI's library. After editing `MULTIPORT_KNOWLEDGE.md` in PortAI (and running `npm run knowledge` there):

```bash
npm run sync -- ../PortAI
```

## Limits

Website, per visitor: 30 searches a minute and 600 a day; 10 AI answers a minute and 80 a day, 250 a day for everyone together.
AI answers share the account's free Workers AI allowance with PortAI.

Licensed under MPL-2.0.
