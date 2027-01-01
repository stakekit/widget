import { describe, expect, it } from "vitest";

import { addWrapActionTypes } from "../../scripts/generated-api/wrap-action-types.ts";

const makeDocument = (actionTypes: ReadonlyArray<string>) => ({
  components: {
    schemas: {
      ActionDto: {
        properties: { type: { enum: [...actionTypes], type: "string" } },
      },
      PendingActionDto: {
        properties: { type: { enum: [...actionTypes], type: "string" } },
      },
      TransactionType: { enum: ["MERGE", "WRAP", "CANCEL_PENDING"] },
    },
  },
});

describe("addWrapActionTypes", () => {
  it("adds the types to every action type enum that lacks them", () => {
    const document = makeDocument(["MERGE", "STAKE"]);

    addWrapActionTypes(document);

    expect(document).toEqual(
      makeDocument(["MERGE", "STAKE", "WRAP", "UNWRAP"])
    );
  });

  it("leaves a spec that has the types as it is", () => {
    const document = makeDocument(["WRAP", "UNWRAP", "STAKE"]);

    addWrapActionTypes(document);

    expect(document).toEqual(makeDocument(["WRAP", "UNWRAP", "STAKE"]));
  });

  it("fails when the spec no longer lists the action types on ActionDto", () => {
    expect(() =>
      addWrapActionTypes({
        components: { schemas: { ActionDto: { properties: {} } } },
      })
    ).toThrow("ActionDto.type");
  });
});
