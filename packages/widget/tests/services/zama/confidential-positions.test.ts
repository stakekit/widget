import { expect, it } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { Reactivity } from "effect/reactivity";

import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import { revealConfidentialPositions } from "../../../src/services/zama/confidential-positions.ts";
import { accountChanged } from "../../../src/services/zama/internal/zama-error.ts";
import { earnPosition } from "../../features/portfolio/components/positions-fixtures.ts";
import { confidentialYieldFixture } from "../../fixtures/index.ts";
import { makeTestZamaLayer } from "../../support/services/zama-service.ts";

it.effect(
  "stops without a failure when the wallet changes account during a reveal",
  () =>
    Effect.gen(function* () {
      let asked = 0;
      const yieldDto = confidentialYieldFixture();
      const position = earnPosition({ handle: `0x${"ab".repeat(32)}` });
      yield* revealConfidentialPositions(
        new WalletScopeKey({
          address: Schema.decodeSync(WalletAddress)(
            "0x1234567890123456789012345678901234567890"
          ),
          network: "ethereum-sepolia",
        }),
        [
          {
            balances: position.balances.map((balance) => ({
              ...balance,
              shareToken: yieldDto.outputToken!,
            })),
            yieldDto,
          },
        ]
      ).pipe(
        Effect.provide(
          Layer.mergeAll(
            Reactivity.layer,
            makeTestZamaLayer({
              revealHandles: () => {
                asked += 1;
                return Effect.fail(accountChanged());
              },
            })
          )
        )
      );
      expect(asked).toBe(1);
    })
);
