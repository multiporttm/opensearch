// The dashboard is the Console: your own sites.
export const onRequestGet = ({ request }) => Response.redirect(new URL("/console", request.url), 302);
