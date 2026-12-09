/**
 * `?gallery`: every Design System Case (`cases.ts`), grouped by part, each
 * mounted with `BrowserCase.mount` as the Case test mounts it: in a theme
 * root inside an open shadow root that adopted the widget's shadow sheet,
 * in the color scheme and Appearance Preset picked at the top.
 */
import { Effect, Schema } from "effect";
import { Component, Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { BrowserCase } from "effect/ui/html/testing";

import { devShadowSheet } from "../../vite/dev-shadow-styles.ts";
import { caseThemeRoot, caseThemes, galleryCases } from "./cases.ts";

/**
 * Mounts Case `index` of `galleryCases` in theme `theme` of `caseThemes` for
 * as long as its element lives.
 */
const MountCase = Mount.make(
  "MountCase",
  { args: { index: Schema.Number, theme: Schema.Number } },
  (node: HTMLElement, { index, theme }) =>
    Effect.gen(function* () {
      const galleryCase = galleryCases[index];
      const caseTheme = caseThemes[theme];
      if (galleryCase !== undefined && caseTheme !== undefined) {
        const shadow = node.shadowRoot ?? node.attachShadow({ mode: "open" });
        shadow.replaceChildren();
        shadow.adoptedStyleSheets = [devShadowSheet(node.ownerDocument)];
        yield* BrowserCase.mount(
          galleryCase.case,
          caseThemeRoot(shadow, caseTheme.settings)
        );
      }
      return Component.noop;
    })
);

const parts = [...new Set(galleryCases.map(({ part }) => part))];

const GalleryMessage = UiSchema.TaggedEnum({
  SelectedTheme: { theme: Schema.Number },
});

export const Gallery = Html.component({
  name: "Gallery",
  model: Schema.Struct({ theme: Schema.Number }),
  message: GalleryMessage,
}).make({
  init: () => ({ theme: 0 }),
  update: {
    SelectedTheme: ($, { theme }) => $.evolve({ theme }),
  },
  view: (h, { theme }) =>
    h.main.class("pg-gallery").children(
      h.h1("Design System"),
      h.label.class("pg-field").children(
        "Color scheme and Appearance Preset",
        h.select
          .value(String(theme))
          .on("change", ({ value }) =>
            GalleryMessage.SelectedTheme({ theme: Number(value) })
          )
          .children(
            ...caseThemes.map(({ name }, index) =>
              h.option.attr("value", String(index)).children(name)
            )
          )
      ),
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
                      .key(`${String(index)}/${String(theme)}`)
                      .children(
                        h.figcaption(galleryCase.name),
                        h.div
                          .class("pg-case")
                          .onMount(MountCase({ index, theme }))
                      ),
                  ]
                : []
            )
          )
      )
    ),
});
