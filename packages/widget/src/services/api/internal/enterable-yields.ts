import { Effect } from "effect";

import type { EarnYield } from "../../../domain/earn/yield-schema.ts";
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import type {
  LegacyResourceSource,
  YieldResourceSource,
} from "../resource-sources.ts";

/** The yields the host lets the user enter now; undefined for all of them. */
type EnterableYields = Effect.Effect<ReadonlySet<YieldId> | undefined>;

const closeUnlisted =
  (enterable: ReadonlySet<YieldId>) =>
  (yieldDto: EarnYield): EarnYield =>
    yieldDto.status.enter && !enterable.has(yieldDto.id)
      ? { ...yieldDto, status: { ...yieldDto.status, enter: false } }
      : yieldDto;

/**
 * The yields as if the API itself closed those the host does not let the user
 * enter: every query reads yields from here, so each of its readers sees them
 * closed. A closed yield can still be shown, exited and managed.
 */
export const withClosedYields = <
  Source extends Pick<
    YieldResourceSource["Service"],
    "getOpportunity" | "listYields"
  >,
>(
  source: Source,
  enterableYields: EnterableYields
): Source => ({
  ...source,
  getOpportunity: (yieldId) =>
    Effect.zipWith(
      source.getOpportunity(yieldId),
      enterableYields,
      (yieldDto, enterable) =>
        enterable === undefined ? yieldDto : closeUnlisted(enterable)(yieldDto)
    ),
  listYields: (request) =>
    Effect.zipWith(
      source.listYields(request),
      enterableYields,
      (page, enterable) =>
        enterable === undefined || page.items === undefined
          ? page
          : { ...page, items: page.items.map(closeUnlisted(enterable)) }
    ),
});

/**
 * The tokens the host lets the user enter a yield with, each with only those
 * yields. It also leaves out yields shown while the API has closed them: they
 * are offered only where the host allows them.
 */
export const withOfferedTokens = <
  Source extends Pick<LegacyResourceSource["Service"], "getTokenOptions">,
>(
  source: Source,
  enterableYields: EnterableYields
): Source => ({
  ...source,
  getTokenOptions: (request) =>
    Effect.zipWith(
      source.getTokenOptions(request),
      enterableYields,
      (options, enterable) =>
        enterable === undefined
          ? options
          : options.flatMap((option) => {
              const availableYields = option.availableYields.filter((id) =>
                enterable.has(id)
              );
              return availableYields.length === 0
                ? []
                : [{ ...option, availableYields }];
            })
    ),
});
