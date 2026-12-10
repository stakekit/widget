import {
  Effect,
  Schema,
  SchemaGetter,
  SchemaParser,
  type SchemaAST,
} from "effect";
import { Query } from "effect/ui";

import {
  PriceRequest,
  PriceResponse,
  Prices,
} from "#legacy/domain/finance/prices.ts";
import { tokenString } from "#legacy/domain/token/token.ts";
import { LegacyResourceSource } from "#legacy/services/api/resource-sources.ts";

import { ApiInputReadError } from "../conventions.ts";

/** A prices request as the JSON its args key holds. */
const PriceRequestJson = Schema.fromJsonString(
  Schema.toCodecJson(Schema.toType(PriceRequest))
);
const encodeRequestJson = Schema.encodeSync(PriceRequestJson);

/** cyrb53: a 53-bit string hash; `seed` gives an independent one. */
const hash53 = (text: string, seed: number) => {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
};

type Digested = {
  /** A second, independent hash of the JSON: tells a collision apart. */
  readonly check: number;
  /** The live requests keyed by this digest. */
  readonly requests: Set<WeakRef<PriceRequest>>;
};

/**
 * The args keys of prices requests: a short digest of a request's JSON
 * (`USD:500:<hash>`) instead of the JSON itself. Effect UI keys every
 * query's args each render, so a 500-token request (Earn's balances, ~100 KB
 * of JSON) cost a few milliseconds per amount keystroke as JSON.
 *
 * A digest decodes through the requests it was given for, while one of them
 * lives (the query cache holds the args of each entry). Content keys a
 * digest, so equivalent requests share one entry. A request whose digest
 * another request's different JSON holds, or one past `capacity` live
 * digests, keeps the full JSON as its key: a digest never stands for two
 * requests. Exported for its tests, which force a collision with `hash`.
 */
export const priceRequestKeys = ({
  capacity,
  hash = hash53,
}: Readonly<{
  capacity: number;
  hash?: (text: string, seed: number) => number;
}>) => {
  const keys = new WeakMap<PriceRequest, string>();
  const digests = new Map<string, Digested>();
  const released = new FinalizationRegistry<
    Readonly<{ digest: string; request: WeakRef<PriceRequest> }>
  >(({ digest, request }) => {
    const found = digests.get(digest);
    found?.requests.delete(request);
    if (found?.requests.size === 0) digests.delete(digest);
  });
  const keyOf = (request: PriceRequest): string => {
    const json = encodeRequestJson(request);
    const digest = `${request.currency}:${request.tokenList.length}:${hash(json, 0).toString(36)}`;
    const check = hash(json, 1);
    const found = digests.get(digest);
    if (
      found === undefined ? digests.size >= capacity : found.check !== check
    ) {
      return json;
    }
    const ref = new WeakRef(request);
    const entry = found ?? { check, requests: new Set() };
    entry.requests.add(ref);
    digests.set(digest, entry);
    released.register(request, { digest, request: ref });
    return digest;
  };
  return {
    encode: (request: PriceRequest): string => {
      const found = keys.get(request);
      if (found !== undefined) return found;
      const key = keyOf(request);
      keys.set(request, key);
      return key;
    },
    /** The live request a digest stands for, if any. */
    decode: (key: string): PriceRequest | undefined => {
      for (const ref of digests.get(key)?.requests ?? []) {
        const request = ref.deref();
        if (request !== undefined) return request;
      }
      return undefined;
    },
  };
};

const requestKeys = priceRequestKeys({ capacity: 256 });

/**
 * A prices request as query args, keyed by `requestKeys`, which each request
 * object encodes once: a page that asks for the same request render after
 * render, such as Earn's 500 balances while an amount is typed, keys it once
 * and then only by its short digest. A key that is no live digest decodes as
 * JSON, so an unknown digest fails as a Schema issue.
 */
const PriceRequestArgs = Schema.declare(
  (input): input is PriceRequest =>
    typeof input === "object" &&
    input !== null &&
    "currency" in input &&
    "tokenList" in input &&
    Array.isArray(input.tokenList),
  {
    expected: "a prices request",
    toCodecJson: () =>
      Schema.link<PriceRequest>()(Schema.String, {
        decode: SchemaGetter.transformEffect(
          (key: string, options: SchemaAST.ParseOptions) => {
            const request = requestKeys.decode(key);
            return request === undefined
              ? SchemaParser.decodeUnknownEffect(PriceRequestJson)(key, options)
              : Effect.succeed(request);
          }
        ),
        encode: SchemaGetter.transform(requestKeys.encode),
      }),
  }
);

/**
 * A prices request as query args, normalized so requests for the same
 * tokens in any order, repeated or not, share one entry.
 */
export const tokenPricesArgs = (request: PriceRequest): PriceRequest => {
  const byIdentity = new Map(
    request.tokenList.map((token) => [tokenString(token), token])
  );
  return {
    currency: request.currency,
    tokenList: [...byIdentity.entries()]
      .sort(([first], [second]) => first.localeCompare(second))
      .map(([, token]) => token),
  };
};

/** The prices of some tokens in a currency; none without tokens. */
export class TokenPrices extends Query.Service<TokenPrices>()(
  "@stakekit/widget-next/queries/TokenPrices",
  {
    args: PriceRequestArgs,
    success: Schema.toType(PriceResponse),
    error: ApiInputReadError,
    staleTime: "2 minutes",
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* LegacyResourceSource;
      return (request) =>
        request.tokenList.length === 0
          ? Effect.succeed(new Prices(new Map()))
          : source.getPrices(request);
    })
  );
}
