import { Schema } from "effect";

import * as LegacyApi from "../../generated/api/legacy-schema.ts";
import * as YieldApi from "../../generated/api/yield-schema.ts";
import { intersectNetworkLiterals } from "./intersection.ts";
import type { Network as NetworkName } from "./network-name.ts";

export const Network = Schema.Literals(
  intersectNetworkLiterals(
    LegacyApi.Networks.literals,
    YieldApi.Networks.literals
  )
).annotate({ identifier: "Networks" });
export type Network = NetworkName;
