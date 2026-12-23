import type { Network } from "../network/contract.js";

/*
 * The host wallet contract: what the widget asks of a host-owned wallet
 * (`externalProviders`) and the transactions it hands over. Host-facing,
 * published through `public-api/types.ts`.
 */

type Hex = `0x${string}`;

export type SKEip712TypedData = {
  readonly domain: {
    readonly chainId?: number;
    readonly name?: string;
    readonly salt?: Hex;
    readonly verifyingContract?: Hex;
    readonly version?: string;
  };
  readonly message: Readonly<Record<string, unknown>>;
  readonly primaryType: string;
  readonly types: Readonly<
    Record<
      string,
      ReadonlyArray<{ readonly name: string; readonly type: string }>
    >
  >;
};

/** EVM transaction. The host wallet selects the nonce. */
type DecodedEVMTransaction = {
  to: Hex;
  from: Hex;
  data: Hex;
  value: Hex | undefined;
  gas: Hex;
  chainId: Hex;
} & (
  | {
      type: "0x2";
      maxFeePerGas: Hex;
      maxPriorityFeePerGas: Hex | undefined;
    }
  | {
      type: "0x1";
      gasPrice: Hex | undefined;
    }
);

/** Borrow EVM transaction. `type` follows the API; fee fields are `undefined` unless the API quotes them. The host wallet selects the nonce. */
type DecodedBorrowEVMTransaction = {
  to: Hex;
  from: Hex;
  data: Hex;
  value: Hex | undefined;
  gas: Hex;
  chainId: Hex;
} & (
  | {
      type: "0x0";
      gasPrice: Hex | undefined;
    }
  | {
      type: "0x2";
      maxFeePerGas: Hex | undefined;
      maxPriorityFeePerGas: Hex | undefined;
    }
);

type DecodedSolanaTransaction = string;

type DecodedTonTransaction =
  | { readonly seqno: bigint; readonly message: string }
  | ReadonlyArray<{
      readonly address: string;
      readonly amount: string;
      readonly payload: string;
    }>;

type DecodedTronTransaction = {
  readonly raw_data: {
    readonly contract: ReadonlyArray<Readonly<Record<string, unknown>>>;
    readonly ref_block_bytes: string;
    readonly ref_block_hash: string;
    readonly expiration: number;
    readonly timestamp: number;
    readonly data?: unknown;
    readonly fee_limit?: unknown;
  };
  readonly raw_data_hex: string;
  readonly txID: string;
  readonly visible: boolean;
};

type DecodedSubstrateTransaction = {
  readonly tx: {
    readonly address: string;
    readonly assetId?: Hex;
    readonly blockHash: Hex;
    readonly blockNumber: Hex;
    readonly era: Hex;
    readonly genesisHash: Hex;
    readonly metadataHash?: Hex;
    readonly method: string;
    readonly mode?: number;
    readonly nonce: Hex;
    readonly specVersion: Hex;
    readonly tip: Hex;
    readonly transactionVersion: Hex;
    readonly signedExtensions: ReadonlyArray<string>;
    readonly version: number;
    readonly metadataRpc: Hex;
  };
  readonly specName: string;
  readonly specVersion: number;
  readonly metadataRpc: Hex;
};

export type EvmTx = { type: "evm"; tx: DecodedEVMTransaction };
export type SolanaTx = { type: "solana"; tx: DecodedSolanaTransaction };
export type TonTx = { type: "ton"; tx: DecodedTonTransaction };

export type TronTx = { type: "tron"; tx: DecodedTronTransaction };
export type BittensorTx = {
  type: "bittensor";
  tx: DecodedSubstrateTransaction;
};

export type SKTx = EvmTx | SolanaTx | TonTx | TronTx | BittensorTx;

export type SKBorrowTx = { type: "evm"; tx: DecodedBorrowEVMTransaction };

export type SKNetwork = Network;

export type SKToken = {
  readonly symbol: string;
  readonly name: string;
  readonly decimals: number;
  readonly network: SKNetwork;
  readonly address?: string;
  readonly logoURI?: string;
  readonly isPoints?: boolean;
  readonly coinGeckoId?: string;
  readonly feeConfigurationId?: string;
};

export type SKActionArguments = {
  readonly amount?: string;
  readonly amountRaw?: string;
  readonly amounts?: ReadonlyArray<string>;
  readonly shareAmount?: string;
  readonly shareAmountRaw?: string;
  readonly validatorAddress?: string;
  readonly validatorAddresses?: ReadonlyArray<string>;
  readonly providerId?: string;
  readonly duration?: number;
  readonly inputToken?: string;
  readonly inputTokenNetwork?: SKNetwork;
  readonly outputToken?: string;
  readonly outputTokenNetwork?: SKNetwork;
  readonly subnetId?: number;
  readonly tronResource?: "BANDWIDTH" | "ENERGY";
  readonly feeConfigurationId?: string;
  readonly cosmosPubKey?: string;
  readonly tezosPubKey?: string;
  readonly cAddressBech?: string;
  readonly pAddressBech?: string;
  readonly executionMode?: "individual" | "batched";
  readonly ledgerWalletApiCompatible?: boolean;
  readonly useMaxAmount?: boolean;
  readonly useInstantExecution?: boolean;
  readonly useAutoClaim?: boolean;
  readonly skipPrechecks?: boolean;
  readonly useMaxAllowance?: boolean;
  readonly feePayerAddress?: string;
  readonly receiverAddress?: string;
  readonly rangeMin?: string;
  readonly rangeMax?: string;
  readonly percentage?: number;
  readonly tokenId?: string;
};

export type SKActionType =
  | "STAKE"
  | "UNSTAKE"
  | "WITHDRAW_REQUEST"
  | "INSTANT_WITHDRAW"
  | "CLAIM_REWARDS"
  | "AUTO_SWEEP_UNSTAKE_REWARDS"
  | "AUTO_SWEEP_WITHDRAW_REWARDS"
  | "RESTAKE_REWARDS"
  | "WITHDRAW"
  | "WITHDRAW_ALL"
  | "RESTAKE"
  | "CLAIM_UNSTAKED"
  | "REFUND_REQUEST"
  | "UNLOCK_LOCKED"
  | "STAKE_LOCKED"
  | "VOTE"
  | "REVOKE"
  | "VOTE_LOCKED"
  | "REVOTE"
  | "REBOND"
  | "MIGRATE"
  | "VERIFY_WITHDRAW_CREDENTIALS"
  | "DELEGATE"
  | "MERGE"
  | "CANCEL_PENDING"
  | "WRAP"
  | "UNWRAP";

export type SKTransactionType =
  | "SWAP"
  | "DEPOSIT"
  | "APPROVAL"
  | "STAKE"
  | "SET_OPERATOR"
  | "CLAIM_UNSTAKED"
  | "REFUND_REQUEST"
  | "CLAIM_REWARDS"
  | "RESTAKE_REWARDS"
  | "UNSTAKE"
  | "SPLIT"
  | "MERGE"
  | "LOCK"
  | "UNLOCK"
  | "SUPPLY"
  | "ADD_LIQUIDITY"
  | "REMOVE_LIQUIDITY"
  | "BRIDGE"
  | "VOTE"
  | "REVOKE"
  | "RESTAKE"
  | "REBOND"
  | "WITHDRAW"
  | "WITHDRAW_ALL"
  | "CREATE_ACCOUNT"
  | "REVEAL"
  | "MIGRATE"
  | "DELEGATE"
  | "UNDELEGATE"
  | "UTXO_P_TO_C_IMPORT"
  | "UTXO_C_TO_P_IMPORT"
  | "WRAP"
  | "UNWRAP"
  | "UNFREEZE_LEGACY"
  | "UNFREEZE_LEGACY_BANDWIDTH"
  | "UNFREEZE_LEGACY_ENERGY"
  | "UNFREEZE_BANDWIDTH"
  | "UNFREEZE_ENERGY"
  | "FREEZE_BANDWIDTH"
  | "FREEZE_ENERGY"
  | "UNDELEGATE_BANDWIDTH"
  | "UNDELEGATE_ENERGY"
  | "P2P_NODE_REQUEST"
  | "CREATE_EIGENPOD"
  | "VERIFY_WITHDRAW_CREDENTIALS"
  | "START_CHECKPOINT"
  | "VERIFY_CHECKPOINT_PROOFS"
  | "QUEUE_WITHDRAWALS"
  | "COMPLETE_QUEUED_WITHDRAWALS"
  | "LZ_DEPOSIT"
  | "LZ_WITHDRAW"
  | "LUGANODES_PROVISION"
  | "LUGANODES_EXIT_REQUEST"
  | "INFSTONES_PROVISION"
  | "INFSTONES_EXIT_REQUEST"
  | "INFSTONES_CLAIM_REQUEST"
  | "BATCH"
  | "REDEEM"
  | "CANCEL_PENDING";

export type ActionMeta = {
  actionId: string;
  /** `unknown` is a type the Yield API added after this widget version. */
  actionType: SKActionType | "unknown";
  address?: string;
  amount: string | null;
  amountRaw?: string | null;
  rawArguments?: SKActionArguments | null;
  yieldId?: string;
  inputToken: SKToken | undefined;
  /**
   * Who runs the action: its validators (for a redelegation, those it
   * leaves), or the yield's own provider when it has none. A validator whose
   * name is missing or couldn't be read has its address as `name`; a yield's
   * provider has no `address`.
   */
  providersDetails: Array<{
    name: string;
    address: string | undefined;
    rewardRate: number | undefined;
    rewardType: string | undefined;
    website: string | undefined;
    logo: string | undefined;
  }>;
};

type NonNullishValue = NonNullable<unknown>;

export type SKTxMeta = ActionMeta & {
  /**
   * Yield's ID of the transaction, the same whenever it is retried. A
   * transaction the widget builds itself, such as a Zama approval or
   * conversion, has an ID for each send: the same while its outcome is open or
   * after the user declined, and a new one once it reverted, was dropped,
   * approved too little or is needed again, or when the user starts over.
   */
  txId: string;
  txType: SKTransactionType;
  structuredTransaction?: NonNullishValue | null | undefined;
  annotatedTransaction?: NonNullishValue | null | undefined;
  gasEstimate?: string | undefined;
  /**
   * Present, and `true`, only when `sendTransaction` may resolve to
   * `{ type: "pending", externalId }` for this call: the wallet implements
   * `getTransactionStatus` and Yield records the transaction. Absent
   * otherwise; then resolve to an immediate result.
   */
  externalRequest?: true;
};

/**
 * Outcome of `SKWallet.sendTransaction`.
 * - `success`: the transaction was broadcast, with its hash.
 * - `cancelled`: the user declined in the wallet. Nothing was broadcast.
 * - `error`: the request failed. Include `txHash` whenever the transaction
 *   was broadcast before the failure (for example a receipt timeout): the
 *   Widget then tracks that transaction instead of asking to sign it again.
 * - `pending`: the host accepted the request and will broadcast it later,
 *   for example after approvals. `externalId` is the host's permanent,
 *   non-secret ID for the request, 1 to 255 characters, unique within the
 *   Yield project; the Widget follows it through `getTransactionStatus`.
 *   Only valid when `txMeta.externalRequest` is `true`.
 */
export type SKTransactionResult =
  | { type: "success"; txHash: string }
  | { type: "cancelled" }
  | { type: "error"; error: string; txHash?: string }
  | { type: "pending"; externalId: string };

/**
 * Status of an External Transaction Request, from
 * `SKWallet.getTransactionStatus`.
 * - `pending`: waiting for approval. `approved`: approved, not yet broadcast.
 *   Both may carry approval counts and a link to the request in the host.
 * - `broadcast`: broadcast on-chain with `txHash`.
 * - `rejected`, `cancelled`, `failed`, `expired`: definitive; the Yield
 *   Action ends.
 * - `not_found`: no such request is visible to this user. Not an outcome:
 *   the Widget keeps waiting and never asks to sign again.
 */
export type SKTransactionStatus =
  | {
      readonly status: "pending" | "approved";
      readonly approvals?: {
        readonly received: number;
        readonly required: number;
      };
      readonly url?: string;
    }
  | { readonly status: "broadcast"; readonly txHash: string }
  | {
      readonly status:
        | "rejected"
        | "cancelled"
        | "failed"
        | "expired"
        | "not_found";
    };

/**
 * Outcome of `SKWallet.signMessage`: the signature, or `cancelled` when the
 * user declined in the wallet.
 */
export type SKSignMessageResult =
  | { type: "success"; signature: string }
  | { type: "cancelled" }
  | { type: "error"; error: string };

/** Host wallet adapter the widget calls for signatures, chain switches and transactions. */
export type SKWallet = {
  /** Signs a message payload from an action step that is a message, not a transaction. */
  signMessage: (message: string) => Promise<SKSignMessageResult>;
  /**
   * Switches the host wallet to `chainId`. Resolve once the switch succeeded;
   * the widget then uses that chain. Keep `currentChain` in sync afterwards.
   */
  switchChain: (chainId: number) => Promise<void>;
  /**
   * Signs and broadcasts a staking transaction. Resolve once it is broadcast,
   * or, when `txMeta.externalRequest` is `true`, once the host accepted it
   * as an External Transaction Request (`pending`). Calls and retries for
   * the same `txMeta.txId` must resolve to the same request. Ask the user
   * again only if the host never accepted one: the user declined, or it
   * failed, before `pending` or a hash was returned. Once `pending` was
   * returned, never create another, whatever its outcome.
   */
  sendTransaction(tx: SKTx, txMeta: SKTxMeta): Promise<SKTransactionResult>;
  /**
   * Looks up an External Transaction Request by the `externalId` a
   * `pending` result returned, read-only, for any user the host lets see
   * it. Implementing it lets `sendTransaction` return `pending`. Reject, or
   * resolve to `not_found`, when the status is unavailable; neither ends the
   * request.
   */
  readonly getTransactionStatus?: (
    externalId: string
  ) => Promise<SKTransactionStatus>;
  /**
   * Signs the EIP-712 permit that reveals Zama confidential balances. Without
   * it, Zama deposits are blocked: balances could not be revealed to withdraw.
   */
  readonly signZamaPermit?: (
    typedData: SKEip712TypedData,
    meta: SKZamaPermitMeta
  ) => Promise<SKZamaPermitResult>;
};

export type SKBorrowTxMeta = {
  readonly actionId: string;
  readonly actionType:
    | "supply"
    | "borrow"
    | "repay"
    | "withdraw"
    | "enableCollateral"
    | "disableCollateral"
    | "supplyAndBorrow";
  readonly address: string;
  readonly integrationId: string;
  readonly rawArguments: {
    readonly amount?: string;
    readonly amountRaw?: string;
    readonly borrowAmount?: string;
    readonly collateralAmount?: string;
    readonly collateralAmountRaw?: string;
    readonly collateralTokenAddress?: string;
    readonly marketId: string;
    readonly repayAll?: boolean;
    readonly targetLtv?: string;
    readonly tokenAddress?: string;
  };
  readonly txId: string;
  readonly txType:
    | "APPROVAL"
    | "AUTHORIZE"
    | "DEAUTHORIZE"
    | "SUPPLY"
    | "BORROW"
    | "REPAY"
    | "WITHDRAW"
    | "ENABLE_COLLATERAL"
    | "DISABLE_COLLATERAL"
    | "BUNDLE"
    | "WRAP"
    | "UNWRAP"
    /** A type the Borrow API added after this widget version. */
    | "unknown";
};

/**
 * Outcome of `SKBorrowWallet.sendBorrowTransaction`.
 *
 * - `success`: the transaction was broadcast. Resolve as soon as it is
 *   broadcast; do not wait for confirmation.
 * - `cancelled`: the user declined in the wallet. Nothing was broadcast.
 * - `error`: the request failed. Include `txHash` whenever the transaction
 *   was broadcast before the failure (for example a receipt timeout): the
 *   Widget then tracks that transaction instead of asking to sign it again.
 *   Without `txHash`, the Widget treats the step as not broadcast and lets the
 *   user retry it.
 */
export type SKBorrowTxResult =
  | { readonly type: "success"; readonly txHash: string }
  | { readonly type: "cancelled" }
  | {
      readonly type: "error";
      readonly error: string;
      readonly txHash?: string;
    };

/** Outcome of `SKBorrowWallet.signTypedData`. */
export type SKBorrowSignatureResult =
  | { readonly type: "success"; readonly signature: string }
  | { readonly type: "cancelled" }
  | { readonly type: "error"; readonly error: string };

/**
 * External provider wallet for Borrow. Report outcomes through the returned
 * result; a rejected Promise is treated as an `error` without `txHash`.
 */
export type SKBorrowWallet = SKWallet & {
  /** Signs a Borrow EIP-712 payload. */
  readonly signTypedData: (
    typedData: SKEip712TypedData,
    txMeta: SKBorrowTxMeta
  ) => Promise<SKBorrowSignatureResult>;
  /** Broadcasts a Borrow transaction. */
  readonly sendBorrowTransaction: (
    tx: SKBorrowTx,
    txMeta: SKBorrowTxMeta
  ) => Promise<SKBorrowTxResult>;
};

/** What a Zama decryption permit reveals, for the host's signing prompt. */
export type SKZamaPermitMeta = {
  readonly address: string;
  readonly chainId: number;
  readonly contracts: ReadonlyArray<string>;
};

/** Outcome of `SKWallet.signZamaPermit`. */
export type SKZamaPermitResult =
  | { readonly type: "success"; readonly signature: string }
  | { readonly type: "cancelled" }
  | { readonly type: "error"; readonly error: string };

/** Connects the widget to a host-owned wallet instead of its own wallet list. */
export type SKExternalProviders = {
  /**
   * Chain ID the host wallet is on, whichever it is: on one the widget does
   * not support, it shows the account on an unsupported network and asks for
   * no signature. Defaults to the first supported chain.
   */
  currentChain?: number;
  /** Connected account address. Pass `""` while disconnected; do not remove the provider. */
  currentAddress: string;
  /**
   * Token to preselect when the page URL has no `token` parameter, as
   * `${network}-${address}` (`${network}-` for a native token). Read at mount.
   */
  initToken?: `${string}-${string}`;
  /**
   * Chain IDs the host wallet supports. Omit to allow every configured chain
   * an `SKTx` can be for: EVM, Solana, TON, Tron and Bittensor. Any other ID
   * is dropped with a `yield-config-warning`; a list that leaves none is a
   * `yield-config-error`.
   */
  supportedChainIds?: ReadonlyArray<number>;
  /**
   * Provider kind: the widget converts each transaction to an `SKTx`. For a
   * host that takes the API's own payload, see `SKRawExternalProviders`.
   */
  type: "generic";
  /** Wallet adapter the widget calls. Its presence is fixed at mount; its callbacks may change. */
  provider: SKWallet;
};

/** External provider for hosts that set `borrowEnabled`; the wallet must support Borrow. */
export type SKBorrowExternalProviders = Readonly<
  Omit<SKExternalProviders, "provider">
> & {
  /** Wallet adapter the widget calls, including the Borrow callbacks. */
  readonly provider: SKBorrowWallet;
};

/** A transaction exactly as the Yield API returned it for signing. */
export type SKRawTx = {
  readonly network: SKNetwork;
  /** The API's `unsignedTransaction`, byte for byte; never parsed, re-encoded or trimmed. */
  readonly unsignedTransaction: string;
};

/**
 * Outcome of `SKRawWallet.sendTransaction`. A rejected promise, or a result
 * of any other shape, counts as `unknown`.
 */
export type SKRawTransactionResult =
  /** The transaction was broadcast, with its hash. */
  | { readonly type: "success"; readonly txHash: string }
  /** The user declined; nothing was broadcast. Retry allowed. */
  | { readonly type: "cancelled" }
  /**
   * Known to have failed before broadcast (retry allowed), or after it when
   * `txHash` is given (tracked, never signed again). `error` is shown to the
   * user.
   */
  | {
      readonly type: "error";
      readonly error: string;
      readonly txHash?: string;
    }
  /** The host can never sign this payload. No retry is offered. `message` is shown to the user. */
  | { readonly type: "unsupported"; readonly message?: string }
  /** It may have been broadcast. No retry; the user is told to check their history. */
  | { readonly type: "unknown" };

/** Host wallet adapter that signs the Yield API's own payloads. */
export type SKRawWallet = {
  /**
   * Resolve after publishing the new network. The account MAY change with it,
   * also between EVM networks.
   */
  readonly switchNetwork: (network: SKNetwork) => Promise<void>;
  /**
   * Signs and broadcasts a transaction. Resolve once it is broadcast; reject,
   * or resolve to `unknown`, only when it may have been.
   */
  readonly sendTransaction: (
    tx: SKRawTx,
    txMeta: SKTxMeta
  ) => Promise<SKRawTransactionResult>;
  /**
   * Asks the host to let the user choose an account: the connect button while
   * disconnected, the header's wallet control while connected. Settle it once
   * the user chose or closed the choice; until then it is not called again.
   */
  readonly connect?: () => Promise<void>;
  /** Without it, an action step that is a message is `unsupported`. */
  readonly signMessage?: (message: string) => Promise<SKSignMessageResult>;
};

/**
 * Connects the widget to a host that owns its wallet integration completely:
 * networks are names and each transaction is the Yield API's own payload.
 * Borrow needs `SKBorrowExternalProviders` instead.
 */
export type SKRawExternalProviders = {
  readonly type: "raw";
  /** Wallet adapter the widget calls. Its presence is fixed at mount; its callbacks may change. */
  readonly provider: SKRawWallet;
  /** Connected account address. Pass `""` while disconnected; do not remove the provider. */
  readonly currentAddress: string;
  /**
   * Network the host wallet is on. On one the widget does not support, it
   * shows the account on an unsupported network and asks for no signature.
   */
  readonly currentNetwork?: SKNetwork;
  /**
   * Networks the host wallet supports. Omit to allow every network the widget
   * has a wallet network for. Any other name is dropped with a
   * `yield-config-warning`; a list that leaves none is a `yield-config-error`.
   */
  readonly supportedNetworks?: ReadonlyArray<SKNetwork>;
  /** Public keys of `currentAddress`, sent to the API as its additional addresses and action arguments. */
  readonly publicKeys?: {
    readonly cosmosPubKey?: string;
    readonly tezosPubKey?: string;
  };
  /**
   * Yields the user may enter. Omit for every yield the API opens. Never
   * limits viewing, exits or pending actions.
   */
  readonly enterableYieldIds?: ReadonlyArray<string>;
  /**
   * Token to preselect when the page URL has no `token` parameter, as
   * `${network}-${address}` (`${network}-` for a native token). Read at mount.
   */
  readonly initToken?: `${string}-${string}`;
};
