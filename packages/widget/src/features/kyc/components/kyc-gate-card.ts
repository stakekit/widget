import { Effect, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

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
import {
  CheckKycStatus,
  isSameVerification,
  KycVerificationsMessage,
  KycVerifications,
} from "./kyc-verifications.ts";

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

type CardState = "checking" | NonNullable<typeof KycNoticeProps.Type.state>;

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
});

const GateCard = Html.component({
  name: "KycGateCard",
  props: KycNoticeProps,
  model: Schema.Struct({
    /** The embedded verification shows. */
    open: Schema.Boolean,
    /** The user asked for the status: the notice answers. */
    checked: Schema.Boolean,
  }),
  message: Msg,
  reads: {
    instance: WidgetInstanceKey,
    verifications: {
      provider: KycVerifications,
      // The dialog that shows reads the status itself, as it closes.
      report: ({ open }, { address, yieldId }) =>
        open ? { address, yieldId } : null,
    },
  },
}).make({
  init: () => ({ open: false, checked: false }),
  update: ($, message) => {
    const { address, yieldId, url, embedded } = $.props;
    switch (message._tag) {
      case "PressedVerify":
        if (!url) return $.model;
        return (
          embedded
            ? $.evolve({ open: true })
            : $.run(OpenKycVerification.make({ url }).pipe(Command.asNoop))
        ).send(
          KycVerifications,
          KycVerificationsMessage.OpenedVerification({
            verification: { address, yieldId },
          })
        );
      case "PressedCheckStatus":
      case "ClosedVerification":
        return $.evolve({ open: false, checked: true }).run(
          CheckKycStatus.make({ verifications: [{ address, yieldId }] }).pipe(
            Command.asNoop
          )
        );
    }
  },
  view: (h, model) => {
    const { state, checking, url, embedded, providerName } = h.props;
    // The status may have changed since the user opened the verification or
    // asked for it, and the notice tells them.
    const asked =
      model.checked || h.reads.verifications.some(isSameVerification(h.props));
    const { t } = h.reads.instance.translator;
    const shown = checking || state === null ? "checking" : state;
    const copy = copyKeys[shown];
    // The last state's actions stay while it is read again, with their focus.
    const verifyLabel =
      state !== null && url !== null ? copyKeys[state].cta : null;
    return Notice(h, {
      tone: cardTones[shown],
      role: asked ? "status" : undefined,
      title: t(copy.title),
      busy: checking,
      testId: `kyc-gate-card-${shown}`,
      body: providerName
        ? t(copy.body, { providerName })
        : t(copy.bodyFallback, { providerName: "" }),
      actions: [
        verifyLabel !== null &&
          Button(h, {
            label: t(verifyLabel),
            variant: "primary",
            size: "sm",
            loading: checking,
            testId: "kyc-gate-verify",
            onPress: Msg.PressedVerify(),
          }).key("verify"),
        state !== null &&
          (state === "pending" || state === "unknown" || asked) &&
          Button(h, {
            label: t("details.kyc_gate.check_status"),
            variant: verifyLabel === null ? "primary" : "secondary",
            size: "sm",
            loading: checking,
            testId: "kyc-gate-check-status",
            onPress: Msg.PressedCheckStatus(),
          }).key("check-status"),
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
