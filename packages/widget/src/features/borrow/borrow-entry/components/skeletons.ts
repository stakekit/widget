import type { Html } from "effect/ui/html";

import { Card, Skeleton, Stack } from "../../../../ui/index.ts";

/** The entry form while its markets or wallet load. */
export const borrowFormSkeleton = <M>(h: Html.H<M>) =>
  Stack(h, { gap: 8 })
    .attr("aria-busy", "true")
    .children(
      [0, 1].map((index) =>
        Card(h, { padding: 16 })
          .key(`amount-${index}`)
          .children(
            Stack(h, { gap: 12 }).children(
              Skeleton(h, { shape: "line", width: "quarter" }),
              Stack(h, {
                direction: "row",
                align: "center",
                justify: "between",
                gap: 12,
              }).children(
                Skeleton(h, { shape: "line", width: "half" }),
                Skeleton(h, { shape: "rect", height: "sm", width: "quarter" })
              ),
              Skeleton(h, { shape: "line", width: "quarter" })
            )
          )
      ),
      Skeleton(h, { shape: "rect", height: "lg" })
    );

/** A market's details while the catalog loads. */
export const borrowDetailsSkeleton = <M>(h: Html.H<M>) =>
  Stack(h, { gap: 16 })
    .attr("aria-busy", "true")
    .children(
      Stack(h, { direction: "row", align: "center", gap: 12 }).children(
        Skeleton(h, { shape: "circle", size: "lg" }),
        Stack(h, { gap: 4, grow: true }).children(
          Skeleton(h, { shape: "line", width: "half" }),
          Skeleton(h, { shape: "line", width: "threeQuarters" })
        )
      ),
      Stack(h, { direction: "row", gap: 16 }).children(
        [0, 1].map((index) =>
          Stack(h, { gap: 4, grow: true })
            .key(`metric-${index}`)
            .children(
              Skeleton(h, { shape: "line", width: "half" }),
              Skeleton(h, { shape: "line", width: "threeQuarters" })
            )
        )
      ),
      [0, 1, 2, 3].map((index) =>
        Stack(h, { direction: "row", justify: "between", gap: 16 })
          .key(`row-${index}`)
          .children(
            Skeleton(h, { shape: "line", width: "half" }),
            Skeleton(h, { shape: "line", width: "quarter" })
          )
      )
    );
