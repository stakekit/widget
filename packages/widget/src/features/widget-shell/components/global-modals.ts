import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Box } from "../../../ui/index.ts";
import { closedHelpRequest, HelpRequestKey } from "../../preferences/index.ts";
import {
  geoBlockOf,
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
 * notice or terms show, the rich error dialog. Under maintenance only help
 * shows, over the maintenance notice.
 */
export const GlobalModals = Html.component({
  name: "GlobalModals",
  props: Schema.Struct({ underMaintenance: Schema.Boolean }),
  model: Schema.Struct({
    closedGeoBlock: Schema.Boolean,
    /** Whether this device acknowledged the terms; `null` until known. */
    termsAcknowledged: Schema.NullOr(Schema.Boolean),
  }),
  message: GlobalModalsMessage,
  reads: { instance: WidgetInstanceKey, help: HelpRequestKey },
}).make({
  init: () => ({
    closedGeoBlock: false,
    termsAcknowledged: null,
  }),
  update: {
    ClosedHelp: ($, { request }) =>
      $.send(HelpRequestKey, closedHelpRequest(request)),
    ClosedGeoBlock: ($) => $.evolve({ closedGeoBlock: true }),
    ChangedTerms: ($, { acknowledged }) =>
      $.evolve({ termsAcknowledged: acknowledged }),
  },
  subscriptions: () => [
    termsAcknowledgement((acknowledged) =>
      GlobalModalsMessage.ChangedTerms({ acknowledged })
    ),
  ],
  view: (h, { closedGeoBlock, termsAcknowledged }) => {
    const { underMaintenance } = h.props;
    const { configuration, translator } = h.reads.instance;
    const geoBlock = geoBlockOf(h.reads.instance.geoBlock);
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
    const geoBlockShown =
      geoBlock !== null && !closedGeoBlock && !underMaintenance;
    const termsShown =
      !geoBlockShown &&
      !underMaintenance &&
      configuration.hostProfile.requiresTermsAcknowledgement &&
      termsAcknowledged === false;
    return Box(h).children(
      geoBlock !== null &&
        dialog(
          "geo-block",
          geoBlockShown,
          {
            _tag: "GeoBlock",
            geoBlock,
          },
          GlobalModalsMessage.ClosedGeoBlock()
        ),
      help !== null &&
        !geoBlockShown &&
        // Keyed by the request: each `openHelp` opens and records it again.
        dialog(
          `help-${help.request}`,
          help.open,
          { _tag: "Help", topic: help.topic },
          GlobalModalsMessage.ClosedHelp({ request: help.request })
        ),
      termsShown && TermsDialog(h, { key: "terms" }),
      !geoBlockShown &&
        !termsShown &&
        !underMaintenance &&
        RichErrorModal(h, { key: "rich-error" })
    );
  },
});
