import { Effect, Stream } from "effect";

import { WalletModal } from "../../src/services/wallet/wallet-modal.ts";

const unexpectedModalOperation = (operation: string) =>
  Effect.die(`stubWalletModal: unexpected call to ${operation}`);

const unexpectedState = (name: string) => ({
  changes: Stream.fromEffect(unexpectedModalOperation(`${name}.changes`)),
  current: unexpectedModalOperation(`${name}.current`),
});

const unexpectedOpenState = (modal: string) => ({
  ...unexpectedState(modal),
  opening: unexpectedModalOperation(`${modal}.opening`),
  set: (_open: boolean) => unexpectedModalOperation(`${modal}.set`),
});

type WalletModalStub = Parameters<typeof WalletModal.of>[0];

export const stubWalletModal = (
  overrides: Partial<Pick<WalletModalStub, "closeChain" | "openConnect">> = {}
) =>
  WalletModal.of({
    chainOpen: unexpectedOpenState("chainOpen"),
    closeChain: unexpectedModalOperation("closeChain"),
    connectOpen: unexpectedOpenState("connectOpen"),
    openConnect: unexpectedModalOperation("openConnect"),
    pairingLink: {
      ...unexpectedState("pairingLink"),
      show: () => unexpectedModalOperation("pairingLink.show"),
    },
    presentationOpen: {
      ...unexpectedState("presentationOpen"),
      hold: unexpectedModalOperation("presentationOpen.hold"),
    },
    ...overrides,
  });
