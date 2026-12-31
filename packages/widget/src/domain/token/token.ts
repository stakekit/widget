import { Schema, SchemaTransformation, Struct } from "effect";

import * as LegacyApi from "../../generated/api/legacy-schema.ts";
import * as YieldApi from "../../generated/api/yield-schema.ts";
import { addressIdentity, TokenAddress } from "../identity/identifiers.ts";

// Host wallets receive the whole token as `SKToken`, so every field it
// publishes is picked.
export const Token = Schema.Struct({
  ...Struct.pick(YieldApi.TokenDto.fields, [
    "symbol",
    "name",
    "network",
    "logoURI",
    "isPoints",
    "coinGeckoId",
  ]),
  address: Schema.optionalKey(TokenAddress),
  decimals: Schema.Finite.check(Schema.isInt()),
});
export type Token = typeof Token.Type;

/** A Legacy API token, decoded through the fields `Token` reads. */
export const LegacyToken = LegacyApi.TokenDto.mapFields(
  Struct.pick([
    "symbol",
    "name",
    "decimals",
    "network",
    "address",
    "logoURI",
    "isPoints",
    "coinGeckoId",
  ])
).pipe(Schema.decodeTo(Token));

/**
 * Internal token identity: `${network}-${symbol}-${address}`. Never host input.
 * `tokenString` is its only producer: it builds the value from a decoded
 * token's network, symbol and address identity, so the brand holds by
 * construction.
 */
const TokenString = Schema.String.pipe(Schema.brand("TokenString"));
export type TokenString = typeof TokenString.Type;

type TokenLike = Pick<Token, "symbol" | "network" | "address">;

const identityAddress = (token: TokenLike) =>
  token.address === undefined ? "<no-address>" : addressIdentity(token.address);

export const tokenString = (token: TokenLike): TokenString =>
  TokenString.make(
    `${token.network}-${token.symbol}-${identityAddress(token)}`
  );

export const equalTokens = (a: TokenLike, b: TokenLike) =>
  tokenString(a) === tokenString(b);

// Symbols differ across lists (WBTC vs wBTC); compare contracts.
export const sameTokenContract = (
  a: Pick<Token, "address" | "network">,
  b: Pick<Token, "address" | "network">
) =>
  a.network === b.network &&
  !!a.address &&
  !!b.address &&
  addressIdentity(a.address) === addressIdentity(b.address);

/**
 * Token reference hosts write in `token`, `initToken` and
 * `preferredTokenYieldsPerNetwork`: `${network}-${address}`, with an empty
 * address for native tokens. Case-insensitive, so it is stored lowercase.
 */
export const HostTokenKey = Schema.String.pipe(
  Schema.decodeTo(
    Schema.String.pipe(Schema.brand("HostTokenKey")),
    SchemaTransformation.toLowerCase()
  )
);
export type HostTokenKey = typeof HostTokenKey.Type;

const decodeHostTokenKey = Schema.decodeSync(HostTokenKey);

export const hostTokenKey = (token: Pick<Token, "network" | "address">) =>
  decodeHostTokenKey(`${token.network}-${token.address ?? ""}`);

/** Yield API sentinel for a network's native token in `inputToken`/`outputToken`. */
export const NATIVE_TOKEN_ADDRESS = "0x";

export const getTokenArgumentAddress = (token: Pick<Token, "address">) =>
  token.address ?? NATIVE_TOKEN_ADDRESS;
