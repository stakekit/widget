import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Box } from "../../../ui/index.ts";
import { HelpRequestKey } from "../../preferences/index.ts";
import {
  type HelpContent,
  HelpDialog,
  helpTitles,
  TermsDialog,
  termsAcknowledgement,
} from "../../preferences/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { RichErrorModal } from "./rich-error-modal.ts";

const GlobalModalsMessage = UiSchema.TaggedEnum({
  ClosedHelp: { request: Schema.Number },
  ClosedGeoBlock: {},
  ChangedTerms: { acknowledged: Schema.NullOr(Schema.Boolean) },
});

/**
 * The shell's global modals (spec §7): the geo-block notice while the API
 * refuses the user's region, until "Got it"; then the terms of use while a
 * host requiring them has not had them acknowledged on this device; the help
 * dialog the host asked for with `openHelp`, until closed; and, when no
 * notice or terms show, the rich error dialog.
 */
export const GlobalModals = Html.component({
  name: "GlobalModals",
  model: Schema.Struct({
    /** The last help request the user closed; 0 before any. */
    closedHelp: Schema.Number,
    closedGeoBlock: Schema.Boolean,
    /** Whether this device acknowledged the terms; `null` until known. */
    termsAcknowledged: Schema.NullOr(Schema.Boolean),
  }),
  message: GlobalModalsMessage,
  reads: { instance: WidgetInstanceKey, help: HelpRequestKey },
}).make({
  init: () => ({
    closedHelp: 0,
    closedGeoBlock: false,
    termsAcknowledged: null,
  }),
  update: {
    ClosedHelp: ($, { request }) => $.evolve({ closedHelp: request }),
    ClosedGeoBlock: ($) => $.evolve({ closedGeoBlock: true }),
    ChangedTerms: ($, { acknowledged }) =>
      $.evolve({ termsAcknowledged: acknowledged }),
  },
  subscriptions: () => [
    termsAcknowledgement((acknowledged) =>
      GlobalModalsMessage.ChangedTerms({ acknowledged })
    ),
  ],
  view: (h, { closedHelp, closedGeoBlock, termsAcknowledged }) => {
    const { configuration, geoBlock, translator } = h.reads.instance;
    const help = h.reads.help;
    const dialog = (
      key: string,
      open: boolean,
      content: HelpContent,
      onClose: typeof GlobalModalsMessage.Type
    ) =>
      HelpDialog(h, {
        key,
        props: {
          open,
          content,
          trackedTitle: helpTitles(translator, content, null).trackedTitle,
        },
        onEmit: { Closed: () => onClose },
      });
    // The geo-block notice shows over everything else until "Got it".
    const geoBlockShown = geoBlock !== false && !closedGeoBlock;
    const termsShown =
      !geoBlockShown &&
      configuration.hostProfile.requiresTermsAcknowledgement &&
      termsAcknowledged === false;
    return Box(h).children(
      geoBlock !== false &&
        dialog(
          "geo-block",
          geoBlockShown,
          {
            _tag: "GeoBlock",
            geoBlock: {
              countryCode: geoBlock.countryCode,
              regionCode: geoBlock.regionCode ?? "",
              tags: [...geoBlock.tags],
            },
          },
          GlobalModalsMessage.ClosedGeoBlock()
        ),
      help !== null &&
        !geoBlockShown &&
        // Keyed by the request: each `openHelp` opens and records it again.
        dialog(
          `help-${help.request}`,
          help.request !== closedHelp,
          { _tag: "Help", topic: help.topic },
          GlobalModalsMessage.ClosedHelp({ request: help.request })
        ),
      termsShown && TermsDialog(h, { key: "terms" }),
      !geoBlockShown && !termsShown && RichErrorModal(h, { key: "rich-error" })
    );
  },
});
