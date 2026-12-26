import { Effect, Layer, Ref } from "effect";

import {
  makeWidgetNavigation,
  WidgetNavigation,
  type WidgetNavigationCommand,
} from "../../../src/services/navigation/widget-navigation";

export type TestNavigationOptions = Readonly<{
  readonly execute?: WidgetNavigation["Service"]["execute"];
  /** Stays on every page unless given. */
  readonly untilOff?: WidgetNavigation["Service"]["untilOff"];
}>;

export const makeTestNavigation = Effect.fn("makeTestNavigation")(function* (
  options: TestNavigationOptions = {}
) {
  const commands = yield* Ref.make<ReadonlyArray<WidgetNavigationCommand>>([]);
  const execute = Effect.fn("makeTestNavigation.execute")(function* (
    command: WidgetNavigationCommand
  ) {
    yield* Ref.update(commands, (current) => [...current, command]);
    if (options.execute) {
      yield* options.execute(command);
    }
  });
  const service = {
    ...makeWidgetNavigation({
      back: (navigationOptions) =>
        execute({ ...navigationOptions, _tag: "Back" }),
      push: (to, navigationOptions) =>
        execute({ ...navigationOptions, _tag: "Push", to }),
      replace: (to, navigationOptions) =>
        execute({ ...navigationOptions, _tag: "Replace", to }),
    }),
    untilOff: options.untilOff ?? (() => Effect.never),
  } satisfies WidgetNavigation["Service"];

  return {
    clear: Ref.set(commands, []),
    commands: Ref.get(commands),
    layer: Layer.succeed(WidgetNavigation, service),
    service,
  } as const;
});
