import { isLedgerLiveNetwork } from "../wallet/ledger-live-networks";
import type { EarnYield } from "./yield-schema";

/**
 * Whether Ledger Live can enter the yield: the Yield API marks it as
 * supported and its network has a Ledger Live Transaction converter. Exits
 * and pending actions are never gated.
 */
export const isLedgerLiveEnterable = (
  yieldDto: Pick<EarnYield, "mechanics" | "token">
): boolean =>
  yieldDto.mechanics.supportsLedgerWalletApi === true &&
  isLedgerLiveNetwork(yieldDto.token.network);
