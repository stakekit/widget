import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import { EarnBalance } from "../../../../src/domain/earn/balance.ts";
import {
  WalletAddress,
  YieldId,
} from "../../../../src/domain/identity/identifiers.ts";
import { BalanceDataKey } from "../../../../src/domain/portfolio/positions.ts";
import { WalletScopeKey } from "../../../../src/domain/wallet/wallet-scope.ts";
import {
  deepLinkObservation,
  pendingActionTarget,
} from "../../../../src/features/deep-links/model/deep-link-observation.ts";
import {
  confidentialFixture,
  confidentialYieldFixture,
  yieldApiValidatorFixture,
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../../fixtures/index.ts";

const address = Schema.decodeSync(WalletAddress)(
  "0x0000000000000000000000000000000000000001"
);
const walletScope = new WalletScopeKey({
  address,
  network: "ethereum-sepolia",
});
const ethereumScope = new WalletScopeKey({ address, network: "ethereum" });
const link = {
  balanceId: null,
  pendingaction: null,
  validator: null,
  yieldId: null,
} as const;

describe("pendingActionTarget", () => {
  it("starts Manage on an encrypted balance hidden, with the handle to decrypt", () => {
    const handle = `0x${"cd".repeat(32)}`;
    const integration = confidentialYieldFixture();
    const balance = Schema.decodeSync(EarnBalance)(
      yieldBalanceFixture({
        address,
        amount: "0",
        amountRaw: "0",
        isEncrypted: true,
        pendingActions: [
          { intent: "manage", passthrough: "withdraw", type: "WITHDRAW" },
        ],
        shareAmount: "0",
        shareAmountRaw: handle,
        shareToken: confidentialFixture.cShare,
        token: confidentialFixture.cUsdc,
        type: "withdrawable",
      })
    );

    const target = pendingActionTarget({
      balances: [balance],
      initParams: {
        ...link,
        pendingaction: "WITHDRAW",
        yieldId: integration.id,
      },
      integration,
      walletScope,
    });

    expect(target?._tag).toBe("ManageReview");
    expect(
      target?._tag === "ManageReview" ? target.intake : null
    ).toMatchObject({
      balanceHidden: true,
      confidentialHandle: handle,
      network: "ethereum-sepolia",
    });
  });

  it("opens the position's validator selection for an action that needs validators", () => {
    const integration = yieldApiYieldFixture();
    const validator = yieldApiValidatorFixture({ address: "validator-a" });
    const balance = Schema.decodeSync(EarnBalance)(
      yieldBalanceFixture({
        address,
        type: "claimable",
        validator,
        pendingActions: [
          {
            intent: "manage",
            passthrough: "claim",
            type: "CLAIM_REWARDS",
            arguments: {
              fields: [
                {
                  name: "validatorAddresses",
                  label: "Validators",
                  type: "address",
                  required: true,
                  isArray: true,
                },
              ],
            },
          },
        ],
      })
    );

    expect(
      pendingActionTarget({
        balances: [balance],
        initParams: {
          ...link,
          pendingaction: "CLAIM_REWARDS",
          yieldId: integration.id,
        },
        integration,
        walletScope: ethereumScope,
      })
    ).toEqual({
      _tag: "ValidatorSelection",
      position: {
        integrationId: integration.id,
        balanceId: "validator::validator-a",
      },
      pendingActionType: "CLAIM_REWARDS",
    });
  });

  it("leads nowhere when no balance offers the action", () => {
    const integration = yieldApiYieldFixture();
    expect(
      pendingActionTarget({
        balances: [],
        initParams: {
          ...link,
          pendingaction: "CLAIM_REWARDS",
          yieldId: integration.id,
        },
        integration,
        walletScope: ethereumScope,
      })
    ).toBeNull();
  });

  it("leads nowhere while the wallet is on another network than the yield", () => {
    const integration = yieldApiYieldFixture();
    const balance = Schema.decodeSync(EarnBalance)(
      yieldBalanceFixture({
        address,
        type: "claimable",
        pendingActions: [
          { intent: "manage", passthrough: "claim", type: "CLAIM_REWARDS" },
        ],
      })
    );
    const targetOn = (network: "ethereum" | "polygon") =>
      pendingActionTarget({
        balances: [balance],
        initParams: {
          ...link,
          pendingaction: "CLAIM_REWARDS",
          yieldId: integration.id,
        },
        integration,
        walletScope: new WalletScopeKey({ address, network }),
      });

    expect(targetOn("polygon")).toBeNull();
    expect(targetOn("ethereum")?._tag).toBe("ManageReview");
  });
});

describe("deepLinkObservation", () => {
  const yieldId = Schema.decodeSync(YieldId)("yield-1");
  const balanceId = Schema.decodeSync(BalanceDataKey)("default");
  const opportunity = AsyncResult.success({ network: walletScope.network });

  it("names a position-only link's position", () => {
    expect(
      deepLinkObservation({
        heldBalanceId: null,
        initParams: { ...link, yieldId, balanceId },
        maintenance: false,
        opportunity,
        pendingAction: null,
        ready: true,
        wallet: walletScope,
      }).position
    ).toEqual({
      balanceId,
      yieldId,
      target: {
        _tag: "Position",
        position: { integrationId: yieldId, balanceId },
      },
    });
  });

  it("names the held position of a link to a yield the host closes", () => {
    const observed = (heldBalanceId: BalanceDataKey | null) =>
      deepLinkObservation({
        heldBalanceId,
        initParams: { ...link, yieldId },
        maintenance: false,
        // This link reads the position, not the yield.
        opportunity: AsyncResult.initial(),
        pendingAction: null,
        ready: true,
        wallet: walletScope,
      }).position;

    expect(observed(balanceId)?.target).toEqual({
      _tag: "Position",
      position: { integrationId: yieldId, balanceId },
    });
    expect(observed(null)).toBeNull();
  });

  it("names no position for a pending-action link", () => {
    expect(
      deepLinkObservation({
        heldBalanceId: null,
        initParams: {
          ...link,
          yieldId,
          balanceId,
          pendingaction: "CLAIM_REWARDS",
        },
        maintenance: false,
        opportunity,
        pendingAction: null,
        ready: true,
        wallet: walletScope,
      }).position
    ).toBeNull();
  });
});
