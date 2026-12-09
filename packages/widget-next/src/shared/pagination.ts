/**
 * Reading every page of an offset-paginated API list (copied from the old
 * package's `shared/effect/pagination.ts` without its Atom pull helpers).
 */
import { Effect, Option } from "effect";
import { chunksOf } from "effect/Array";

type PaginatedPage<Item> = {
  readonly items?: ReadonlyArray<Item> | null;
  readonly limit?: number | null;
  readonly offset?: number | null;
  /** Required: a page schema that drops it would silently stop at page one. */
  readonly total: number;
};

type PaginationMetadata = {
  readonly limit: number;
  readonly offset: number;
  readonly total: number;
};

export const API_MAX_PAGE_SIZE = 100;
export const YIELD_IDS_CHUNK_SIZE = 20;

/** The offset of the page after this one, none on the last page. */
export const getNextPageOffset = ({
  limit,
  offset,
  total,
}: PaginationMetadata): Option.Option<number> => {
  const nextOffset = offset + limit;

  return limit > 0 && nextOffset < total
    ? Option.some(nextOffset)
    : Option.none<number>();
};

/**
 * Every item of a list: the first page, then the rest at once, as many as
 * its total says, at the page size the API answered with.
 */
export const loadAllPages = <Item, E, R>({
  concurrency,
  fetchPage,
  pageSize,
}: {
  readonly concurrency: number;
  readonly fetchPage: (
    offset: number
  ) => Effect.Effect<PaginatedPage<Item>, E, R>;
  readonly pageSize: number;
}): Effect.Effect<Array<Item>, E, R> =>
  Effect.gen(function* () {
    const firstPage = yield* fetchPage(0);
    const total = firstPage.total ?? 0;
    const effectivePageSize =
      firstPage.limit && firstPage.limit > 0 ? firstPage.limit : pageSize;
    const nextOffset = (firstPage.offset ?? 0) + effectivePageSize;
    const remainingOffsets = Array.from(
      {
        length: Math.max(
          0,
          Math.ceil((total - nextOffset) / effectivePageSize)
        ),
      },
      (_, index) => nextOffset + index * effectivePageSize
    );
    const remainingItems = yield* Effect.forEach(remainingOffsets, fetchPage, {
      concurrency,
    }).pipe(Effect.map((pages) => pages.flatMap((page) => page.items ?? [])));

    return [...(firstPage.items ?? []), ...remainingItems];
  });

type LoadAllPagesByIdChunksParams<Id, Item, E, R> = {
  readonly chunkSize: number;
  readonly concurrency: number;
  readonly fetchPage: (params: {
    readonly ids: ReadonlyArray<Id>;
    readonly offset: number;
  }) => Effect.Effect<PaginatedPage<Item>, E, R>;
  readonly getItemId: (item: Item) => Id;
  readonly ids: ReadonlyArray<Id>;
  readonly pageSize: number;
};

/**
 * Every item with one of `ids`, asked for in chunks of ids, each read to its
 * last page; in the order the ids first appear, each once.
 */
export const loadAllPagesByIdChunks = <Id, Item, E, R>({
  chunkSize,
  concurrency,
  fetchPage,
  getItemId,
  ids,
  pageSize,
}: LoadAllPagesByIdChunksParams<Id, Item, E, R>): Effect.Effect<
  Array<Item>,
  E,
  R
> =>
  Effect.gen(function* () {
    const uniqueIds = [...new Set(ids)];

    if (uniqueIds.length === 0) return [];

    const pagesByChunk = yield* Effect.forEach(
      chunksOf(uniqueIds, Math.max(1, chunkSize)),
      (chunk) =>
        loadAllPages({
          concurrency,
          fetchPage: (offset) => fetchPage({ ids: chunk, offset }),
          pageSize,
        }),
      { concurrency }
    );
    const itemsById = new Map<Id, Item>();

    for (const item of pagesByChunk.flat()) {
      const id = getItemId(item);
      if (!itemsById.has(id)) itemsById.set(id, item);
    }

    return uniqueIds.flatMap((id) => {
      const item = itemsById.get(id);
      return item ? [item] : [];
    });
  });
