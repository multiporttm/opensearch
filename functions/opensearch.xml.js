// Lets browsers add OpenSearch as a search engine, on whatever domain it is served from.
export function onRequestGet({ request }) {
  const { origin } = new URL(request.url);
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/">
  <ShortName>OpenSearch</ShortName>
  <Description>Private web search by Multiport</Description>
  <InputEncoding>UTF-8</InputEncoding>
  <Image width="64" height="64" type="image/svg+xml">${origin}/icon.svg</Image>
  <Url type="text/html" template="${origin}/?q={searchTerms}"/>
</OpenSearchDescription>
`, { headers: { 'Content-Type': 'application/opensearchdescription+xml; charset=utf-8' } });
}
