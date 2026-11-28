export interface PaginationQuery {
  page: number;
  pageSize: number;
  skip: number;
  search: string;
  sortBy: string;
  sortOrder: "asc" | "desc";
}

/**
 * Strips control characters and collapses extraneous whitespace from plain-text inputs.
 */
export function sanitizePlainText(input: string): string {
  return input
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function parsePaginationQuery(
  searchParams: URLSearchParams,
  options: {
    defaultSortBy?: string;
    allowedSortFields?: readonly string[];
    defaultPageSize?: number;
    maxPageSize?: number;
  } = {}
): PaginationQuery {
  const defaultPageSize = options.defaultPageSize ?? 10;
  const maxPageSize = options.maxPageSize ?? 100;

  const rawPage = Number.parseInt(searchParams.get("page") ?? "1", 10);
  const rawPageSize = Number.parseInt(
    searchParams.get("pageSize") ?? String(defaultPageSize),
    10
  );

  const page = Number.isNaN(rawPage) || rawPage < 1 ? 1 : rawPage;
  const pageSize =
    Number.isNaN(rawPageSize) || rawPageSize < 1
      ? defaultPageSize
      : Math.min(rawPageSize, maxPageSize);

  const search = sanitizePlainText(searchParams.get("search") ?? "").slice(0, 120);

  const rawSortBy = searchParams.get("sortBy") ?? options.defaultSortBy ?? "createdAt";
  const sortBy =
    options.allowedSortFields && !options.allowedSortFields.includes(rawSortBy)
      ? options.defaultSortBy ?? "createdAt"
      : rawSortBy;

  const rawSortOrder = searchParams.get("sortOrder")?.toLowerCase();
  const sortOrder: "asc" | "desc" = rawSortOrder === "asc" ? "asc" : "desc";

  return {
    page,
    pageSize,
    skip: (page - 1) * pageSize,
    search,
    sortBy,
    sortOrder,
  };
}

export function buildPaginationMeta(total: number, page: number, pageSize: number) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  return {
    total,
    page,
    pageSize,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };
}
