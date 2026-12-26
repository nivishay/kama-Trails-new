import type { PostgrestError } from "@supabase/supabase-js";

// PostgREST caps every response (max_rows, 1,000 by default), so a single request silently drops
// the rest: missing customers, understated debts.
const MAX_ROWS_PER_REQUEST = 1000;

/** Every row of a query, page by page. The query must have a stable order. */
export async function fetchAllPages<Row>(
  fetchPage: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: unknown; error: PostgrestError | null }>,
  failure: string,
  pageSize = MAX_ROWS_PER_REQUEST,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) {
      throw new Error(`${failure}: ${error.message}`, { cause: error });
    }
    const page = (data ?? []) as Row[];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}
