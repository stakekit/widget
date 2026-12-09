import type { Html } from "effect/ui/html";

import type { KycGate } from "#legacy/domain/earn/kyc.ts";

import type { Translator } from "../../../services/translation/widget-translation.ts";
import {
  Button,
  EmbeddedPage,
  Modal,
  Notice,
  type Tone,
} from "../../../ui/index.ts";

type CardState = Exclude<KycGate["state"], "pass"> | "checking";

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

/** Where the verification opens: in a dialog when the provider allows it. */
export const kycVerification = (gate: KycGate) =>
  gate.state === "pass" || !gate.kycUrl
    ? null
    : {
        url: gate.kycUrl,
        embedded: gate.iframeAllowed === true,
      };

/**
 * Why a yield that requires KYC waits on the wallet's identity check: the
 * status being checked, verification to start or pending, rejected, or
 * unknown, with Verify (to start or retry) and Check status where they
 * help. Nothing once the gate passes.
 */
export const KycGateCard = <M>(
  h: Html.H<M>,
  {
    gate,
    checking,
    providerName,
    onVerify,
    onCheckStatus,
    translator: { t },
  }: Readonly<{
    gate: KycGate;
    checking: boolean;
    providerName: string | null;
    onVerify: M;
    onCheckStatus: M;
    translator: Translator;
  }>
) => {
  const state = checking ? "checking" : gate.state;
  if (state === "pass") return null;
  const copy = copyKeys[state];
  const showVerify = copy.cta !== null && kycVerification(gate) !== null;
  const showCheckStatus = state === "pending" || state === "unknown";
  return Notice(h, {
    tone: cardTones[state],
    title: t(copy.title),
    busy: state === "checking",
    testId: `kyc-gate-card-${state}`,
    body: providerName
      ? t(copy.body, { providerName })
      : t(copy.bodyFallback, { providerName: "" }),
    actions: [
      showVerify &&
        copy.cta !== null &&
        Button(h, {
          label: t(copy.cta),
          variant: "primary",
          size: "sm",
          testId: "kyc-gate-verify",
          onPress: onVerify,
        }),
      showCheckStatus &&
        Button(h, {
          label: t("details.kyc_gate.check_status"),
          variant: "primary",
          size: "sm",
          testId: "kyc-gate-check-status",
          onPress: onCheckStatus,
        }),
    ],
  });
};

/** The provider's verification page in a dialog, for a provider allowing it. */
export const KycVerificationModal = <M>(
  h: Html.H<M>,
  {
    open,
    url,
    onClose,
    translator: { t },
  }: Readonly<{
    open: boolean;
    url: string;
    onClose: M;
    translator: Translator;
  }>
) =>
  Modal(h, {
    key: "kyc-verification",
    props: {
      open,
      size: "page",
      title: t("details.kyc_gate.modal.title"),
      closeLabel: t("details.kyc_gate.modal.close"),
      testId: "kyc-verification-modal",
      closeTestId: "kyc-verification-close",
    },
    onEmit: { RequestedClose: () => onClose, PressedBack: () => undefined },
    slots: {
      body: EmbeddedPage(h, {
        src: url,
        title: t("details.kyc_gate.modal.iframe_title"),
        testId: "kyc-verification-iframe",
      }),
    },
  });
