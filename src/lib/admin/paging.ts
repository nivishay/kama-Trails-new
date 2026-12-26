import type { PostgrestError } from "@supabase/supabase-js";

/** Rows per page in the long admin lists. */
export const ADMIN_PAGE_SIZE = 50;

// PostgREST's answer when the requested range starts past the last row.
const RANGE_NOT_SATISFIABLE = "PGRST103";

/** One page of a list, plus how many rows match in all. */
export interface Page<Row> {
  rows: Row[];
  total: number;
  /** The page actually returned: the first one when the requested page no longer exists. */
  page: number;
}

/** The `?page=` value as a page number; anything that isn't a positive whole number is page 1. */
export function parsePageParam(value: string | string[] | undefined): number {
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

/** Read one page of a query. The query must count exactly and have a stable order. */
export async function fetchPage<Row>(
  runQuery: (
    from: number,
    to: number,
  ) => PromiseLike<{
    data: unknown;
    count: number | null;
    error: PostgrestError | null;
  }>,
  page: number,
  failure: string,
): Promise<Page<Row>> {
  const from = (page - 1) * ADMIN_PAGE_SIZE;
  const { data, count, error } = await runQuery(
    from,
    from + ADMIN_PAGE_SIZE - 1,
  );
  if (error?.code === RANGE_NOT_SATISFIABLE && page > 1) {
    return fetchPage(runQuery, 1, failure);
  }
  if (error) throw new Error(`${failure}: ${error.message}`, { cause: error });
  return { rows: (data ?? []) as Row[], total: count ?? 0, page };
}
