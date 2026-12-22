import { Effect, Schema } from "effect";
import { Command, Component, type Query, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import {
  WalletAddress,
  YieldId,
} from "../../../domain/identity/identifiers.ts";
import { YieldKycStatus } from "../../../queries/yield-insights/yield-insights.ts";
import { ExternalNavigation } from "../../../services/navigation/external-navigation.ts";
import {
  Button,
  EmbeddedPage,
  Modal,
  Notice,
  type Tone,
} from "../../../ui/index.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import {
  KycNoticeProps,
  kycStatusArgs,
  type KycStatusResult,
  type KycSubject,
  type YieldKycGate,
  yieldKycGate,
} from "../model/kyc-gate.ts";

/** Reads the wallet's KYC status for a yield again. */
class CheckKycStatus extends Command.Service<CheckKycStatus>()(
  "@stakekit/widget/features/kyc/CheckKycStatus",
  { args: { address: WalletAddress, yieldId: YieldId } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      // The Widget Instance's query cache, where the entry refreshes.
      const cache = yield* Effect.context<Query.Cache>();
      return (args) =>
        YieldKycStatus.invalidate(args).pipe(Effect.provide(cache));
    })
  );
}

/** Opens a KYC provider's verification in a new tab. */
class OpenKycVerification extends Command.Service<OpenKycVerification>()(
  "@stakekit/widget/features/kyc/OpenKycVerification",
  { args: { url: Schema.String } }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      ExternalNavigation,
      (navigation) =>
        ({ url }: { readonly url: string }) =>
          navigation.openTab(url)
    )
  );
}

type CardState = typeof KycNoticeProps.Type.state;

const cardTones = {
  checking: "neutral",
  start_kyc: "warning",
  pending: "warning",
  rejected: "danger",
  unknown: "neutral",
} as const satisfies Record<CardState, Tone>;

const copyKeys = {
  checking: {
    title: "details.kyc_gate.checking.title",
    body: "details.kyc_gate.checking.body",
    bodyFallback: "details.kyc_gate.checking.body_fallback",
    cta: null,
  },
  pending: {
    title: "details.kyc_gate.pending.title",
    body: "details.kyc_gate.pending.body",
    bodyFallback: "details.kyc_gate.pending.body_fallback",
    cta: null,
  },
  rejected: {
    title: "details.kyc_gate.rejected.title",
    body: "details.kyc_gate.rejected.body",
    bodyFallback: "details.kyc_gate.rejected.body_fallback",
    cta: "details.kyc_gate.rejected.cta",
  },
  start_kyc: {
    title: "details.kyc_gate.start_kyc.title",
    body: "details.kyc_gate.start_kyc.body",
    bodyFallback: "details.kyc_gate.start_kyc.body_fallback",
    cta: "details.kyc_gate.start_kyc.cta",
  },
  unknown: {
    title: "details.kyc_gate.unknown.title",
    body: "details.kyc_gate.unknown.body",
    bodyFallback: "details.kyc_gate.unknown.body_fallback",
    cta: null,
  },
} as const satisfies Record<
  CardState,
  Readonly<{
    title: string;
    body: string;
    bodyFallback: string;
    cta: string | null;
  }>
>;

const Msg = UiSchema.TaggedEnum({
  PressedVerify: {},
  PressedCheckStatus: {},
  ClosedVerification: {},
  ChangedVisibility: { visible: Schema.Boolean },
});

const GateCard = Html.component({
  name: "KycGateCard",
  props: KycNoticeProps,
  model: Schema.Struct({
    /** The embedded verification shows. */
    open: Schema.Boolean,
    /** Verification was opened, so the status may have changed since. */
    opened: Schema.Boolean,
    /** The user left the tab after opening verification. */
    away: Schema.Boolean,
  }),
  message: Msg,
  reads: { instance: WidgetInstanceKey },
}).make({
  init: () => ({ open: false, opened: false, away: false }),
  update: ($, message) => {
    const { address, yieldId, url, embedded } = $.props;
    switch (message._tag) {
      case "PressedVerify":
        if (!url) return $.model;
        return embedded
          ? $.evolve({ open: true, opened: true })
          : $.evolve({ opened: true }).run(
              OpenKycVerification.make({ url }).pipe(Command.asNoop)
            );
      case "ChangedVisibility": {
        const changed = $.evolve({ away: !message.visible });
        // However fresh the last status, verification may have ended since.
        return message.visible && $.model.away
          ? changed.run(
              CheckKycStatus.make({ address, yieldId }).pipe(Command.asNoop)
            )
          : changed;
      }
      case "PressedCheckStatus":
      case "ClosedVerification":
        return $.evolve({ open: false }).run(
          CheckKycStatus.make({ address, yieldId }).pipe(Command.asNoop)
        );
    }
  },
  subscriptions: ({ model }) => [
    // Verification that ends elsewhere, in another tab or from an email,
    // reports nothing back. The dialog's own is read as it closes.
    model.opened &&
      !model.open &&
      HtmlSubscription.onVisibility((visible) =>
        Msg.ChangedVisibility({ visible })
      ),
  ],
  view: (h, model) => {
    const { state, url, embedded, providerName } = h.props;
    const { t } = h.reads.instance.translator;
    const copy = copyKeys[state];
    return Notice(h, {
      tone: cardTones[state],
      title: t(copy.title),
      busy: state === "checking",
      testId: `kyc-gate-card-${state}`,
      body: providerName
        ? t(copy.body, { providerName })
        : t(copy.bodyFallback, { providerName: "" }),
      actions: [
        copy.cta !== null &&
          url !== null &&
          Button(h, {
            label: t(copy.cta),
            variant: "primary",
            size: "sm",
            testId: "kyc-gate-verify",
            onPress: Msg.PressedVerify(),
          }),
        (state === "pending" ||
          state === "unknown" ||
          (model.opened && state !== "checking")) &&
          Button(h, {
            label: t("details.kyc_gate.check_status"),
            variant:
              copy.cta !== null && url !== null ? "secondary" : "primary",
            size: "sm",
            testId: "kyc-gate-check-status",
            onPress: Msg.PressedCheckStatus(),
          }),
        embedded &&
          url !== null &&
          Modal(h, {
            key: "kyc-verification",
            props: {
              open: model.open,
              size: "page",
              title: t("details.kyc_gate.modal.title"),
              closeLabel: t("details.kyc_gate.modal.close"),
              testId: "kyc-verification-modal",
              closeTestId: "kyc-verification-close",
            },
            onEmit: {
              RequestedClose: () => Msg.ClosedVerification(),
              PressedBack: () => undefined,
            },
            slots: {
              body: EmbeddedPage(h, {
                src: url,
                title: t("details.kyc_gate.modal.iframe_title"),
                testId: "kyc-verification-iframe",
              }),
            },
          }),
      ],
    });
  },
});

const Verification = Component.provide(GateCard, [
  CheckKycStatus.layer,
  OpenKycVerification.layer,
] as const);

/** A verification belongs to exactly one wallet and yield. */
const KycNotice = <M>(h: Html.H<M>, notice: YieldKycGate["notice"]) =>
  notice &&
  Verification(h, {
    key: `kyc:${notice.address}:${notice.yieldId}`,
    props: notice,
  });

/** The page chooses the eligible wallet and can supply its already resolved
 * yield. Its action and the notice read the same wallet-and-yield query. */
export const KycGate = <Current>(
  subject: (current: Current, yieldDto?: KycSubject["yieldDto"]) => KycSubject
) => ({
  queries: {
    kycStatus: {
      query: YieldKycStatus,
      dropPrevious: true,
      args: (current: Current) => kycStatusArgs(subject(current)),
    },
  },
  resolve: (
    current: Current & {
      readonly queries: { readonly kycStatus?: KycStatusResult };
    },
    yieldDto?: KycSubject["yieldDto"]
  ) => yieldKycGate(subject(current, yieldDto), current.queries.kycStatus),
  Notice: KycNotice,
});
