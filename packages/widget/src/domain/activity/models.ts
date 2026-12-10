import { Schema, Struct } from "effect";

import * as YieldApi from "../../generated/api/yield-schema.ts";
import { TolerantArray } from "../decoding/response-schema.ts";
import { YieldAction } from "../earn/action-models.ts";

export const ActivityActionsPage = Schema.Struct({
  ...Struct.pick(YieldApi.ActionsControllerGetActions200.fields, [
    "total",
    "offset",
    "limit",
  ]),
  items: Schema.optionalKey(
    TolerantArray(YieldAction, {
      operation: "activity-actions",
    })
  ),
});
export type ActivityActionsPage = typeof ActivityActionsPage.Type;
