const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

/**
 * Escape a value for interpolation into an HTML string (e.g. Leaflet popups, which
 * set innerHTML). Use for every user- or API-supplied value — species, usernames,
 * group names, AI-generated waypoint text.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, ch => HTML_ESCAPES[ch])
}
