/**
 * Compiles the fixtures in `template-types/` with the Angular compiler under
 * strict templates: the directive's inputs, outputs and methods are typed
 * from the widget's contract, so a host's wrong binding fails its build.
 */
import { fileURLToPath } from "node:url";

import { performCompilation, readConfiguration } from "@angular/compiler-cli";
import { describe, expect, it } from "vitest";

const fixture = (name: string) =>
  fileURLToPath(new URL(`template-types/${name}`, import.meta.url));

const compile = (file: string) => {
  const config = readConfiguration(fixture("tsconfig.json"));
  const { diagnostics } = performCompilation({
    rootNames: [fixture(file)],
    options: config.options,
  });
  return diagnostics.map((diagnostic) => {
    const text = diagnostic.messageText;
    return typeof text === "string" ? text : text.messageText;
  });
};

describe("template type checking", () => {
  it("accepts a host binding the directive's inputs, outputs and methods", () => {
    expect(compile("valid.ts")).toEqual([]);
  });

  it("rejects each wrong binding", () => {
    const errors = compile("invalid.ts");
    expect(errors).toHaveLength(6);
    expect(errors).toEqual(
      expect.arrayContaining([
        "Type '\"sidebar\"' is not assignable to type 'SKLayout | undefined'.",
        "Type 'number' is not assignable to type 'string'.",
        "Required input 'apiKey' from directive YieldWidgetDirective must be specified.",
        expect.stringMatching(/^Can't bind to 'notAField'/),
        expect.stringMatching(
          /^Argument of type '\{ readonly selectedChainId: number;.*' is not assignable to parameter of type 'string'\.$/
        ),
        "Argument of type '\"faq\"' is not assignable to parameter of type 'YieldWidgetHelpType'.",
      ])
    );
  });
});
