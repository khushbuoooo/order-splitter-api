/** Which page of a list to return. */
export interface PageRequest {
  readonly page: number;
  readonly limit: number;
}

/** One page of results and the total number of matches. */
export interface Page<T> {
  readonly items: readonly T[];
  readonly total: number;
}

/** Pagination metadata returned next to a list. */
export interface PageMeta extends PageRequest {
  readonly total: number;
  readonly totalPages: number;
}

/** The default and largest page sizes of every list endpoint. */
export const PAGE_SIZE = { DEFAULT: 20, MAX: 100 } as const;

/** Builds the pagination metadata for a page of results. */
export function toPageMeta({ page, limit }: PageRequest, total: number): PageMeta {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}

/** Returns the slice of items for the requested page. */
export function paginate<T>(items: readonly T[], { page, limit }: PageRequest): Page<T> {
  const offset = (page - 1) * limit;
  return { items: items.slice(offset, offset + limit), total: items.length };
}
