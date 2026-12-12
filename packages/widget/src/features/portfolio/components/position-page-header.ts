import { Schema } from "effect";
import { Command, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { PageHeader } from "../../../ui/index.ts";
import { trackEvent } from "../../tracking/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { PositionsRoute } from "./position-rows.ts";

const PositionPageHeaderMessage = UiSchema.TaggedEnum({ PressedBack: {} });
/**
 * The head of a page nested under the positions list, such as a yield or a
 * borrow position: back, then the trail from the list's tab to the page.
 * Back returns to the positions list, or, while a flow runs in the page,
 * steps back through the Widget's history.
 */
export const PositionPageHeader = Html.component({
  name: "PositionPageHeader",
  props: Schema.Struct({
    back: Schema.Literals(["PositionsList", "History"]),
    /** The page's name; null, the trail stops at the tab. */
    title: Schema.NullOr(Schema.String),
  }),
  model: Schema.Null,
  message: PositionPageHeaderMessage,
  reads: { instance: WidgetInstanceKey },
}).make({
  init: () => null,
  update: ($) =>
    $.run(trackEvent("Back clicked")).run(
      $.props.back === "History"
        ? Router.Back.make().pipe(Command.asNoop)
        : Router.push(PositionsRoute, PositionsRoute.Positions()).pipe(
            Command.asNoop
          )
    ),
  view: (h) => {
    const { t } = h.reads.instance.translator;
    return PageHeader(h, {
      parent: t("tabs.manage"),
      title: h.props.title ?? undefined,
      back: {
        label: t("shared.back"),
        onPress: PositionPageHeaderMessage.PressedBack(),
        testId: "position-page-back",
      },
    });
  },
});
