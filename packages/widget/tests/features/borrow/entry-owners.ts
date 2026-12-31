import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";
import { connectedWallet, walletShare } from "../../support/wallet.ts";

/** The Borrow entry owners share this connected wallet across page changes. */
export const owner = {
  network: "ethereum" as const,
  address: WalletAddress.make("0xabcdef1111111111111111111111111111111111"),
};
export const connectedOwner = walletShare(connectedWallet(owner));
export const sameOwner = {
  ...owner,
  address: WalletAddress.make(owner.address.toUpperCase().replace("0X", "0x")),
};
export const otherOwner = {
  ...owner,
  address: WalletAddress.make("0x0000000000000000000000000000000000000002"),
};
