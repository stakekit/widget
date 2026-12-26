import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Story } from "effect/ui/testing";

import {
  WalletAddress,
  YieldId,
} from "../../../../src/domain/identity/identifiers.ts";
import { StartedWorkflow } from "../../../../src/features/entry-intent/views.ts";
import { ChangedPositionDraft } from "../../../../src/features/position-details/components/position-draft-key.ts";
import { emptyPositionEnterForm } from "../../../../src/features/position-details/model/position-enter.ts";
import { emptyPositionExitForm } from "../../../../src/features/position-details/model/position-exit.ts";
import { PositionDraftOwner } from "../../../../src/features/position-details/pages.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";

const wallet = connectedWallet();
const owner = { address: wallet.address, network: wallet.network };

describe("Position drafts", () => {
  it.effect(
    "retains edits on wallet refresh, drops them on disconnect or submission",
    () =>
      Effect.gen(function* () {
        const s = yield* Story.make(PositionDraftOwner, {});
        const edit = ChangedPositionDraft.make({
          draft: {
            owner,
            integrationId: YieldId.make("ethereum-eth-lido-staking"),
            balanceId: "default",
            forms: {
              chosen: "enter",
              enter: { ...emptyPositionEnterForm, amount: "1.5" },
              exit: emptyPositionExitForm,
              pendingAmounts: [],
              validators: [],
              openedOffer: null,
            },
          },
        });
        s.shared(WalletKey, walletShare(wallet))
          .send(edit)
          .shared(
            WalletKey,
            walletShare({
              ...wallet,
              address: WalletAddress.make(wallet.address.toUpperCase()),
            })
          );
        assert.strictEqual(s.model?.forms.enter.amount, "1.5");
        s.shared(WalletKey, walletShare());
        assert.isNull(s.model);
        s.shared(WalletKey, walletShare(wallet))
          .send(edit)
          .send(StartedWorkflow.make({ owner }));
        assert.isNull(s.model);
      })
  );
});
