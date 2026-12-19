// Board and Santa links ARE the access keys (share token, reveal token) and
// ?me= is a member id: strip them before anything leaves the browser.
export function scrubUrl(url: string): string {
  return url
    .replace(/\/g\/[^/?#]+/g, "/g/:shareToken")
    .replace(/\/santa\/[^/?#]+/g, "/santa/:revealToken")
    .replace(/[?#].*$/, "");
}
