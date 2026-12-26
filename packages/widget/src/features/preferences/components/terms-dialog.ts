import { Effect, Schema, Stream } from "effect";
import { Command, Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import type { ParseKeys } from "i18next";

import { WidgetPersistence } from "../../../services/persistence/widget-persistence.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { Button, Checkbox, Modal, Stack, Text } from "../../../ui/index.ts";
import { trackEvent } from "../../tracking/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { translatedCopy } from "./translated-copy.ts";

/**
 * Records that the user acknowledged the terms of use, under the
 * `sk-widget@1//tosAccepted` storage key (spec §2): the dialog does not ask
 * again on this device. A failed write leaves the terms unacknowledged.
 */
export class AcknowledgeTerms extends Command.Service<AcknowledgeTerms>()(
  "@stakekit/widget/features/preferences/AcknowledgeTerms"
) {
  static readonly layer = this.toLayer(
    Effect.map(
      WidgetPersistence,
      (persistence) => () =>
        persistence.acknowledgeTos.pipe(
          Effect.catchTag("TosAcknowledgementPersistenceError", (error) =>
            Effect.logWarning(
              "Could not store the terms acknowledgement",
              error
            )
          )
        )
    )
  );
}

/**
 * Whether this device acknowledged the terms of use: `null` while the
 * stored answer is read or when it cannot be read, so nothing asks until it
 * is known. Declare it in the owner's `subscriptions`.
 */
export const termsAcknowledgement = <M>(
  toMessage: (acknowledged: boolean | null) => M
): Subscription.Subscription<M, WidgetPersistence> =>
  Subscription.make(
    "terms-acknowledgement",
    Stream.unwrap(
      WidgetPersistence.useSync(
        ({ tosAcknowledgement }) => tosAcknowledgement.states
      )
    ).pipe(
      Stream.map((state) =>
        toMessage(state._tag === "Available" ? state.acknowledged : null)
      )
    )
  );

type TermsKey = Extract<ParseKeys, `tos_modal.${string}`>;

/** The terms' opening paragraphs, before their sections. */
const introduction = [
  "tos_modal.introduction",
  "tos_modal.additional_terms",
  "tos_modal.risk_warning",
  "tos_modal.agreement_binding",
] as const satisfies ReadonlyArray<TermsKey>;

/** Each section of the terms: its title and its paragraphs. */
const sections = [
  [
    "tos_modal.sections.stakekit_services.title",
    "tos_modal.sections.stakekit_services.content",
  ],
  [
    "tos_modal.sections.agreement_to_terms.title",
    "tos_modal.sections.agreement_to_terms.content",
  ],
  [
    "tos_modal.sections.intellectual_property.title",
    "tos_modal.sections.intellectual_property.content_1",
    "tos_modal.sections.intellectual_property.content_2",
  ],
  [
    "tos_modal.sections.user_content.title",
    "tos_modal.sections.user_content.content_1",
    "tos_modal.sections.user_content.content_2",
    "tos_modal.sections.user_content.content_3",
  ],
  [
    "tos_modal.sections.acceptable_use.title",
    "tos_modal.sections.acceptable_use.intro",
    "tos_modal.sections.acceptable_use.violation_laws",
    "tos_modal.sections.acceptable_use.harm_minors",
    "tos_modal.sections.acceptable_use.impersonation",
    "tos_modal.sections.acceptable_use.restrict_use",
    "tos_modal.sections.acceptable_use.interfere",
    "tos_modal.sections.acceptable_use.additional",
  ],
  [
    "tos_modal.sections.termination.title",
    "tos_modal.sections.termination.content",
  ],
  ["tos_modal.sections.fees.title", "tos_modal.sections.fees.content"],
  ["tos_modal.sections.taxes.title", "tos_modal.sections.taxes.content"],
  [
    "tos_modal.sections.confidentiality.title",
    "tos_modal.sections.confidentiality.content_1",
    "tos_modal.sections.confidentiality.content_2",
  ],
  [
    "tos_modal.sections.non_disclosure.title",
    "tos_modal.sections.non_disclosure.content_1",
    "tos_modal.sections.non_disclosure.content_2",
  ],
  [
    "tos_modal.sections.required_disclosures.title",
    "tos_modal.sections.required_disclosures.content",
  ],
  [
    "tos_modal.sections.return_confidential.title",
    "tos_modal.sections.return_confidential.content",
  ],
  [
    "tos_modal.sections.limitation_liability.title",
    "tos_modal.sections.limitation_liability.content_1",
    "tos_modal.sections.limitation_liability.content_2",
  ],
  [
    "tos_modal.sections.dispute_resolution.title",
    "tos_modal.sections.dispute_resolution.content_1",
    "tos_modal.sections.dispute_resolution.content_2",
    "tos_modal.sections.dispute_resolution.content_3",
  ],
  [
    "tos_modal.sections.governing_law.title",
    "tos_modal.sections.governing_law.content",
  ],
  [
    "tos_modal.sections.class_action.title",
    "tos_modal.sections.class_action.content",
  ],
  [
    "tos_modal.sections.time_limits.title",
    "tos_modal.sections.time_limits.content",
  ],
  [
    "tos_modal.sections.changes_terms.title",
    "tos_modal.sections.changes_terms.content",
  ],
  [
    "tos_modal.sections.privacy_policy.title",
    "tos_modal.sections.privacy_policy.content_1",
    "tos_modal.sections.privacy_policy.content_2",
  ],
  ["tos_modal.sections.contact.title", "tos_modal.sections.contact.content"],
] as const satisfies ReadonlyArray<readonly [TermsKey, ...Array<TermsKey>]>;

const TermsDialogMessage = UiSchema.TaggedEnum({
  ToggledAgreement: { agreed: Schema.Boolean },
  PressedAccept: {},
  RequestedClose: {},
});

type H = Html.H<typeof TermsDialogMessage.Type>;

/** A paragraph of the terms: they are the dialog's message, in the text color. */
const paragraph = (h: H, translator: Translator, key: TermsKey) =>
  Text(h, { as: "p", tone: "default" })
    .key(key)
    .children(...translatedCopy(h, translator, translator.t(key)));

const acknowledge = AcknowledgeTerms.make().pipe(Command.asNoop);

/**
 * The terms of use a host requires its users to acknowledge (Host Profile
 * `requiresTermsAcknowledgement`), which its owner mounts while this device
 * has not acknowledged them (`termsAcknowledgement`). "I accept" waits for
 * the agreement checkbox; accepting or closing acknowledges the terms, as
 * the old widget did, and each records its event.
 */
const TermsDialogNoDeps = Html.component({
  name: "TermsDialog",
  model: Schema.Struct({ agreed: Schema.Boolean }),
  message: TermsDialogMessage,
  reads: { instance: WidgetInstanceKey },
}).make({
  init: ($) => $.set({ agreed: false }).run(trackEvent("Terms modal opened")),
  update: {
    ToggledAgreement: ($, { agreed }) => $.evolve({ agreed }),
    PressedAccept: ($) =>
      $.model.agreed
        ? $.run(trackEvent("Terms modal accepted")).run(acknowledge)
        : $,
    RequestedClose: ($) =>
      $.run(trackEvent("Terms modal declined")).run(acknowledge),
  },
  view: (h, { agreed }) => {
    const { translator } = h.reads.instance;
    const { t } = translator;
    return Modal(h, {
      props: {
        open: true,
        title: t("tos_modal.title"),
        closeLabel: t("tos_modal.close"),
        initialFocus: "dialog",
      },
      onEmit: {
        RequestedClose: () => TermsDialogMessage.RequestedClose(),
        PressedBack: () => undefined,
      },
      slots: {
        body: Stack(h, { gap: 16 }).children(
          ...introduction.map((key) => paragraph(h, translator, key)),
          ...sections.map(([title, ...paragraphs]) =>
            Stack(h, { gap: 8 })
              .key(title)
              .children(
                Text(h, { variant: "heading", as: "h3" }).children(t(title)),
                ...paragraphs.map((key) => paragraph(h, translator, key))
              )
          ),
          paragraph(h, translator, "tos_modal.complete_terms_link")
        ),
        footer: Stack(h, { gap: 8 }).children(
          Checkbox(h, {
            checked: agreed,
            onChange: (next) =>
              TermsDialogMessage.ToggledAgreement({ agreed: next }),
            label: t("tos_modal.agree_checkbox"),
          }),
          Button(h, {
            label: t("tos_modal.accept_button"),
            variant: "primary",
            size: "cta",
            disabled: !agreed,
            onPress: TermsDialogMessage.PressedAccept(),
          })
        ),
      },
    });
  },
});

/** The terms dialog with its Command, over the instance's persistence. */
export const TermsDialog = Component.provide(
  TermsDialogNoDeps,
  AcknowledgeTerms.layer
);
