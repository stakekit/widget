import plugin from "../../../scripts/oxlint/effect-plugin.ts";
import { root, ruleRunner } from "./rule-tester.ts";

const source = `${root}src/features/earn/components/page.ts`;
const test = `${root}tests/features/earn/page.test.ts`;
const generated = `${root}src/generated/api/yield.ts`;

const run = ruleRunner(plugin.rules);

run("no-direct-effect-runtime-execution", {
  filename: source,
  message:
    "Only app/element runs the root. Components run Effects through Commands and Subscriptions; services compose them into Layers.",
  valid: [
    "runWalletEffect(program)",
    "BrowserHost.mountEffect(root, container)",
    "FiberSet.makeRuntimePromise()",
    "const run = Effect.runPromise",
  ],
  invalid: [
    "Effect.runPromise(program)",
    "Effect.runPromiseWith(context)(program)",
    "Effect.runFork(program)",
    "Effect.runSync(program)",
    "Effect.runCallback(program)",
  ],
  outOfScope: [
    generated,
    test,
    `${root}src/app/element/yield-widget-element.ts`,
  ],
});

run("no-literal-effect-failure", {
  filename: source,
  message: "Pass a tagged domain error to Effect.fail.",
  valid: [
    'Effect.fail(new AppError({ message: "boom" }))',
    "Effect.fail(error)",
    'Effect.fail({ _tag: "AppError", message: "boom" })',
  ],
  invalid: [
    'Effect.fail("boom")',
    "Effect.fail(42)",
    "Effect.fail(false)",
    "Effect.fail(null)",
    "Effect.fail(undefined)",
    "Effect.fail(`failed: ${reason}`)",
    'Effect.fail({ message: "boom" })',
    'Effect.fail(["boom"])',
  ],
  outOfScope: [generated, test],
});

run("no-native-date", {
  filename: source,
  message:
    "Use Effect DateTime at application boundaries instead of native Date.",
  valid: [
    "const now = yield* DateTime.now",
    "const timestamp: DateTime.Utc = DateTime.makeUnsafe(input)",
    "const date = DateTime.toEpochMillis(timestamp)",
    "const schema = Schema.DateTimeUtcFromString",
    "const fields = { Date: 1 }",
  ],
  invalid: [
    "const now = new Date()",
    "const timestamp: Date = input",
    "const parsed = Date.parse(input)",
    "const parsed = window.Date.parse(input)",
    "const parsed = globalThis.Date.parse(input)",
    "const value = DateTime.toDate(timestamp)",
    "const value = DateTime.toDateUtc(timestamp)",
    "const schema = Schema.DateFromString",
    "const schema = Schema.DateTimeUtcFromDate",
  ],
  outOfScope: [generated],
});

run("no-native-effect-failure", {
  filename: source,
  message: "Map expected Effect failures to a tagged domain error.",
  valid: [
    'Effect.fail(new AppError({ message: "boom" }))',
    "Effect.tryPromise({ try: load, catch: cause => new AppError({ cause }) })",
    "Effect.mapError(cause => new AppError({ cause }))",
    'throw new Error("third-party callback contract")',
  ],
  invalid: [
    'Effect.fail(new Error("boom"))',
    'Effect.fail(TypeError("boom"))',
    'Effect.fail(new globalThis.RangeError("boom"))',
    'Effect.mapError(cause => new Error("boom", { cause }))',
    'Effect.try({ try: load, catch: cause => new Error("boom", { cause }) })',
    'Effect.tryPromise({ try: load, catch: (cause) => new TypeError("boom", { cause }) })',
  ],
  outOfScope: [generated, test],
});

run("no-run-effect-in-test", {
  filename: test,
  message:
    "Return Effect test programs from it.effect or it.live; run Effects directly only at documented non-Effect boundaries.",
  valid: [
    'it.effect("uses Effect", () => program)',
    'it.live("uses live services", () => program)',
    "const runWalletEffect = runtime.runPromise",
  ],
  invalid: [
    'it("runs an Effect", async () => await Effect.runPromise(program))',
    "const decode = () => Effect.runSync(program)",
    "const exit = Effect.runPromiseExit(program)",
    "const fiber = Effect.runFork(program)",
    "const cancel = Effect.runCallback(program)",
    "const run = Effect.runPromiseWith(context)",
  ],
  outOfScope: [source],
});

run("no-runtime-provide-service", {
  filename: source,
  message:
    "Resolve static Effect dependencies during Layer construction instead of locally re-providing a captured service while an operation runs.",
  valid: [
    "Layer.provide(WalletOperations.layer)",
    "const operations = yield* WalletOperations",
    "yield* operation",
  ],
  invalid: [
    "operation.pipe(Effect.provideService(WalletOperations, operations))",
    "Effect.provideService(operation, WalletOperations, operations)",
  ],
  outOfScope: [generated, test],
});

run("no-throw-in-effect-generator", {
  filename: source,
  message: "Use yield* for expected failures or Effect.die for defects.",
  valid: [
    'Effect.gen(function* () { yield* new AppError({ message: "boom" }) })',
    'Effect.fn("program")(function* () { yield* Effect.die("boom") })',
    'Effect.gen(function* () { yield* Effect.try({ try: () => { throw new AppError({ message: "boom" }) }, catch: cause => new AppError({ cause }) }) })',
    'const plain = () => { throw new AppError({ message: "boom" }) }',
    'const generator = function* () { throw new AppError({ message: "boom" }) }',
  ],
  invalid: [
    'Effect.gen(function* () { throw new AppError({ message: "boom" }) })',
    'Effect.fn("program")(function* () { if (bad) throw new AppError({ message: "boom" }) })',
  ],
  outOfScope: [generated, test],
});

run("no-unknown-async-result-failure", {
  filename: source,
  message:
    "Use a tagged domain error in the AsyncResult failure channel instead of unknown.",
  valid: [
    "const x: AsyncResult.AsyncResult<string, ApiReadFailure> = null as never",
    "const x: AsyncResult.AsyncResult<string, never> = null as never",
  ],
  invalid: [
    "const x: AsyncResult.AsyncResult<string, unknown> = null as never",
  ],
  outOfScope: [generated, test],
});

run("no-unknown-effect-failure", {
  filename: source,
  message:
    "Use a tagged domain error in the Effect failure channel instead of unknown.",
  valid: [
    "const x: Effect.Effect<string, ApiReadFailure> = null as never",
    "const x: Effect.Effect<string, ApiReadFailure, Scope.Scope> = null as never",
    "function f(): Effect.fn.Return<void, WidgetNavigationError, never> { return undefined as never }",
    "const x: Effect.Effect<string> = null as never",
  ],
  invalid: [
    "const x: Effect.Effect<string, unknown> = null as never",
    "const x: Effect.Effect<string, unknown, never> = null as never",
    "function f(): Effect.fn.Return<void, unknown, never> { return undefined as never }",
    "const claimAfter = (operation: () => Effect.Effect<boolean, unknown, never>) => operation",
  ],
  outOfScope: [generated, test],
});

run("no-unsafe-date-time", {
  filename: source,
  message:
    "Use Effect Clock or DateTime.now; unsafe wall-clock access is reserved for the synchronous WalletConnect adapter.",
  valid: [
    "const now = yield* DateTime.now",
    "const now = yield* Clock.currentTimeMillis",
    "const elapsed = DateTime.distance(start, end)",
  ],
  invalid: [
    "const now = DateTime.nowUnsafe()",
    "const expired = DateTime.isPastUnsafe(timestamp)",
    "const scheduled = DateTime.isFutureUnsafe(timestamp)",
  ],
  outOfScope: [generated],
});
