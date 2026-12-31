import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import type { Html } from "effect/ui/html";

import { PageIntent } from "../../widget-shell/index.ts";
import { enterMessages } from "./position-enter-state.ts";
import { exitMessages } from "./position-exit-state.ts";
import { pendingMessages } from "./position-pending-state.ts";

export const PositionActionsMessage = UiSchema.TaggedEnum({
  SelectedAction: { action: Schema.Literals(["enter", "exit"]) },
  ApproachedPage: PageIntent,
  ...exitMessages,
  ...enterMessages,
  ...pendingMessages,
});
export type PositionActionsMessage = typeof PositionActionsMessage.Type;
export const reviewIntent = PositionActionsMessage.ApproachedPage({
  page: "YieldFlow",
});
export type H = Html.H<PositionActionsMessage>;
