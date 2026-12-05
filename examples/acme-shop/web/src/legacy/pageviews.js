// Kept for the old marketing pages until they move to analytics.page().
export function recordPageView(path) {
  window.analytics.track('legacy_page_view', { path });
}
