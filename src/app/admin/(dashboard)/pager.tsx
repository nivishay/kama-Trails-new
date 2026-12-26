import type { Route } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ADMIN_PAGE_SIZE } from "@/lib/admin/paging";

/** "previous / next" links under a long list. Renders nothing when everything fits on one page. */
export function Pager({
  path,
  page,
  total,
  query = {},
}: {
  path: string;
  page: number;
  total: number;
  /** Other URL parameters to keep, e.g. the search text. */
  query?: Record<string, string>;
}) {
  const pageCount = Math.ceil(total / ADMIN_PAGE_SIZE);
  if (pageCount <= 1) return null;

  const pageHref = (target: number) =>
    `${path}?${new URLSearchParams({ ...query, page: String(target) })}` as Route;

  return (
    <nav
      aria-label="מעבר בין עמודים"
      className="mt-4 flex items-center justify-center gap-4 text-sm"
    >
      {page > 1 && (
        <Button asChild variant="outline" size="sm">
          <Link href={pageHref(page - 1)}>הקודם</Link>
        </Button>
      )}
      <span className="text-muted-foreground">
        עמוד {page} מתוך {pageCount}
      </span>
      {page < pageCount && (
        <Button asChild variant="outline" size="sm">
          <Link href={pageHref(page + 1)}>הבא</Link>
        </Button>
      )}
    </nav>
  );
}
