/**
 * `?gallery`: every Design System Case (`cases.ts`), grouped by part, each
 * mounted with `BrowserCase.mount` as the Case test mounts it: in a theme
 * root inside an open shadow root that adopted the widget's shadow sheet,
 * in the color scheme and Appearance Preset picked at the top. Each Case
 * sits in a frame of its own, so a modal Case that starts open keeps the
 * gallery usable.
 */
import { Effect, Schema } from "effect";
import { Component, Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { BrowserCase } from "effect/ui/html/testing";

import { devShadowSheet } from "../../vite/dev-shadow-styles.ts";
import { caseThemeRoot, caseThemes, galleryCases } from "./cases.ts";

/** The height a Case's frame takes while a popup is open in it. */
const popupFrameHeight = 480;

/**
 * Mounts Case `index` of `galleryCases` in theme `theme` of `caseThemes`, in
 * the frame `node`, for as long as the frame lives. Each Case has a document
 * of its own: an open modal Case makes its own page inert, not the gallery.
 * The frame takes its Case's height, or room for an open popup.
 */
const MountCase = Mount.make(
  "MountCase",
  { args: { index: Schema.Number, theme: Schema.Number } },
  (node: HTMLIFrameElement, { index, theme }) =>
    Effect.gen(function* () {
      const galleryCase = galleryCases[index];
      const caseTheme = caseThemes[theme];
      const frame = node.contentDocument;
      if (galleryCase !== undefined && caseTheme !== undefined && frame) {
        frame.body.style.margin = "0";
        const host = frame.createElement("div");
        host.className = "pg-case-host";
        frame.body.replaceChildren(host);
        const shadow = host.attachShadow({ mode: "open" });
        shadow.adoptedStyleSheets = [devShadowSheet(frame)];
        const fit = () => {
          const popupOpen =
            shadow.querySelector(":popover-open, :modal") !== null;
          node.style.height = `${String(
            Math.max(host.offsetHeight, popupOpen ? popupFrameHeight : 0)
          )}px`;
        };
        const resizes = new ResizeObserver(fit);
        const mutations = new MutationObserver(fit);
        resizes.observe(host);
        mutations.observe(shadow, {
          subtree: true,
          childList: true,
          attributes: true,
        });
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            resizes.disconnect();
            mutations.disconnect();
          })
        );
        yield* BrowserCase.mount(
          galleryCase.case,
          caseThemeRoot(shadow, caseTheme.settings)
        );
        fit();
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
                        h.iframe
                          .class("pg-case")
                          .attr("title", `${part} ${galleryCase.name}`)
                          .onMount(MountCase({ index, theme }))
                      ),
                  ]
                : []
            )
          )
      )
    ),
});
