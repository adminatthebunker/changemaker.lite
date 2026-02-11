/**
 * Build an iframe-compatible URL for a platform service.
 *
 * All URLs route through nginx which strips X-Frame-Options headers:
 * - Real domain (app.cmlite.org) → //db.cmlite.org (subdomain via nginx port 80)
 * - Localhost dev → //localhost:EMBED_PORT (dedicated nginx proxy ports)
 */
export function buildServiceUrl(
  subdomain: string,
  domain: string,
  embedPort: number,
): string {
  const hostname = window.location.hostname;
  // Real domain (contains a dot) — use subdomain via nginx
  if (hostname.includes('.')) {
    return `//${subdomain}.${domain}`;
  }
  // Localhost dev — use dedicated nginx embed proxy port
  return `//${hostname}:${embedPort}`;
}
