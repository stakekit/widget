import type BigNumber from "bignumber.js";
import { Option, Schema } from "effect";

import { getMinStakeAmount } from "../../../../domain/earn/stake.ts";
import {
  getRankedDefaultYield,
  type YieldProviderOrder,
} from "../../../../domain/earn/yield-provider-order.ts";
import type { EarnYieldWithProvider } from "../../../../domain/earn/yield-schema.ts";
import {
  isNonZeroRewardRateYield,
  isYieldVisible,
} from "../../../../domain/earn/yield.ts";
import { YieldId } from "../../../../domain/identity/identifiers.ts";
import { hasActivePositionForYield } from "../../../../domain/portfolio/positions.ts";
import { hostTokenKey } from "../../../../domain/token/token.ts";
import { isWalletNetwork } from "../../../../domain/wallet/network.ts";
import { identityMemo } from "../../../../shared/identity-memo.ts";
import type { EarnEntry, EarnTokenOption, WalletHoldings } from "./types.ts";

export const resolveYieldOptions = ({
  selectedToken,
  yieldsById,
}: {
  selectedToken: EarnTokenOption | null;
  yieldsById: ReadonlyArray<EarnYieldWithProvider>;
}): ReadonlyArray<EarnYieldWithProvider> =>
  selectedToken ? tokenYieldOptions(yieldsById, selectedToken) : [];

/** The token's yields Earn can show; the same for the same yields and token. */
const tokenYieldOptions = identityMemo(
  (
    yieldsById: ReadonlyArray<EarnYieldWithProvider>,
    selectedToken: EarnTokenOption
  ) => {
    const availableYields = new Set(selectedToken.availableYields);
    return yieldsById.filter(
      (yieldOption) =>
        availableYields.has(yieldOption.id) && canShowYieldOption(yieldOption)
    );
  }
);

const canShowYieldOption = (yieldOption: EarnYieldWithProvider) =>
  isYieldVisible(yieldOption) && isWalletNetwork(yieldOption.token.network);

/**
 * Whether the user could deposit into a yield picked for them: it is open to
 * deposits, needs no identity verification, and its minimum (the subsequent
 * one for a wallet that holds it, or may) fits the balance. An unknown balance
 * (no wallet) does not rule a minimum out.
 */
export const isReachableDefaultYield = ({
  availableAmount,
  holdings,
  yieldOption,
}: {
  readonly availableAmount: BigNumber | null;
  readonly holdings: WalletHoldings;
  readonly yieldOption: EarnYieldWithProvider;
}) =>
  yieldOption.status.enter &&
  yieldOption.mechanics.requirements?.kycRequired !== true &&
  (availableAmount === null ||
    !getMinStakeAmount(
      yieldOption,
      hasActivePositionForYield(holdings.positions, yieldOption.id) ||
        holdings.unseenYieldIds.includes(yieldOption.id)
    ).isGreaterThan(availableAmount));

export const resolveYield = ({
  chosenYieldId,
  entry,
  holdings,
  selectedToken,
  yieldOptions,
}: {
  chosenYieldId: YieldId | null;
  entry: EarnEntry;
  holdings: WalletHoldings;
  selectedToken: EarnTokenOption;
  yieldOptions: ReadonlyArray<EarnYieldWithProvider>;
}) => {
  if (chosenYieldId) {
    const chosen = findYieldById(yieldOptions, chosenYieldId);
    if (chosen) return chosen;
  }

  const initYieldId = entry.initParams?.yieldId;
  if (initYieldId) {
    const decodedInitYieldId = Schema.decodeOption(YieldId)(initYieldId).pipe(
      Option.getOrNull
    );
    const selected = decodedInitYieldId
      ? findYieldById(yieldOptions, decodedInitYieldId)
      : null;
    if (selected) {
      return selected;
    }
  }

  const defaultYield = () =>
    getDefaultYield({
      availableAmount: selectedToken.amount,
      holdings,
      providerOrder: entry.yieldProviderOrder ?? {},
      yieldOptions,
    });
  const preferredYieldId = getPreferredYieldId({
    preferredTokenYieldsPerNetwork:
      entry.preferredTokenYieldsPerNetwork ?? null,
    selectedToken,
  });
  if (preferredYieldId) {
    if (preferredYieldId === "*") {
      return defaultYield();
    }

    const decodedPreferredYieldId = Schema.decodeOption(YieldId)(
      preferredYieldId
    ).pipe(Option.getOrNull);
    const selected = decodedPreferredYieldId
      ? findYieldById(yieldOptions, decodedPreferredYieldId)
      : null;
    if (selected) {
      return selected;
    }
  }

  return defaultYield();
};

const findYieldById = (
  yieldOptions: ReadonlyArray<EarnYieldWithProvider>,
  yieldId: YieldId
) =>
  yieldOptions.find(
    (yieldOption) => yieldOption.id.toLowerCase() === yieldId.toLowerCase()
  ) ?? null;

const pickDefaultYield = (
  yieldOptions: ReadonlyArray<EarnYieldWithProvider>,
  providerOrder: YieldProviderOrder
) =>
  getRankedDefaultYield(yieldOptions, providerOrder) ??
  yieldOptions.find(
    (yieldOption) =>
      yieldOption.status.enter && isNonZeroRewardRateYield(yieldOption)
  ) ??
  yieldOptions.find((yieldOption) => yieldOption.status.enter) ??
  yieldOptions[0] ??
  null;

/**
 * The yield a user lands on: one they can reach first, then the usual order
 * (ranked provider, a reward rate, open to deposits).
 */
const getDefaultYield = ({
  availableAmount,
  holdings,
  providerOrder,
  yieldOptions,
}: {
  readonly availableAmount: BigNumber | null;
  readonly holdings: WalletHoldings;
  readonly providerOrder: YieldProviderOrder;
  readonly yieldOptions: ReadonlyArray<EarnYieldWithProvider>;
}) =>
  pickDefaultYield(
    yieldOptions.filter((yieldOption) =>
      isReachableDefaultYield({ availableAmount, holdings, yieldOption })
    ),
    providerOrder
  ) ?? pickDefaultYield(yieldOptions, providerOrder);

/**
 * Whether a token's entry satisfies the host's preference: it lists the yield
 * the host prefers for the token, or any will do. A category lists only its
 * own yields, so an entry may lack the preferred one.
 */
export const listsPreferredYield = (
  entry: EarnEntry,
  option: EarnTokenOption
) => {
  const yieldId = getPreferredYieldId({
    preferredTokenYieldsPerNetwork:
      entry.preferredTokenYieldsPerNetwork ?? null,
    selectedToken: option,
  })?.toLowerCase();
  return (
    yieldId === "*" ||
    option.availableYields.some((id) => id.toLowerCase() === yieldId)
  );
};

const getPreferredYieldId = ({
  preferredTokenYieldsPerNetwork,
  selectedToken,
}: {
  preferredTokenYieldsPerNetwork: EarnEntry["preferredTokenYieldsPerNetwork"];
  selectedToken: EarnTokenOption;
}) => {
  const tokenKey = hostTokenKey(selectedToken.token);
  const network = selectedToken.token.network;

  if (!isWalletNetwork(network)) return null;

  const networkPreferred = preferredTokenYieldsPerNetwork?.[network];

  return networkPreferred?.[tokenKey] ?? null;
};
