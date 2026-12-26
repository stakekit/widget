import { Schema } from "effect";

import * as YieldApi from "../../generated/api/yield-schema.ts";
import {
  ExternalRequestId,
  type TransactionHash,
} from "../identity/identifiers.ts";

const UnsuccessfulExternalStatus = Schema.Literals([
  "CANCELLED",
  "EXPIRED",
  "FAILED",
  "REJECTED",
]);
/** An External Request Outcome that ends the request without a broadcast. */
export type UnsuccessfulExternalStatus = typeof UnsuccessfulExternalStatus.Type;

/** Where a transaction's External Request stands, as Yield records it. */
export const ExternalRequest = Schema.TaggedUnion({
  /** The host holds it, approved or not: Yield has no hash and no outcome. */
  Pending: { id: ExternalRequestId },
  /** It was broadcast; the transaction's hash and status tell the rest. */
  Broadcast: { id: ExternalRequestId },
  /** The host ended it without a broadcast, which ends the Yield Action. */
  Ended: { id: ExternalRequestId, outcome: UnsuccessfulExternalStatus },
});
export type ExternalRequest = typeof ExternalRequest.Type;

/** The transaction fields Yield describes an External Request with. */
export const externalRequestFields = {
  externalId: Schema.optionalKey(ExternalRequestId),
  externalStatus: YieldApi.TransactionDto.fields.externalStatus,
};

/**
 * Yield gives a status only with its request's ID. One without it would read
 * as a transaction no host holds, which the wallet could sign again.
 */
export const identifiedRequest = Schema.makeFilter(
  ({
    externalId,
    externalStatus,
  }: Readonly<{ externalId?: string; externalStatus?: string }>) =>
    externalStatus === undefined || externalId !== undefined
      ? true
      : "expected externalStatus only with externalId"
);

/**
 * The only place the raw fields are interpreted. A hash wins over what the
 * host reported: a broadcast supersedes any other outcome. A broadcast whose
 * hash Yield does not give is still pending, as there is nothing to confirm.
 */
const readRequest = ({
  externalId: id,
  externalStatus,
  hash,
}: {
  readonly externalId: ExternalRequestId | undefined;
  readonly externalStatus: YieldApi.ExternalTransactionStatus | undefined;
  readonly hash: TransactionHash | null;
}): ExternalRequest | null => {
  if (id === undefined) return null;
  if (hash !== null) return { _tag: "Broadcast", id };
  return externalStatus === undefined ||
    externalStatus === "PENDING" ||
    externalStatus === "BROADCASTED"
    ? { _tag: "Pending", id }
    : { _tag: "Ended", id, outcome: externalStatus };
};

const writeRequest = (request: ExternalRequest | null) => {
  if (request === null) return {};
  const externalId = request.id;
  switch (request._tag) {
    case "Pending":
      return { externalId, externalStatus: "PENDING" } as const;
    case "Broadcast":
      return { externalId, externalStatus: "BROADCASTED" } as const;
    case "Ended":
      return { externalId, externalStatus: request.outcome } as const;
  }
};

type RawFields = Readonly<{
  externalId?: ExternalRequestId;
  externalStatus?: YieldApi.ExternalTransactionStatus;
  hash: TransactionHash | null;
}>;

/** A transaction with its raw fields read as its `external` request. */
export const decodeExternalRequest = <T extends RawFields>({
  externalId,
  externalStatus,
  hash,
  ...transaction
}: T) => ({
  ...transaction,
  hash,
  external: readRequest({ externalId, externalStatus, hash }),
});

export const encodeExternalRequest = <
  T extends Readonly<{ external: ExternalRequest | null }>,
>({
  external,
  ...transaction
}: T) => ({ ...transaction, ...writeRequest(external) });
