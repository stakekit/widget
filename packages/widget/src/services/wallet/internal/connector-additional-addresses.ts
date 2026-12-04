import type { Effect } from "effect";

import type { WalletAddress } from "../../../domain/identity/identifiers";
import type { AdditionalAddresses } from "../../../domain/wallet/address";
import type { WalletIntegrationError } from "../wallet-errors";

/**
 * Asks a connector for the Additional Addresses the Yield API needs for its
 * connected account, such as its public key; null when it needs none.
 */
export type ConnectorAdditionalAddresses = (
  address: WalletAddress
) => Effect.Effect<AdditionalAddresses | null, WalletIntegrationError>;
