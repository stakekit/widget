import { Predicate } from "effect";

/** What a wallet's error may carry; every field is as the wallet sent it. */
type WalletErrorFields = Readonly<{
  code: unknown;
  message: unknown;
  name: unknown;
  statusCode: unknown;
}>;

const field = (error: unknown, key: string): unknown =>
  Predicate.hasProperty(error, key) ? error[key] : undefined;

/**
 * Whether a wallet's error, or one it wraps, matches. Errors wrap others under
 * `cause`; the Solana and Tron wallet adapters' under `error`. Some wallets
 * reject with a bare string, which reads as a message.
 */
export const someWalletError = (
  cause: unknown,
  matches: (error: WalletErrorFields) => boolean
): boolean => {
  const visited = new Set<unknown>();
  for (
    let current = cause;
    current !== undefined && !visited.has(current);
    current = field(current, "cause") ?? field(current, "error")
  ) {
    visited.add(current);
    if (
      matches({
        code: field(current, "code"),
        message: Predicate.isString(current)
          ? current
          : field(current, "message"),
        name: field(current, "name"),
        statusCode: field(current, "statusCode"),
      })
    )
      return true;
  }
  return false;
};

/**
 * Whether a wallet's error shows the user declined the request, by the code
 * EIP-1193 (4001) or WalletConnect (5000) gives it. Each wallet family turns
 * its own wording into this code where it calls the wallet.
 */
export const isWalletRejection = (cause: unknown): boolean =>
  someWalletError(
    cause,
    ({ code }) => code === 4001 || code === "4001" || code === 5000
  );
