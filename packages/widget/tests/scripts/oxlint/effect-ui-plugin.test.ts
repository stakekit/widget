import plugin from "../../../scripts/oxlint/effect-ui-plugin.ts";
import { root, ruleRunner, tester } from "./rule-tester.ts";

const run = ruleRunner(plugin.rules);

const component = `${root}src/features/earn/components/page.ts`;
const model = `${root}src/features/earn/model/page.ts`;
const service = `${root}src/services/wallet/wallet-service.ts`;
const testFile = `${root}tests/features/earn/page.test.ts`;

run("no-react-or-atom-import", {
  filename: component,
  message:
    "The widget renders with Effect UI and keeps state in component Models and services: no React, React DOM, React bindings (wagmi: use @wagmi/core) or Atom imports.",
  valid: [
    'import { Component } from "effect/ui"',
    'import * as AsyncResult from "effect/reactivity/AsyncResult"',
    'import { Reactivity } from "effect/reactivity/Reactivity"',
    'import { reactive } from "./react-to-wallet"',
    'import { createConfig } from "@wagmi/core"',
    'import { getConnectors } from "@wagmi/core/actions"',
    'import { coinbaseWallet } from "@wagmi/connectors"',
    'import { wagmiConfig } from "./wagmi-config"',
    'const name = "react"',
  ],
  invalid: [
    'import { useState } from "react"',
    'import type { ReactNode } from "react"',
    'import { jsx } from "react/jsx-runtime"',
    'import { createRoot } from "react-dom/client"',
    'import { useAtomValue } from "@effect/atom-react"',
    'import * as Atom from "effect/reactivity/Atom"',
    'import * as AtomRegistry from "effect/reactivity/AtomRegistry"',
    'export { Atom } from "effect/reactivity/Atom"',
    'export * from "react"',
    'const React = await import("react")',
    'import { createConfig } from "wagmi"',
    'import type { Connector } from "wagmi"',
    'import { getConnectors } from "wagmi/actions"',
    'import { mainnet } from "wagmi/chains"',
    'import { useQuery } from "@tanstack/react-query"',
  ],
  outOfScope: [],
});

tester.run(
  "no-react-or-atom-import in tests and scripts",
  plugin.rules["no-react-or-atom-import"],
  {
    valid: [],
    invalid: [
      testFile,
      `${root}scripts/architecture/check.ts`,
      `${root}tests/journeys/support/host.tsx`,
    ].map((filename) => ({
      code: 'import { render } from "react-dom"',
      filename,
      errors: 1,
    })),
  }
);

tester.run(
  "no-react-or-atom-import outside the React host pages",
  plugin.rules["no-react-or-atom-import"],
  {
    valid: [
      {
        code: 'import { createRoot } from "react-dom/client"',
        filename: `${root}tests/journeys/support/react-hosts/host-dialogs.ts`,
      },
    ],
    invalid: [],
  }
);

run("command-service-in-component-files", {
  filename: model,
  message:
    "A Command.Service lives in the file of the component that runs it (`ui/`, a Feature's `components/`, `layouts/`, `app/`). Services expose operations; a model stays plain TypeScript.",
  valid: [
    "const update = (model, message) => model",
    "const command = Command.make(effect)",
    "const service = Service.of({ run })",
  ],
  invalid: [
    'class Submit extends Command.Service<Submit>()("Submit", { run }) {}',
    "const Submit = Command.Service",
  ],
  outOfScope: [
    component,
    `${root}src/features/borrow/supply/components/form.ts`,
    `${root}src/layouts/compact/shell.ts`,
    `${root}src/app/root.ts`,
    `${root}src/ui/parts/amount-input.ts`,
    testFile,
  ],
});

tester.run(
  "command-service-in-component-files outside components",
  plugin.rules["command-service-in-component-files"],
  {
    valid: [],
    invalid: [
      service,
      `${root}src/queries/yields/yields.ts`,
      `${root}src/domain/earn/yield.ts`,
      `${root}src/shared/lib/format.ts`,
    ].map((filename) => ({
      code: "const Submit = Command.Service",
      filename,
      errors: 1,
    })),
  }
);

run("effect-ui-import-scope", {
  filename: service,
  message:
    "Only the Design System, Feature components, Layouts, the root, services/navigation (Route and Router only), queries (Query only) and a Feature's index.ts (Component only, for shared keys) import effect/ui.",
  valid: [
    'import { Effect } from "effect"',
    'import * as AsyncResult from "effect/reactivity/AsyncResult"',
    'import { HttpClient } from "effect/unstable/http"',
    'const specifier = "effect/ui"',
  ],
  invalid: [
    'import { Component } from "effect/ui"',
    'import type { View } from "effect/ui"',
    'import { Html } from "effect/ui/html"',
    'import { Dialog } from "effect/ui/kit"',
    'export { Route } from "effect/ui"',
  ],
  outOfScope: [
    component,
    `${root}src/ui/parts/button.ts`,
    `${root}src/layouts/compact/shell.ts`,
    `${root}src/app/element/yield-widget-element.ts`,
    testFile,
  ],
});

tester.run(
  "effect-ui-import-scope in services/navigation",
  plugin.rules["effect-ui-import-scope"],
  {
    valid: [
      'import { Route, Router } from "effect/ui"',
      'import type { Route } from "effect/ui"',
      'import { Route as WidgetRoute } from "effect/ui"',
    ].map((code) => ({
      code,
      filename: `${root}src/services/navigation/routes.ts`,
    })),
    invalid: [
      'import { Component } from "effect/ui"',
      'import { Route, Command } from "effect/ui"',
      'import * as Ui from "effect/ui"',
      'import { Html } from "effect/ui/html"',
    ].map((code) => ({
      code,
      filename: `${root}src/services/navigation/routes.ts`,
      errors: 1,
    })),
  }
);

tester.run(
  "effect-ui-import-scope in queries",
  plugin.rules["effect-ui-import-scope"],
  {
    valid: ['import { Query } from "effect/ui"'].map((code) => ({
      code,
      filename: `${root}src/queries/widget-health/widget-health.ts`,
    })),
    invalid: [
      'import { Component } from "effect/ui"',
      'import { Query, Route } from "effect/ui"',
      'import { Html } from "effect/ui/html"',
    ].map((code) => ({
      code,
      filename: `${root}src/queries/widget-health/widget-health.ts`,
      errors: 1,
    })),
  }
);

tester.run(
  "effect-ui-import-scope in a Feature's index.ts",
  plugin.rules["effect-ui-import-scope"],
  {
    valid: [
      {
        code: 'import { Component } from "effect/ui"',
        filename: `${root}src/features/earn/index.ts`,
      },
    ],
    invalid: [
      {
        code: 'import { Component, Command } from "effect/ui"',
        filename: `${root}src/features/earn/index.ts`,
        errors: 1,
      },
      {
        code: 'import { Component } from "effect/ui"',
        filename: `${root}src/features/earn/views.ts`,
        errors: 1,
      },
    ],
  }
);

tester.run(
  "effect-ui-import-scope in Feature models",
  plugin.rules["effect-ui-import-scope"],
  {
    valid: [],
    invalid: [
      {
        code: 'import { Component } from "effect/ui"',
        filename: model,
        errors: 1,
      },
    ],
  }
);

run("no-unsupported-kit-part", {
  filename: `${root}src/ui/parts/select.ts`,
  message:
    "Menu, a Combobox with its input in the popup, and NumberField wheel scrubbing do not work inside the widget's shadow root (spec §6). Use Select, Popover or a Combobox with its input in the trigger.",
  valid: [
    'import { Select, Popover, Combobox, NumberField } from "effect/ui/kit"',
    "Combobox(h, { items, inputInPopup: false })",
    "NumberField(h, { value, allowWheelScrub: false })",
    'import { Menu } from "./menu"',
    "const options = { inputInPopup }",
  ],
  invalid: [
    'import { Menu } from "effect/ui/kit"',
    'import { MenuTrigger } from "effect/ui/kit"',
    'import { Menu as KitMenu } from "effect/ui/kit"',
    "Combobox(h, { items, inputInPopup: true })",
    "Combobox(h, { items, inputInPopup: open })",
    "NumberField(h, { value, allowWheelScrub: true })",
  ],
  outOfScope: [testFile],
});

run("schema-json-form", {
  filename: component,
  message:
    "A declared Schema needs a JSON form, which Effect UI's DevTools encode values to: give it a `toCodecJson` annotation, use a Schema of its data, or `held`/`opaque` from `shared/effect/held-schema.ts`.",
  valid: [
    "Schema.declare(isService, { expected: 'a service', toCodecJson: () => link })",
    "Schema.instanceOf(Prices, { toCodecJson })",
    'opaque("Translator", isTranslator)',
    'held("EarnYield", isYield, Schema.toType(EarnYieldWithProvider))',
    "Schema.String.pipe(Schema.refine(isHex))",
  ],
  invalid: [
    "Schema.declare(isService)",
    "Schema.declare(isService, { expected: 'a service' })",
    "Schema.instanceOf(Prices)",
    "Schema.instanceOf(Prices, annotations)",
    "Schema.NullOr(Schema.instanceOf(WalletScopeKey))",
  ],
  outOfScope: [
    testFile,
    `${root}src/generated/api/yield-schema.ts`,
    `${root}scripts/perf/compare.ts`,
  ],
});

tester.run(
  "schema-json-form in the playground",
  plugin.rules["schema-json-form"],
  {
    valid: [],
    invalid: [
      {
        code: "Schema.declare(isWallet)",
        filename: `${root}playground/playground.ts`,
        errors: 1,
      },
    ],
  }
);
