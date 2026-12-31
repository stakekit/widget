import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { sameWalletScopeOwner } from "../../../domain/wallet/wallet-scope.ts";
import { walletScopeFromState } from "../../../services/wallet/wallet-scope-adapter.ts";
import { StartedWorkflow, workflowStarts } from "../../entry-intent/views.ts";
import { WalletKey } from "../../wallet/views.ts";
import {
  ChangedPositionDraft,
  PositionDraftKey,
  PositionDraftShare,
} from "./position-draft-key.ts";

const ChangedWallet = Schema.TaggedStruct("ChangedWallet", {});

/** Keep one position's unfinished forms through Review, scoped to the wallet. */
export const PositionDraftOwner = Html.component({
  name: "PositionDraft",
  model: PositionDraftShare,
  message: Schema.Union([ChangedPositionDraft, ChangedWallet, StartedWorkflow]),
  reads: {
    wallet: { provider: WalletKey, onChange: () => ChangedWallet.make({}) },
  },
  shares: {
    key: PositionDraftKey,
    schema: PositionDraftShare,
    value: ({ model }) => model,
    receives: ["ChangedPositionDraft"],
  },
}).make({
  init: () => null,
  update: ($, message) => {
    const draft =
      message._tag === "ChangedPositionDraft" ? message.draft : $.model;
    if (draft === null) return null;
    if (message._tag === "StartedWorkflow") {
      return sameWalletScopeOwner(draft.owner, message.owner) ? null : draft;
    }
    const owner = walletScopeFromState($.reads.wallet.connection);
    return owner && sameWalletScopeOwner(draft.owner, owner) ? draft : null;
  },
  subscriptions: () => [workflowStarts],
});
