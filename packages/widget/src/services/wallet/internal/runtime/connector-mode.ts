import { Match } from "effect";

type ConnectorMode =
  | "institutional"
  | "external-provider"
  | "custom-wallet-list"
  | "ecosystem";

type ConnectorModeInput = {
  readonly hasCustomWalletList: boolean;
  readonly hasExternalProviders: boolean;
  readonly institutionalWallets: boolean;
};

const resolveConnectorMode = (input: ConnectorModeInput): ConnectorMode =>
  Match.value(input).pipe(
    Match.when({ institutionalWallets: true }, () => "institutional" as const),
    Match.when(
      { hasExternalProviders: true },
      () => "external-provider" as const
    ),
    Match.when(
      { hasCustomWalletList: true },
      () => "custom-wallet-list" as const
    ),
    Match.orElse(() => "ecosystem" as const)
  );

export const buildsEcosystemConnectors = (input: ConnectorModeInput): boolean =>
  Match.value(resolveConnectorMode(input)).pipe(
    Match.whenOr("institutional", "ecosystem", () => true),
    Match.orElse(() => false)
  );
