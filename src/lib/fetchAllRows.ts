/** PostgREST returns at most 1000 rows per request, so bigger reads must be paged with .range(). */
export const PAGE_SIZE = 1000;
export const MAX_PAGES = 20;

interface PageResult<T> {
  data: T[] | null;
  error: unknown;
}

interface RangeQuery<T> {
  range: (from: number, to: number) => PromiseLike<PageResult<T>>;
}

/**
 * Reads every row of a query, one page at a time.
 * `buildQuery` is called once per page and must include a deterministic order (e.g. date, then id),
 * or rows can repeat or go missing between pages.
 * Stops at the first short page. Past `maxPages` it returns an error rather than a silently cut list.
 */
export async function fetchAllRows<T>(
  buildQuery: () => RangeQuery<T>,
  pageSize = PAGE_SIZE,
  maxPages = MAX_PAGES,
): Promise<{ data: T[] | null; error: unknown }> {
  const all: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const { data, error } = await buildQuery().range(from, from + pageSize - 1);
    if (error) return { data: null, error };
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < pageSize) return { data: all, error: null };
  }
  return { data: null, error: new Error(`More than ${maxPages * pageSize} rows; stopped paging.`) };
}
