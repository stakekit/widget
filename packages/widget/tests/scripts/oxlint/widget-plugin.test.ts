import plugin from "../../../scripts/oxlint/widget-plugin.ts";
import { root, ruleRunner } from "./rule-tester.ts";

const source = `${root}src/features/earn/model/page.ts`;
const component = `${root}src/features/earn/components/page.ts`;
const testFile = `${root}tests/features/earn/page.test.ts`;
const generated = `${root}src/generated/api/yield.ts`;

const run = ruleRunner(plugin.rules);

run("no-local-storage", {
  filename: source,
  message: "Use the persistence service instead of localStorage.",
  valid: [
    "persistence.get(key)",
    'const order = ["localStorage"]',
    "const storage = injectedStorage",
  ],
  invalid: [
    "localStorage.getItem(key)",
    "window.localStorage.setItem(key, value)",
    "globalThis.localStorage.removeItem(key)",
    'window["localStorage"].clear()',
    "localStorage[key]",
    "const storage = window.localStorage",
  ],
  outOfScope: [
    { code: "localStorage.getItem(key)", filename: testFile },
    { code: "localStorage.getItem(key)", filename: generated },
  ],
});

run("no-direct-bignumber-construction", {
  filename: source,
  message:
    "Construct exact decimals with finance-owned constructors instead of new BigNumber.",
  valid: [
    'const amount = exactDecimal("1.5")',
    "const zero = exactZero()",
    "type Amount = BigNumber",
  ],
  invalid: [
    'const amount = new BigNumber("1.5")',
    "const zero = new BigNumber(0)",
    'const amount = BigNumber("1.5")',
  ],
  outOfScope: [
    {
      code: 'const amount = new BigNumber("1.5")',
      filename: `${root}src/domain/finance/exact-decimal.ts`,
    },
    { code: 'const amount = new BigNumber("1.5")', filename: testFile },
  ],
});

run("no-direct-date-format", {
  filename: testFile,
  message:
    "Format dates for display with formatDateTime from shared/lib/date, which requires an explicit time zone.",
  valid: [
    "const label = formatDateTime(value, { locale, timeZone })",
    "const wire = DateTime.formatIso(value)",
    "const parts = DateTime.toParts(value)",
  ],
  invalid: [
    "const label = DateTime.format(value, { locale })",
    "const label = DateTime.formatLocal(value, { locale })",
    "const label = DateTime.formatUtc(value, { locale })",
    "const label = DateTime.formatIntl(value, formatter)",
    "const formatter = new Intl.DateTimeFormat(locale, options)",
    "const label = Intl.DateTimeFormat(locale).format(value)",
  ],
  outOfScope: [
    {
      code: "const label = DateTime.format(value, { locale })",
      filename: `${root}src/shared/lib/date.ts`,
    },
  ],
});

run("no-direct-number-format", {
  filename: component,
  message:
    "Format numbers for display with shared/lib/number-format, which takes the Widget language explicitly.",
  valid: [
    "const label = formatNumber(value, locale, 6)",
    "const label = formatUsd(value, locale)",
    "const label = formatPercent(ratio, locale)",
    "const wire = value.toFixed()",
    "const label = DateTime.format(value, { locale })",
  ],
  invalid: [
    "const label = value.toFormat()",
    "const label = exactDecimal(value).toFormat(2)",
    'const label = value.toFormat({ decimalSeparator: "," })',
    'const formatter = new Intl.NumberFormat("en-US", options)',
    "const label = Intl.NumberFormat(locale).format(value)",
  ],
  outOfScope: [
    {
      code: "const label = value.toFormat()",
      filename: `${root}src/shared/lib/number-format.ts`,
    },
    { code: "const label = value.toFormat()", filename: generated },
  ],
});

run("no-financial-finite-from-string", {
  filename: `${root}src/domain/borrow/catalog/market.ts`,
  message:
    "Decode financial fields with ExactDecimal or ExactBaseUnitAmount, not Schema.FiniteFromString.",
  valid: [
    "const amount = ExactDecimal",
    "const raw = ExactBaseUnitAmount",
    "const count = Schema.Number",
  ],
  invalid: ["const amount = Schema.FiniteFromString"],
  outOfScope: [
    {
      code: "const amount = Schema.FiniteFromString",
      filename: `${root}src/domain/settings/model.ts`,
    },
  ],
});

run("no-source-less-type-export", {
  filename: source,
  message:
    "Export local types at their definition and import external types from their defining module.",
  valid: [
    'export type { Model } from "./model"',
    'export { type Model } from "./model"',
    "export type Model = { readonly id: string }",
    "export type {}",
    "export { value }",
  ],
  invalid: [
    'import type { Model } from "./model"\nexport type { Model }',
    'import { type Model, value } from "./model"\nexport type { Model }',
    'import type { Model } from "./model"\nexport { type Model }',
  ],
  outOfScope: [
    {
      code: 'import type { Model } from "./model"\nexport type { Model }',
      filename: `${root}src/index.ts`,
    },
  ],
});

run("no-tonumber-outside-representation", {
  filename: source,
  message:
    "Convert exact values to number only in representation or chart adapters.",
  valid: [
    "const formatted = formatUsd(amount)",
    "const chart = item.tvl.toFixed()",
  ],
  invalid: [
    "const value = amount.toNumber()",
    "function ltv() { return totals.ltv.toNumber() }",
  ],
  outOfScope: [
    {
      code: "const value = amount.toNumber()",
      filename: `${root}src/shared/lib/formatters.ts`,
    },
    {
      code: "const value = amount.toNumber()",
      filename: `${root}src/domain/finance/exact.ts`,
    },
    { code: "const value = amount.toNumber()", filename: testFile },
  ],
});

run("no-unbranded-domain-identifier", {
  filename: `${root}src/domain/earn/yield.ts`,
  message:
    "Use a brand (`Schema.NonEmptyString.pipe(Schema.brand(...))`) or a literal union for identifier-like domain fields, not an unbranded string schema.",
  valid: [
    "const Model = Schema.Struct({ yieldId: YieldId })",
    "const Model = Schema.Struct({ address: TokenAddress, network: Network })",
    'const Model = Schema.Struct({ id: Schema.NonEmptyString.pipe(Schema.brand("ModelId")) })',
    "const Model = Schema.Struct({ ownerAddress: Schema.optional(WalletAddress) })",
    'const Model = Schema.Struct({ network: Schema.Literals(["ethereum", "solana"]) })',
    "const Model = Schema.Struct({ name: Schema.String, symbol: Schema.NonEmptyString })",
    "const Model = Schema.Struct({ description: Schema.optional(Schema.String) })",
    "const Model = Schema.Struct({ keyboard: Schema.String, identity: Schema.String })",
  ],
  invalid: [
    "const Model = Schema.Struct({ yieldId: Schema.String })",
    "const Model = Schema.Struct({ id: Schema.NonEmptyString })",
    "const Model = Schema.Struct({ address: Schema.String })",
    "const Model = Schema.Struct({ ownerAddress: Schema.NonEmptyString })",
    "const Model = Schema.Struct({ transactionHash: Schema.String })",
    "const Model = Schema.Struct({ hash: Schema.optional(Schema.String) })",
    "const Model = Schema.Struct({ network: Schema.String })",
    "const Model = Schema.Struct({ balanceKey: Schema.NullOr(Schema.String) })",
    'const Model = Schema.Struct({ "validatorAddress": Schema.optionalKey(Schema.NonEmptyString) })',
  ],
  outOfScope: [
    {
      code: "const Model = Schema.Struct({ yieldId: Schema.String })",
      filename: `${root}src/services/api/yield.ts`,
    },
  ],
});

const moduleInterface = `${root}src/features/earn/index.ts`;

for (const filename of [
  moduleInterface,
  `${root}src/domain/wallet/contract.ts`,
  `${root}src/ui/index.ts`,
  `${root}src/ui/composition.ts`,
]) {
  run("no-wildcard-module-interface-export", {
    filename,
    message: "Module interfaces must use explicit named exports.",
    valid: [
      'export { Model } from "./model"',
      'export type { Model } from "./model"',
      'export { type Model } from "./model"',
      "export const supportedNetworks = networks",
    ],
    invalid: [
      'export * from "./model"',
      'export * as Model from "./model"',
      'export type * from "./model"',
      'export type * as Model from "./model"',
    ],
    outOfScope: [
      {
        code: 'export * from "./model"',
        filename: `${root}src/features/earn/model/index.ts`,
      },
    ],
  });
}

run("no-barrel-file", {
  filename: source,
  message:
    "Barrel re-exports are reserved for Module interfaces; import from the defining module.",
  valid: [
    'export type { Model } from "./model"',
    'export { type Model, type Row } from "./model"',
    'export type * from "./model"',
    'export type * as Model from "./model"',
    "export { value }",
    "export const value = 1",
  ],
  invalid: [
    'export * from "./model"',
    'export * as Model from "./model"',
    'export { value } from "./model"',
    'export { type Model, value } from "./model"',
    'export { default } from "./model"',
  ],
  outOfScope: [
    moduleInterface,
    `${root}src/features/borrow/supply/views.ts`,
    `${root}src/domain/earn/contract.ts`,
    `${root}src/index.ts`,
    `${root}src/define.ts`,
    `${root}src/services/api/operations.ts`,
    `${root}src/queries/yields/index.ts`,
    `${root}src/ui/index.ts`,
    `${root}src/ui/composition.ts`,
    testFile,
  ].map((filename) => ({ code: 'export * from "./model"', filename })),
});

run("no-blanket-disable", {
  filename: testFile,
  message: "Suppress named rules and give the reason after `--`.",
  valid: [
    "// oxlint-disable-next-line widget/no-local-storage -- the host's storage contract\nx()",
    "/* oxlint-disable typescript/no-explicit-any, no-console -- generated shim */",
    "// eslint-disable-line no-console -- debug output",
    "// oxlint-enable",
    "// see the oxlint-disable docs",
    "// oxlint-disable-nextline",
  ],
  invalid: [
    "// oxlint-disable-next-line\nx()",
    "// oxlint-disable-next-line -- reason only\nx()",
    "// oxlint-disable-next-line no-console\nx()",
    "// oxlint-disable-next-line no-console --\nx()",
    "/* oxlint-disable */",
    "x() // oxlint-disable-line",
    "// eslint-disable no-console",
    "{/* eslint-disable-next-line */}",
    "// oxlint-disable-next-line no-console - single dash\nx()",
    "{/* oxlint-disable-next-line no-console */}",
  ],
  outOfScope: [{ code: "/* oxlint-disable */", filename: generated }],
});

run("no-module-mock-in-shared-test", {
  filename: testFile,
  message:
    "Node test files share workers, so a module mock leaks into later files. Inject the dependency through a Layer, or move the mock to a *.isolated.test.* file.",
  valid: [
    "const send = vi.fn()",
    'vi.spyOn(client, "request")',
    "const rpc = vi.hoisted(() => ({ send: vi.fn() }))",
    'mock("viem")',
  ],
  invalid: [
    'vi.mock("viem")',
    'vi.mock("viem", async (importOriginal) => ({ ...(await importOriginal()) }))',
    'vi.doMock("../../src/services/zama/encrypt-worker")',
  ],
  outOfScope: [
    `${root}tests/services/zama-service.isolated.test.ts`,
    `${root}tests/features/earn/page.browser.test.ts`,
    source,
  ],
});

run("no-api-above-browser-floor", {
  filename: source,
  message:
    "This API is newer than the browser floor (README: Safari 17, Chrome 114, Firefox 125); use an older equivalent.",
  valid: [
    "const sorted = values.toSorted()",
    "const last = values.at(-1)",
    "const owned = Object.hasOwn(record, key)",
    "const clone = structuredClone(value)",
    "const both = HashSet.union(left, right)",
    "const route = Route.union(routes)",
    "const pending = new Promise((resolve) => resolve())",
  ],
  invalid: [
    "const { promise, resolve } = Promise.withResolvers()",
    "const result = Promise.try(run)",
    "const byKey = Map.groupBy(items, key)",
    "const byKey = Object.groupBy(items, key)",
    "const items = await Array.fromAsync(source)",
    "const valid = URL.canParse(input)",
    "const url = URL.parse(input)",
    "const signal = AbortSignal.any(signals)",
    "const iterator = Iterator.from(source)",
    "const pattern = RegExp.escape(input)",
    "const subset = left.isSubsetOf(right)",
    "const superset = left.isSupersetOf(right)",
    "const disjoint = left.isDisjointFrom(right)",
    "const either = left.symmetricDifference(right)",
  ],
  outOfScope: [testFile, generated],
});
