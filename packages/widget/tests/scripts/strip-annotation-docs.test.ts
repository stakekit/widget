import { API } from "typescript/sync";
import { expect, it } from "vitest";

import { stripAnnotationDocs } from "../../scripts/generated-api/strip-annotation-docs.ts";

const strip = (source: string) => {
  using api = new API();
  return stripAnnotationDocs(api, source);
};

it("drops an annotation that only documents, and keeps the checks around it", () => {
  expect(
    strip(
      'const A = Schema.Number.annotate({ description: "Day", examples: [1] }).check(Schema.isFinite().annotate({ expected: "a finite number" }));'
    )
  ).toBe(
    'const A = Schema.Number.check(Schema.isFinite().annotate({ expected: "a finite number" }));'
  );
});

it("keeps the identifier decode failures name, also around nested schemas", () => {
  expect(
    strip(
      'const A = Schema.Struct({ b: Schema.String.annotate({ description: "B" }) }).annotate({ description: "A", identifier: "A" });'
    )
  ).toBe(
    'const A = Schema.Struct({ b: Schema.String }).annotate({ identifier: "A" });'
  );
});

it("keeps an API field called description", () => {
  const source =
    "const A = Schema.Struct({ description: Schema.String, examples: Schema.String });";
  expect(strip(source)).toBe(source);
});
