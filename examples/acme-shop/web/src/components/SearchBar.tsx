import * as amplitude from '@amplitude/analytics-browser';

export function SearchBar({ mode }: { mode: 'products' | 'orders' }) {
  async function onSearch(query: string, filters: string[]) {
    const results = await api.search(query, { mode, filters });
    window.analytics.track('search_performed', { query, results_count: results.length, filters });
    amplitude.track(`search_${mode}_used`, { query });
  }
  return <SearchInput onSearch={onSearch} />;
}
