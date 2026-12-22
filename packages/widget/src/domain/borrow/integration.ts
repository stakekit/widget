import { Schema, Struct } from "effect";

import * as BorrowApi from "../../generated/api/borrow.ts";
import { TolerantArray } from "../decoding/response-schema.ts";
import { IntegrationId } from "./ids.ts";

// Advertised `actions` are unread, and a network the client does not know only
// removes that network, so new backend capabilities keep the integration.
export const Integration = Schema.Struct({
  ...Struct.pick(BorrowApi.IntegrationDto.fields, ["name", "metadata"]),
  id: IntegrationId,
  // Only matches its supplies with Earn deposits: one without it still works.
  providerId: Schema.optionalKey(BorrowApi.IntegrationDto.fields.providerId),
  networks: TolerantArray(BorrowApi.IntegrationDto.fields.networks.value, {
    operation: "borrow-integration-networks",
  }),
});
export type Integration = typeof Integration.Type;
