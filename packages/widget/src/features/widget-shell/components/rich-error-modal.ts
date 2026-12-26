import {
  Effect,
  Layer,
  Schema,
  Stream,
  SubscriptionRef,
  Predicate,
} from "effect";
import { Command, Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { RichErrorService } from "../../../services/errors/rich-error-service.ts";
import { RichError } from "../../../services/errors/rich-error.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { held } from "../../../shared/effect/held-schema.ts";
import { Button, Modal, Notice, Stack } from "../../../ui/index.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";

const RichErrorSchema = held(
  "RichError",
  (value: unknown): value is RichError =>
    Predicate.isObjectOrArray(value) && "message" in value,
  RichError
);

const RichErrorModalMessage = UiSchema.TaggedEnum({
  ChangedError: { error: Schema.NullOr(RichErrorSchema) },
  ChangedRetry: { canRetry: Schema.Boolean },
  PressedRetry: {},
  PressedDismiss: {},
});

/** Closes the rich error. */
export class DismissRichError extends Command.Service<DismissRichError>()(
  "@stakekit/widget/features/widget-shell/DismissRichError"
) {
  static readonly layer = this.toLayer(
    Effect.map(RichErrorService, (richErrors) => () => richErrors.reset)
  );
}

/** Closes the rich error and runs its failed work again. */
export class RetryRichError extends Command.Service<RetryRichError>()(
  "@stakekit/widget/features/widget-shell/RetryRichError"
) {
  static readonly layer = this.toLayer(
    Effect.map(
      RichErrorService,
      (richErrors) => () =>
        Effect.gen(function* () {
          const retry = yield* SubscriptionRef.get(richErrors.retry);
          yield* richErrors.reset;
          if (retry !== null) yield* retry;
        })
    )
  );
}

/** The fields an error's copy interpolates: its details but the reason. */
const interpolationValues = (
  details: RichError["details"]
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(details ?? {}).filter(([field]) => field !== "reason")
  );

/** Whether the error has its own copy: a title, details and a solution. */
const knownMessage = ({ t }: Translator, error: RichError | null) =>
  error !== null &&
  error.message !== "" &&
  (["title", "details", "solution"] as const).every(
    (field) =>
      t(`errors.${error.message}.${field}`, { defaultValue: "" }) !== ""
  )
    ? error.message
    : null;

/**
 * The rich error dialog (spec §4), for a failure no page section shows on its
 * own: the error's copy (title, details as the dialog's message, and a
 * solution in a notice under it), or "Something went wrong" and what to do
 * next for an error without copy. It ends with "Try again" when the failed
 * work can run again, and always with a way to close it.
 */
export const RichErrorModalNoDeps = Html.component({
  name: "RichErrorModal",
  model: Schema.Struct({
    error: Schema.NullOr(RichErrorSchema),
    canRetry: Schema.Boolean,
  }),
  message: RichErrorModalMessage,
  reads: { instance: WidgetInstanceKey },
}).make({
  init: () => ({ error: null, canRetry: false }),
  update: {
    ChangedError: ($, { error }) => $.evolve({ error }),
    ChangedRetry: ($, { canRetry }) => $.evolve({ canRetry }),
    PressedRetry: ($) => $.run(RetryRichError.make().pipe(Command.asNoop)),
    PressedDismiss: ($) => $.run(DismissRichError.make().pipe(Command.asNoop)),
  },
  subscriptions: () => [
    Subscription.make(
      "rich-error",
      Stream.unwrap(
        RichErrorService.useSync(({ current }) =>
          SubscriptionRef.changes(current)
        )
      ).pipe(
        Stream.map((error) => RichErrorModalMessage.ChangedError({ error }))
      )
    ),
    Subscription.make(
      "rich-error-retry",
      Stream.unwrap(
        RichErrorService.useSync(({ retry }) => SubscriptionRef.changes(retry))
      ).pipe(
        Stream.map((retry) =>
          RichErrorModalMessage.ChangedRetry({ canRetry: retry !== null })
        )
      )
    ),
  ],
  view: (h, { error, canRetry }) => {
    const { translator } = h.reads.instance;
    const { t } = translator;
    const known = knownMessage(translator, error);
    const dismiss = RichErrorModalMessage.PressedDismiss();
    return Modal(h, {
      props: {
        open: error !== null,
        title:
          known === null
            ? t("shared.something_went_wrong")
            : t(`errors.${known}.title`),
        description:
          known === null
            ? t("error_modal.generic_description")
            : t(`errors.${known}.details`, interpolationValues(error?.details)),
        closeLabel: t("shared.close"),
        initialFocus: "dialog",
      },
      onEmit: { RequestedClose: () => dismiss, PressedBack: () => undefined },
      slots: {
        body:
          known === null
            ? undefined
            : Notice(h, {
                tone: "info",
                title: t("error_modal.solution"),
                body: t(`errors.${known}.solution`),
              }),
        footer: Stack(h, { gap: 8 }).children(
          canRetry &&
            Button(h, {
              label: t("shared.retry"),
              variant: "primary",
              size: "cta",
              onPress: RichErrorModalMessage.PressedRetry(),
            }),
          Button(h, {
            label: t("error_modal.dismiss"),
            variant: "secondary",
            size: "cta",
            onPress: dismiss,
          })
        ),
      },
    });
  },
});

/** The rich error dialog with its Commands, over the instance's service. */
export const RichErrorModal = Component.provide(
  RichErrorModalNoDeps,
  Layer.mergeAll(DismissRichError.layer, RetryRichError.layer)
);
