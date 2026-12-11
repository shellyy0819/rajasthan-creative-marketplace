/**
 * The workshop list's place while it loads: the search box and Filters button have their real look (the dropdowns need the data) and only the rows are placeholders.
 * Shared by the page's loading frame and by the streamed list on a page that opens the host form first.
 */
export function WorkshopsListSkeleton() {
  return (
    <section className="workshop-band ws-list-band" aria-busy="true">
      <p className="sr-only" role="status">Loading workshops</p>
      <form className="filters ws-filters" action="/workshops" method="get" role="search">
        <input name="q" maxLength={100} placeholder="Search workshops…" aria-label="Search workshops" />
        <button type="button" className="filters-toggle" aria-disabled="true" tabIndex={-1}>
          <svg viewBox="0 0 14 14" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M1 3.5h12M1 10.5h12" /><circle cx="4.5" cy="3.5" r="1.6" fill="var(--white)" /><circle cx="9.5" cy="10.5" r="1.6" fill="var(--white)" /></svg>
          Filters
        </button>
        <button type="submit" className="filters-submit">Search</button>
      </form>
      <div className="workshop-list" aria-hidden="true">
        {[0, 1, 2, 3].map(i => <span key={i} className="skeleton skeleton-workshop" />)}
      </div>
    </section>
  );
}
