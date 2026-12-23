/**
 * The playground page: `<yield-widget>` mounted as a host would mount it,
 * configured live from the panel and the page link, with the scripted host
 * wallet, the `footer` and `chain-picker` slot samples, the host's methods,
 * and a log of every `yield-*` event the element dispatches.
 *
 * With `?devtools` the stage mounts the widget's root directly
 * (`devtools/mount-root.ts`) for Effect UI's DevTools.
 */
import { Context, Effect, Layer, Option, Queue, Schema, Stream } from "effect";
import {
  Command,
  Component,
  Mount,
  Renderer,
  Subscription,
  UiSchema,
} from "effect/ui";
import { Html } from "effect/ui/html";

import { opaque } from "../src/shared/effect/held-schema.ts";
import {
  type ConnectionField,
  ConnectionSettingsSchema,
  connectionFields,
  saveConnectionSettings,
} from "./connection-settings.ts";
import {
  type EditedField,
  editedFields,
  type FieldEditor,
  fieldEditors,
  sampleValue,
} from "./host-fields.ts";
import { externalProvidersFor, toHostInput } from "./host-input.ts";
import {
  defaultPlaygroundSetup,
  fixedVariantWallet,
  mountedWallet,
  pageColorScheme,
  type PlaygroundSetup,
  PlaygroundSetupSchema,
  walletModes,
  writePlaygroundSetup,
} from "./playground-setup.ts";
import {
  type PlaygroundWallet,
  walletOutcomes,
} from "./wallet/playground-wallet.ts";

/** The playground's host wallet, when its wallet mode has one. */
export class HostWallet extends Context.Service<
  HostWallet,
  { readonly wallet: PlaygroundWallet | undefined }
>()("playground/HostWallet") {
  static layer(wallet: PlaygroundWallet | undefined): Layer.Layer<HostWallet> {
    return Layer.succeed(HostWallet, HostWallet.of({ wallet }));
  }
}

/** Every event `<yield-widget>` dispatches; the log shows each `detail` as JSON. */
const hostEventTypes = [
  "yield-track",
  "yield-page-view",
  "yield-mount-animation-complete",
  "yield-done",
  "yield-chain-state",
  "yield-config-error",
  "yield-config-warning",
  "yield-external-request-untracked",
  "yield-error",
] as const;

type HostEventType = (typeof hostEventTypes)[number];

const hostEvents = {
  "yield-track": Schema.Unknown,
  "yield-page-view": Schema.Unknown,
  "yield-mount-animation-complete": Schema.Unknown,
  "yield-done": Schema.Unknown,
  "yield-chain-state": Schema.Unknown,
  "yield-config-error": Schema.Unknown,
  "yield-config-warning": Schema.Unknown,
  "yield-external-request-untracked": Schema.Unknown,
  "yield-error": Schema.Unknown,
} satisfies Record<HostEventType, typeof Schema.Unknown>;

/** Every Host Configuration field the element takes. */
const widgetFields: ReadonlyArray<string> = [
  ...editedFields,
  ...connectionFields,
  "externalProviders",
];

const YieldWidget = Html.customElement({
  tag: "yield-widget",
  events: hostEvents,
});

/**
 * Writes the Host Configuration to `<yield-widget>`, as a host's code does:
 * each changed field once, an unset one as `undefined`. A view's property
 * left out is reset to `null` instead, which the element rejects. The body
 * starts in the commit that creates the element, before the element's first
 * flush (a microtask), so the element mounts with its first configuration.
 */
const WriteHostConfiguration = Mount.make(
  "WriteHostConfiguration",
  // Compared by identity: `toHostInput` keeps unchanged values.
  { args: { host: Schema.Any } },
  (node: HTMLElement, { host }, changes) =>
    Effect.gen(function* () {
      const written = new Map<string, unknown>();
      const write = (next: Readonly<Record<string, unknown>>) => {
        for (const field of widgetFields) {
          const value = next[field];
          if (written.get(field) === value) continue;
          written.set(field, value);
          Reflect.set(node, field, value);
        }
      };
      write(host);
      yield* Stream.runForEach(changes, (args) =>
        Effect.sync(() => write(args.host))
      ).pipe(Effect.forkScoped);
      return Component.noop;
    })
);

/** The `?devtools` stage: the root mounts in its shadow root. */
const DevtoolsStage = Html.customElement({
  tag: "yield-widget-devtools",
  events: hostEvents,
});

const widgetRef = Html.ref("Playground.widget", "yield-widget");

const WidgetCall = Schema.Union([
  Schema.TaggedStruct("SwitchChain", { chainId: Schema.Number }),
  Schema.TaggedStruct("OpenHelp", {
    type: Schema.Literals(["getInTouch", "whatIsStakeKit"]),
  }),
]);

/** Calls one of the element's methods, as a host's code would. */
const CallWidget = Command.make(
  "CallWidget",
  { args: { call: WidgetCall } },
  ({ call }) =>
    Effect.gen(function* () {
      const refs = yield* Renderer.Refs;
      const element = yield* refs.lookup(widgetRef);
      if (Option.isNone(element)) return Component.noop;
      if (call._tag === "SwitchChain") element.value.switchChain(call.chainId);
      else element.value.openHelp(call.type);
      return Component.noop;
    })
);

/** Keeps the page link in step with the setup, without reloading. */
const ReplaceLink = Command.make(
  "ReplaceLink",
  { args: { setup: PlaygroundSetupSchema } },
  ({ setup }) =>
    Effect.sync(() => {
      const { hash, pathname, search } = window.location;
      const next = writePlaygroundSetup(search, setup);
      window.history.replaceState(null, "", `${pathname}${next}${hash}`);
      return Component.noop;
    })
);

/** Loads the page with a setup: the wallet mode and mount-time fields apply on a fresh mount. */
const OpenSetup = Command.make(
  "OpenSetup",
  { args: { setup: PlaygroundSetupSchema } },
  ({ setup }) =>
    Effect.sync(() => {
      const { pathname, search } = window.location;
      window.location.assign(
        `${pathname}${writePlaygroundSetup(search, setup)}`
      );
      return Component.noop;
    })
);

/** Saves the connection settings and reloads: they are read at mount. */
const SaveConnection = Command.make(
  "SaveConnection",
  { args: { connection: ConnectionSettingsSchema } },
  ({ connection }) =>
    Effect.sync(() => {
      saveConnectionSettings(connection);
      window.location.reload();
      return Component.noop;
    })
);

const PageScheme = Schema.Literals(["dark", "light", "system"]);

/** The page background follows the widget's color scheme. */
const PaintPage = Command.make(
  "PaintPage",
  { args: { scheme: PageScheme, variant: Schema.String } },
  ({ scheme, variant }) =>
    Effect.sync(() => {
      document.body.dataset.theme = scheme;
      document.body.dataset.variant = variant;
      return Component.noop;
    })
);

const WalletAction = Schema.Union([
  Schema.TaggedStruct("Next", { outcome: Schema.Literals(walletOutcomes) }),
  Schema.TaggedStruct("Release", {}),
  Schema.TaggedStruct("Reset", {}),
  Schema.TaggedStruct("SetAddress", { address: Schema.String }),
]);

/** Drives the host wallet as `skDev.wallet` does. */
class ControlWallet extends Command.Service<ControlWallet>()(
  "playground/ControlWallet",
  { args: { action: WalletAction } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { wallet } = yield* HostWallet;
      return ({ action }) =>
        Effect.sync(() => {
          if (wallet === undefined) return;
          switch (action._tag) {
            case "Next":
              return wallet.controls.next(action.outcome);
            case "Release":
              return wallet.controls.release();
            case "Reset":
              return wallet.controls.reset();
            case "SetAddress":
              return wallet.controls.setAddress(action.address);
          }
        });
    })
  );
}

/**
 * Mounts the widget's root in the stage's shadow root (`?devtools`). Loaded
 * only by the dev server: the DevTools exist only there.
 */
const MountDevtoolsRoot = Mount.make(
  "MountDevtoolsRoot",
  { args: { input: Schema.Record(Schema.String, Schema.Unknown) } },
  (node: HTMLElement, { input }) =>
    Effect.gen(function* () {
      if (!import.meta.env.DEV) {
        console.error("[playground] ?devtools runs on the dev server only");
        return Component.noop;
      }
      const { wallet } = yield* HostWallet;
      const { mountRoot } = yield* Effect.promise(
        () => import("./devtools/mount-root.ts")
      );
      yield* mountRoot(node, {
        ...input,
        ...(wallet && {
          externalProviders: externalProvidersFor(
            wallet.provider,
            wallet.getState().connection
          ),
        }),
      });
      return Component.noop;
    })
);

const WalletState = Schema.Struct({
  address: Schema.String,
  chainId: Schema.Number,
  queue: Schema.Array(Schema.String),
  held: Schema.Array(Schema.String),
  defaultOutcome: Schema.String,
});

type WalletState = typeof WalletState.Type;

const walletStateOf = (wallet: PlaygroundWallet): WalletState => {
  const { connection, defaultOutcome, held, queue } = wallet.getState();
  return {
    address: connection.address,
    chainId: connection.chainId,
    queue,
    held,
    defaultOutcome,
  };
};

const ChainState = Schema.Struct({
  selectedChainId: Schema.Number,
  chainIds: Schema.Array(Schema.Number),
});

const decodeChainState = Schema.decodeUnknownOption(ChainState);

const LogEntry = Schema.Struct({
  id: Schema.Number,
  type: Schema.String,
  detail: Schema.String,
});

/** The newest entries the log keeps. */
const logSize = 200;

const PlaygroundMessage = UiSchema.TaggedEnum({
  ToggledPanel: {},
  /** A choice or flag field: `undefined` unsets it. */
  ChangedField: { field: Schema.String, value: Schema.Unknown },
  TypedDraft: { field: Schema.String, text: Schema.String },
  CommittedDraft: { field: Schema.String },
  ToggledFooterSlot: {},
  ToggledChainPickerSlot: {},
  ToggledEventLog: {},
  SelectedWalletMode: { mode: Schema.Literals(walletModes) },
  ClickedReload: {},
  ClickedResetSetup: {},
  TypedConnection: { field: Schema.String, text: Schema.String },
  ClickedSaveConnection: {},
  ReceivedEvent: { type: Schema.String, detail: Schema.Unknown },
  ClickedClearLog: {},
  ClickedHelp: { type: Schema.Literals(["getInTouch", "whatIsStakeKit"]) },
  PickedChain: { chainId: Schema.Number },
  TypedSwitchChain: { text: Schema.String },
  ClickedSwitchChain: {},
  ChangedWallet: { state: WalletState },
  TypedAddress: { text: Schema.String },
  ClickedWallet: { action: WalletAction },
});

type PlaygroundMessage = typeof PlaygroundMessage.Type;

const Mode = Schema.Literals(["element", "devtools"]);

const PlaygroundWalletSchema = opaque(
  "PlaygroundWallet",
  (value: unknown): value is PlaygroundWallet =>
    typeof value === "object" &&
    value !== null &&
    "provider" in value &&
    "controls" in value
);

const PlaygroundProps = Schema.Struct({
  setup: PlaygroundSetupSchema,
  connection: ConnectionSettingsSchema,
  /** `VITE_API_KEY`, used while no API key is stored. */
  envApiKey: Schema.UndefinedOr(Schema.String),
  mode: Mode,
  /** Why the host wallet could not start; the panel opens to change the setup. */
  startError: Schema.NullOr(Schema.String),
  hostWallet: Schema.UndefinedOr(PlaygroundWalletSchema),
});

const PlaygroundModel = Schema.Struct({
  setup: PlaygroundSetupSchema,
  connection: ConnectionSettingsSchema,
  /** Text and JSON fields as typed, until committed. */
  drafts: Schema.Record(Schema.String, Schema.String),
  /** JSON fields whose draft does not parse, with the parser's message. */
  invalid: Schema.Record(Schema.String, Schema.String),
  panelOpen: Schema.Boolean,
  log: Schema.Array(LogEntry),
  logged: Schema.Number,
  chainState: Schema.NullOr(ChainState),
  wallet: Schema.NullOr(WalletState),
  switchChainText: Schema.String,
  addressText: Schema.String,
});

type PlaygroundModel = typeof PlaygroundModel.Type;

/** Reports the host wallet's changes, including those made from the console. */
const walletChanges = Subscription.make(
  "walletChanges",
  Stream.unwrap(
    Effect.gen(function* () {
      const { wallet } = yield* HostWallet;
      if (wallet === undefined) return Stream.empty;
      return Stream.callback<PlaygroundMessage>((queue) =>
        Effect.acquireRelease(
          Effect.sync(() =>
            wallet.subscribe(() =>
              Queue.offerUnsafe(
                queue,
                PlaygroundMessage.ChangedWallet({
                  state: walletStateOf(wallet),
                })
              )
            )
          ),
          (unsubscribe) => Effect.sync(unsubscribe)
        )
      );
    })
  )
);

const draftText = (value: unknown, editor: FieldEditor) => {
  if (value === undefined) return "";
  if (editor.kind === "json") return JSON.stringify(value, null, 2);
  return typeof value === "string" ? value : JSON.stringify(value);
};

type Committed =
  | Readonly<{ _tag: "Value"; value: unknown }>
  | Readonly<{ _tag: "Invalid"; message: string }>;

/** A committed draft as the field's value: empty unsets it. */
const commitDraft = (editor: FieldEditor, text: string): Committed => {
  const trimmed = text.trim();
  if (trimmed === "") return { _tag: "Value", value: undefined };
  switch (editor.kind) {
    case "json":
      try {
        return { _tag: "Value", value: JSON.parse(trimmed) };
      } catch (error) {
        return {
          _tag: "Invalid",
          message: error instanceof Error ? error.message : String(error),
        };
      }
    case "number": {
      const value = Number(trimmed);
      return { _tag: "Value", value: Number.isNaN(value) ? trimmed : value };
    }
    default:
      return { _tag: "Value", value: trimmed };
  }
};

const withField = (
  setup: PlaygroundSetup,
  field: string,
  value: unknown
): PlaygroundSetup => {
  const { [field]: _previous, ...rest } = setup.configuration;
  return {
    ...setup,
    configuration: value === undefined ? rest : { ...rest, [field]: value },
  };
};

const omitKey = (
  record: Readonly<Record<string, string>>,
  key: string
): Readonly<Record<string, string>> => {
  const { [key]: _omitted, ...rest } = record;
  return rest;
};

const isEditedField = (field: string): field is EditedField =>
  field in fieldEditors;

const paintPage = (setup: PlaygroundSetup) =>
  PaintPage.make({
    scheme: pageColorScheme(setup),
    variant:
      typeof setup.configuration.variant === "string"
        ? setup.configuration.variant
        : "default",
  });

type H = Html.H<PlaygroundMessage>;

const unsetOption = "";

/** A select over `options`, with an unset entry. */
const selectField = (
  h: H,
  label: string,
  selected: string,
  options: ReadonlyArray<string>,
  onSelect: (value: string) => PlaygroundMessage
) =>
  h.label.class("pg-field").children(
    h.span(label),
    h.select
      .attr("name", label)
      .value(selected)
      .on("change", ({ value }) => onSelect(value))
      .children(
        h.option.attr("value", unsetOption).children("(unset)"),
        ...options.map((option) =>
          h.option.key(option).attr("value", option).children(option)
        )
      )
  );

const fieldControl = (h: H, model: PlaygroundModel, field: EditedField) => {
  const editor = fieldEditors[field];
  const value = model.setup.configuration[field];
  switch (editor.kind) {
    case "choice":
      return selectField(
        h,
        field,
        typeof value === "string" ? value : unsetOption,
        editor.options,
        (selected) =>
          PlaygroundMessage.ChangedField({
            field,
            value: selected === unsetOption ? undefined : selected,
          })
      );
    case "flag":
      return selectField(
        h,
        field,
        typeof value === "boolean" ? String(value) : unsetOption,
        ["true", "false"],
        (selected) =>
          PlaygroundMessage.ChangedField({
            field,
            value: selected === unsetOption ? undefined : selected === "true",
          })
      );
    case "text":
    case "number":
    case "json": {
      const text = model.drafts[field] ?? draftText(value, editor);
      const onInput = ({ value: typed }: { readonly value: string }) =>
        PlaygroundMessage.TypedDraft({ field, text: typed });
      const onChange = PlaygroundMessage.CommittedDraft({ field });
      return h.label
        .class("pg-field")
        .children(
          h.span(field),
          editor.kind === "json"
            ? h.textarea
                .attr("name", field)
                .attr("rows", "3")
                .value(text)
                .on("input", onInput)
                .on("change", onChange)
            : h.input
                .attr("name", field)
                .value(text)
                .on("input", onInput)
                .on("change", onChange),
          editor.kind === "json" && editor.samples.length > 0
            ? h.span
                .class("pg-hint")
                .children(
                  `Function samples: ${editor.samples
                    .map((name) => JSON.stringify(sampleValue(name)))
                    .join(", ")}`
                )
            : null,
          model.invalid[field] === undefined
            ? null
            : h.span.class("pg-error").children(model.invalid[field])
        );
    }
  }
};

const connectionLabels: Readonly<Record<ConnectionField, string>> = {
  apiKey: "API key (VITE_API_KEY)",
  baseUrl: "API URL",
  yieldsApiUrl: "Yields API URL",
  borrowApiUrl: "Borrow API URL",
};

const checkbox = (
  h: H,
  label: string,
  checked: boolean,
  onToggle: PlaygroundMessage
) =>
  h.label
    .class("pg-toggle")
    .children(
      h.input.attr("type", "checkbox").checked(checked).on("change", onToggle),
      label
    );

const walletSection = (h: H, model: PlaygroundModel) => {
  const wallet = model.wallet;
  const forced = fixedVariantWallet(model.setup.configuration.variant);
  return h.section.class("pg-section").children(
    h.h3("Host wallet"),
    selectField(h, "wallet", mountedWallet(model.setup), walletModes, (mode) =>
      PlaygroundMessage.SelectedWalletMode({
        mode: walletModes.find((known) => known === mode) ?? "builtin",
      })
    ),
    forced === undefined
      ? null
      : h.p
          .class("pg-hint")
          .children(`The variant forces the ${forced} wallet list.`),
    wallet === null
      ? null
      : h.div.children(
          h.p
            .class("pg-status")
            .children(
              `account ${wallet.address === "" ? "disconnected" : wallet.address} · chain ${
                wallet.chainId
              } · default ${wallet.defaultOutcome} · queued ${
                wallet.queue.join(", ") || "none"
              } · held ${wallet.held.join(", ") || "none"}`
            ),
          h.div.class("pg-buttons").children(
            ...(["hold", "errorWithHash", "cancelled"] as const).map(
              (outcome) =>
                h.button
                  .key(outcome)
                  .attr("type", "button")
                  .on(
                    "click",
                    PlaygroundMessage.ClickedWallet({
                      action: { _tag: "Next", outcome },
                    })
                  )
                  .children(`${outcome} next`)
            ),
            h.button
              .attr("type", "button")
              .disabled(wallet.held.length === 0)
              .on(
                "click",
                PlaygroundMessage.ClickedWallet({ action: { _tag: "Release" } })
              )
              .children("Release held"),
            h.button
              .attr("type", "button")
              .on(
                "click",
                PlaygroundMessage.ClickedWallet({ action: { _tag: "Reset" } })
              )
              .children("Reset outcomes")
          ),
          h.label.class("pg-field").children(
            h.span("Account"),
            h.input
              .attr("name", "account")
              .value(model.addressText)
              .on("input", ({ value }) =>
                PlaygroundMessage.TypedAddress({ text: value })
              )
          ),
          h.div.class("pg-buttons").children(
            h.button
              .attr("type", "button")
              .on(
                "click",
                PlaygroundMessage.ClickedWallet({
                  action: { _tag: "SetAddress", address: model.addressText },
                })
              )
              .children("Set account"),
            h.button
              .attr("type", "button")
              .on(
                "click",
                PlaygroundMessage.ClickedWallet({
                  action: { _tag: "SetAddress", address: "" },
                })
              )
              .children("Disconnect")
          ),
          h.p
            .class("pg-hint")
            .children("More in the console: skDev.wallet.help()")
        )
  );
};

const methodsSection = (h: H, model: PlaygroundModel, devtools: boolean) =>
  h.section.class("pg-section").children(
    h.h3("Methods"),
    devtools
      ? h.p
          .class("pg-hint")
          .children(
            "The devtools mount has no element: send SwitchedChain and RequestedHelp to the root from the DevTools."
          )
      : null,
    h.div
      .class("pg-buttons")
      .children(
        ...(["getInTouch", "whatIsStakeKit"] as const).map((type) =>
          h.button
            .key(type)
            .attr("type", "button")
            .disabled(devtools)
            .on("click", PlaygroundMessage.ClickedHelp({ type }))
            .children(`openHelp("${type}")`)
        )
      ),
    h.label.class("pg-field").children(
      h.span("Chain ID"),
      h.input
        .attr("name", "switchChain")
        .attr("inputmode", "numeric")
        .value(model.switchChainText)
        .on("input", ({ value }) =>
          PlaygroundMessage.TypedSwitchChain({ text: value })
        )
    ),
    h.div
      .class("pg-buttons")
      .children(
        h.button
          .attr("type", "button")
          .disabled(devtools)
          .on("click", PlaygroundMessage.ClickedSwitchChain())
          .children("switchChain")
      )
  );

const panel = (h: H, model: PlaygroundModel, devtools: boolean) =>
  h.aside
    .class("pg-panel")
    .attr("aria-label", "Playground")
    .children(
      h.div
        .class("pg-panel-header")
        .children(
          h.h2("Playground"),
          h.button
            .attr("type", "button")
            .on("click", PlaygroundMessage.ToggledPanel())
            .children("Close")
        ),
      h.p
        .class("pg-hint")
        .children(
          devtools
            ? "Devtools mount: a change reloads the page with the new setup."
            : "Changes apply live. Fields read at mount keep their mount value and report yield-config-warning: reload to apply them."
        ),
      h.div
        .class("pg-buttons")
        .children(
          h.button
            .attr("type", "button")
            .class("pg-primary")
            .on("click", PlaygroundMessage.ClickedReload())
            .children("Reload with this setup"),
          h.button
            .attr("type", "button")
            .on("click", PlaygroundMessage.ClickedResetSetup())
            .children("Reset to defaults")
        ),
      walletSection(h, model),
      methodsSection(h, model, devtools),
      h.section
        .class("pg-section")
        .children(
          h.h3("Slots"),
          checkbox(
            h,
            "footer: host buttons calling openHelp",
            model.setup.footerSlot,
            PlaygroundMessage.ToggledFooterSlot()
          ),
          checkbox(
            h,
            "chain-picker: host network picker calling switchChain",
            model.setup.chainPickerSlot,
            PlaygroundMessage.ToggledChainPickerSlot()
          )
        ),
      h.section
        .class("pg-section")
        .children(
          h.h3("Events"),
          checkbox(
            h,
            "Show the yield-* event log under the widget",
            model.setup.eventLog,
            PlaygroundMessage.ToggledEventLog()
          )
        ),
      h.section
        .class("pg-section")
        .children(
          h.h3("Host Configuration"),
          ...editedFields.map((field) =>
            h.div.key(field).children(fieldControl(h, model, field))
          )
        ),
      h.section.class("pg-section").children(
        h.h3("Connection (this browser only)"),
        h.p
          .class("pg-hint")
          .children(
            "Kept in localStorage, never in the link. Empty uses the env or the widget's default."
          ),
        ...connectionFields.map((field) =>
          h.label
            .key(field)
            .class("pg-field")
            .children(
              h.span(connectionLabels[field]),
              h.input
                .attr("name", field)
                .value(model.connection[field])
                .on("input", ({ value }) =>
                  PlaygroundMessage.TypedConnection({ field, text: value })
                )
            )
        ),
        h.button
          .attr("type", "button")
          .on("click", PlaygroundMessage.ClickedSaveConnection())
          .children("Save and reload")
      )
    );

const eventLog = (h: H, log: PlaygroundModel["log"]) =>
  h.section
    .class("pg-log")
    .attr("aria-label", "Event log")
    .children(
      h.div
        .class("pg-log-header")
        .children(
          h.h3("Events"),
          h.button
            .attr("type", "button")
            .on("click", PlaygroundMessage.ClickedClearLog())
            .children("Clear")
        ),
      log.length === 0
        ? h.p.class("pg-hint").children("No yield-* event yet.")
        : h.ol
            .attr("reversed", "")
            .children(
              ...log.map((entry) =>
                h.li
                  .key(String(entry.id))
                  .attr("data-event", entry.type)
                  .children(h.strong(entry.type), " ", h.code(entry.detail))
              )
            )
    );

const slotSamples = (h: H, model: PlaygroundModel) => [
  model.setup.footerSlot
    ? h.div
        .key("footer")
        .attr("slot", "footer")
        .class("pg-footer")
        .children(
          h.button
            .attr("type", "button")
            .on("click", PlaygroundMessage.ClickedHelp({ type: "getInTouch" }))
            .children("Get in touch")
        )
    : null,
  model.setup.chainPickerSlot && model.chainState !== null
    ? h.label
        .key("chain-picker")
        .attr("slot", "chain-picker")
        .class("pg-chain-picker")
        .children(
          "Wallet network ",
          h.select
            .attr("name", "chain-picker")
            .value(String(model.chainState.selectedChainId))
            .on("change", ({ value }) =>
              PlaygroundMessage.PickedChain({ chainId: Number(value) })
            )
            .children(
              ...model.chainState.chainIds.map((chainId) =>
                h.option
                  .key(String(chainId))
                  .attr("value", String(chainId))
                  .children(String(chainId))
              )
            )
        )
    : null,
];

const PlaygroundNoDeps = Html.component({
  name: "Playground",
  props: PlaygroundProps,
  model: PlaygroundModel,
  message: PlaygroundMessage,
}).make({
  init: ($) =>
    $.set({
      setup: $.props.setup,
      connection: $.props.connection,
      drafts: {},
      invalid: {},
      panelOpen: $.props.startError !== null,
      log: [],
      logged: 0,
      chainState: null,
      wallet: $.props.hostWallet ? walletStateOf($.props.hostWallet) : null,
      switchChainText: "",
      addressText: $.props.hostWallet?.getState().connection.address ?? "",
    }).run(paintPage($.props.setup)),
  update: {
    ToggledPanel: ($) => $.evolve({ panelOpen: (open) => !open }),
    ChangedField: ($, { field, value }) => {
      const setup = withField($.model.setup, field, value);
      if ($.props.mode === "devtools") return $.run(OpenSetup.make({ setup }));
      return $.evolve({ setup })
        .run(ReplaceLink.make({ setup }))
        .run(paintPage(setup));
    },
    TypedDraft: ($, { field, text }) =>
      $.evolve({ drafts: { ...$.model.drafts, [field]: text } }),
    CommittedDraft: ($, { field }) => {
      const text = $.model.drafts[field];
      if (text === undefined || !isEditedField(field)) return $.model;
      const committed = commitDraft(fieldEditors[field], text);
      if (committed._tag === "Invalid") {
        return $.evolve({
          invalid: { ...$.model.invalid, [field]: committed.message },
        });
      }
      const setup = withField($.model.setup, field, committed.value);
      const cleared = $.evolve({
        drafts: omitKey($.model.drafts, field),
        invalid: omitKey($.model.invalid, field),
      });
      if ($.props.mode === "devtools") {
        return cleared.run(OpenSetup.make({ setup }));
      }
      return cleared
        .evolve({ setup })
        .run(ReplaceLink.make({ setup }))
        .run(paintPage(setup));
    },
    ToggledFooterSlot: ($) => {
      const setup = { ...$.model.setup, footerSlot: !$.model.setup.footerSlot };
      return $.evolve({ setup }).run(ReplaceLink.make({ setup }));
    },
    ToggledChainPickerSlot: ($) => {
      const setup = {
        ...$.model.setup,
        chainPickerSlot: !$.model.setup.chainPickerSlot,
      };
      return $.evolve({ setup }).run(ReplaceLink.make({ setup }));
    },
    ToggledEventLog: ($) => {
      const setup = { ...$.model.setup, eventLog: !$.model.setup.eventLog };
      return $.evolve({ setup }).run(ReplaceLink.make({ setup }));
    },
    SelectedWalletMode: ($, { mode }) =>
      $.run(OpenSetup.make({ setup: { ...$.model.setup, wallet: mode } })),
    ClickedReload: ($) => $.run(OpenSetup.make({ setup: $.model.setup })),
    ClickedResetSetup: ($) =>
      $.run(OpenSetup.make({ setup: defaultPlaygroundSetup })),
    TypedConnection: ($, { field, text }) =>
      $.evolve({ connection: { ...$.model.connection, [field]: text } }),
    ClickedSaveConnection: ($) =>
      $.run(SaveConnection.make({ connection: $.model.connection })),
    ReceivedEvent: ($, { type, detail }) => {
      const entry = {
        id: $.model.logged,
        type,
        detail: JSON.stringify(detail) ?? "undefined",
      };
      const chainState =
        type === "yield-chain-state"
          ? Option.getOrNull(decodeChainState(detail))
          : $.model.chainState;
      return $.evolve({
        log: [entry, ...$.model.log].slice(0, logSize),
        logged: $.model.logged + 1,
        chainState,
      });
    },
    ClickedClearLog: ($) => $.evolve({ log: [] }),
    ClickedHelp: ($, { type }) =>
      $.run(CallWidget.make({ call: { _tag: "OpenHelp", type } })),
    PickedChain: ($, { chainId }) =>
      $.run(CallWidget.make({ call: { _tag: "SwitchChain", chainId } })),
    TypedSwitchChain: ($, { text }) => $.evolve({ switchChainText: text }),
    ClickedSwitchChain: ($) =>
      $.run(
        CallWidget.make({
          call: {
            _tag: "SwitchChain",
            chainId: Number($.model.switchChainText),
          },
        })
      ),
    ChangedWallet: ($, { state }) => $.evolve({ wallet: state }),
    TypedAddress: ($, { text }) => $.evolve({ addressText: text }),
    ClickedWallet: ($, { action }) => $.run(ControlWallet.make({ action })),
  },
  subscriptions: ($) => ($.props.hostWallet ? [walletChanges] : []),
  view: (h, model) => {
    const { envApiKey, hostWallet, mode, startError } = h.props;
    const devtools = mode === "devtools";
    const input = toHostInput(model.setup, model.connection, envApiKey);
    // The wallet is the source of truth; `model.wallet` re-renders on its changes.
    const externalProviders = hostWallet
      ? externalProvidersFor(
          hostWallet.provider,
          hostWallet.getState().connection
        )
      : undefined;
    const received = (type: HostEventType) => (detail: unknown) =>
      PlaygroundMessage.ReceivedEvent({ type, detail });
    const listen = <
      B extends {
        readonly on: (
          event: HostEventType,
          handler: (detail: unknown) => PlaygroundMessage
        ) => B;
      },
    >(
      builder: B
    ) =>
      hostEventTypes.reduce(
        (listening, type) => listening.on(type, received(type)),
        builder
      );
    const widget = devtools
      ? listen(
          DevtoolsStage(h).key("devtools").onMount(MountDevtoolsRoot({ input }))
        )
      : listen(
          YieldWidget(h)
            .key("widget")
            .ref(widgetRef)
            .onMount(
              WriteHostConfiguration({
                host:
                  externalProviders === undefined
                    ? input
                    : { ...input, externalProviders },
              })
            )
            .children(...slotSamples(h, model))
        );
    return h.div.class("pg-page").children(
      h.header
        .class("pg-toolbar")
        .children(
          h.span
            .class("pg-badge")
            .children(`wallet: ${mountedWallet(model.setup)}`),
          devtools ? h.span.class("pg-badge").children("devtools") : null,
          h.button
            .attr("type", "button")
            .class("pg-primary")
            .on("click", PlaygroundMessage.ToggledPanel())
            .children("Playground")
        ),
      model.panelOpen ? panel(h, model, devtools) : null,
      h.main
        .class("pg-stage")
        .attr("data-panel-open", String(model.panelOpen))
        .children(
          startError === null
            ? widget
            : h.p
                .class("pg-start-error")
                .children(
                  `The playground could not start: ${startError}. Change the setup in the panel or reset it to the defaults.`
                ),
          model.setup.eventLog ? eventLog(h, model.log) : null
        )
    );
  },
});

/** The playground with its wallet Command; the entry provides `HostWallet`. */
export const Playground = PlaygroundNoDeps.pipe(
  Component.provide(ControlWallet.layer)
);
