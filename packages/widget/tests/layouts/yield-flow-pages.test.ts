/**
 * The Compact Layout's Yield flow pages (spec §5): a flow stays one
 * instance across its Review, Steps and Complete, and a position's flow is
 * its own per position: the key a route draws its flow at says which.
 */
import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlScene } from "effect/ui/html/testing";

import { MountAnimationKey } from "../../src/features/mount-animation/index.ts";
import { WalletKey } from "../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../src/features/widget-instance/index.ts";
import { CompactLayoutNoDeps } from "../../src/layouts/compact/layout.ts";
import { YieldFlow } from "../../src/layouts/lazy-pages.ts";
import { standaloneTranslator } from "../../src/services/translation/widget-translation.ts";
import { walletScopeFromState } from "../../src/services/wallet/wallet-scope-adapter.ts";
import { childOf } from "../support/child-locator.ts";
import { instanceSeed } from "../support/instance-seed.ts";
import { connectedWallet, walletShare } from "../support/wallet.ts";

/** The Compact Layout at `path` with a connected wallet, mounted. */
const compactAt = (path: string) =>
  Effect.gen(function* () {
    const seed = yield* instanceSeed({ apiKey: "key" });
    const s = yield* HtmlScene.make(CompactLayoutNoDeps, {
      initialPath: path,
      revealOnMount: true,
      poweredByLabel: "Powered by",
      brandName: "StakeKit",
      walletScope: walletScopeFromState(connectedWallet()),
      borrowEnabled: false,
      tracksExternalRequests: false,
    });
    return s
      .shared(WidgetInstanceKey, {
        configuration: seed.configuration,
        initParams: seed.initParams,
        translator: standaloneTranslator(),
        geoBlock: false,
      })
      .shared(MountAnimationKey, { finished: true, revealReady: true })
      .shared(WalletKey, walletShare(connectedWallet()));
  });

describe("Compact Layout Yield flow pages", () => {
  it.effect.each([
    ["/review", "flow:Earn"],
    ["/steps", "flow:Earn"],
    ["/complete", "flow:Earn"],
    [
      "/positions/yield-1/default/stake/review",
      "flow:PositionStake:yield-1/default",
    ],
    [
      "/positions/yield-1/default/stake/complete",
      "flow:PositionStake:yield-1/default",
    ],
    [
      "/positions/yield-1/default/unstake/review",
      "flow:PositionExit:yield-1/default",
    ],
    [
      "/positions/yield-1/default/unstake/steps",
      "flow:PositionExit:yield-1/default",
    ],
    [
      "/positions/yield-1/default/pending-action/steps",
      "flow:PositionManage:yield-1/default",
    ],
    [
      "/positions/yield-1/validators/pending-action/steps",
      "flow:PositionManage:yield-1/validators",
    ],
  ] as const)("draws %s as the flow at %s", ([path, key]) =>
    Effect.gen(function* () {
      const s = yield* compactAt(path);
      s.expect(childOf(YieldFlow)).toHaveCount(1);
      s.expect(childOf(YieldFlow, key)).toHaveCount(1);
    })
  );
});
