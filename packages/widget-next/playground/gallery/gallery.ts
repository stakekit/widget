/**
 * `?gallery`: every Design System Case (`cases.ts`), grouped by part, each
 * mounted with `BrowserCase.mount` as the Case test mounts it.
 */
import { Effect, Schema } from "effect";
import { Component, Mount } from "effect/ui";
import { Html } from "effect/ui/html";
import { BrowserCase } from "effect/ui/html/testing";

import { galleryCases } from "./cases.ts";

/** Mounts Case `index` of `galleryCases` for as long as its element lives. */
const MountCase = Mount.make(
  "MountCase",
  { args: { index: Schema.Number } },
  (node: HTMLElement, { index }) =>
    Effect.gen(function* () {
      const galleryCase = galleryCases[index];
      if (galleryCase !== undefined) {
        yield* BrowserCase.mount(galleryCase.case, node);
      }
      return Component.noop;
    })
);

const parts = [...new Set(galleryCases.map(({ part }) => part))];

export const Gallery = Html.component({
  name: "Gallery",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.main.class("pg-gallery").children(
      h.h1("Design System"),
      parts.length === 0
        ? h.p
            .class("pg-hint")
            .children("No Design System Case yet (issue 07 adds them).")
        : null,
      ...parts.map((part) =>
        h.section
          .key(part)
          .class("pg-section")
          .children(
            h.h2(part),
            ...galleryCases.flatMap((galleryCase, index) =>
              galleryCase.part === part
                ? [
                    h.figure
                      .key(String(index))
                      .children(
                        h.figcaption(galleryCase.name),
                        h.div.class("pg-case").onMount(MountCase({ index }))
                      ),
                  ]
                : []
            )
          )
      )
    ),
});
