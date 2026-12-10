import { readFile } from "node:fs/promises";
import { join } from "node:path";

import ts from "typescript";
import { describe, expect, expectTypeOf, it } from "vitest";

import { packageRoot } from "../../scripts/paths.ts";
import type {
  SKBorrowExternalProviders,
  SKBorrowWallet,
  SKExternalProviders,
  SKWallet,
  YieldWidgetConfiguration,
} from "../../src/index.ts";

const provider = {
  sendTransaction: async () => ({ type: "success", txHash: "0xhash" }) as const,
  signMessage: async () =>
    ({ type: "success", signature: "0xsignature" }) as const,
  switchChain: async () => {},
};
const borrow = {
  sendBorrowTransaction: async () =>
    ({ type: "success", txHash: "0xhash" }) as const,
  signTypedData: async () =>
    ({ type: "success", signature: "0xsignature" }) as const,
};

describe("public external providers", () => {
  it("accepts an inline provider that also signs Zama permits", () => {
    const signZamaPermit = async () =>
      ({ type: "success", signature: "0xsignature" }) as const;
    const externalProvider = {
      currentAddress: "0x1",
      type: "generic",
    } as const;

    // Spread members escape excess-property checks; the Zama callback must not.
    expectTypeOf({
      apiKey: "key",
      externalProviders: {
        ...externalProvider,
        provider: { ...provider, signZamaPermit },
      },
    } satisfies YieldWidgetConfiguration).toMatchTypeOf<YieldWidgetConfiguration>();
    expectTypeOf({
      apiKey: "key",
      borrowEnabled: true,
      externalProviders: {
        ...externalProvider,
        provider: { ...provider, ...borrow, signZamaPermit },
      },
    } satisfies YieldWidgetConfiguration).toMatchTypeOf<YieldWidgetConfiguration>();
  });

  it("takes a Borrow wallet only with both Borrow callbacks", () => {
    expectTypeOf({
      ...provider,
      ...borrow,
    }).toMatchTypeOf<SKBorrowExternalProviders["provider"]>();
    expectTypeOf({
      ...provider,
      sendBorrowTransaction: borrow.sendBorrowTransaction,
    }).not.toMatchTypeOf<SKBorrowWallet>();
  });

  it("keeps wallet callbacks Promise-based, with object results", () => {
    expectTypeOf<SKWallet["signMessage"]>().returns.toEqualTypeOf<
      Promise<
        | { type: "success"; signature: string }
        | { type: "cancelled" }
        | { type: "error"; error: string }
      >
    >();
    expectTypeOf<SKWallet["switchChain"]>().returns.toEqualTypeOf<
      Promise<void>
    >();
    expectTypeOf<SKWallet["sendTransaction"]>().returns.toEqualTypeOf<
      Promise<
        | { type: "success"; txHash: string }
        | { type: "cancelled" }
        | { type: "error"; error: string; txHash?: string }
      >
    >();
  });
});

describe("removed public surface", () => {
  it("does not expose implementation-shaped Host Configuration", () => {
    expectTypeOf<
      Extract<keyof YieldWidgetConfiguration, "mapWalletListFn" | "wagmi">
    >().toEqualTypeOf<never>();
  });

  it("does not expose settings and callbacks the Widget never reads", () => {
    expectTypeOf<
      Extract<keyof YieldWidgetConfiguration, "tokensForEnabledYieldsOnly">
    >().toEqualTypeOf<never>();
    expectTypeOf<
      Extract<
        keyof SKExternalProviders | keyof SKBorrowExternalProviders,
        "supportsBorrow"
      >
    >().toEqualTypeOf<never>();
    expectTypeOf<
      Extract<keyof SKWallet | keyof SKBorrowWallet, "getTransactionReceipt">
    >().toEqualTypeOf<never>();
  });
});

// Hosts compile against these names; removing one is a breaking change.
const publishedRootExports = [
  "ActionMeta",
  "BittensorTx",
  "DefineYieldWidget",
  "EvmChainIds",
  "EvmTx",
  "MiscChainIds",
  "SKActionArguments",
  "SKActionType",
  "SKAppearance",
  "SKBorrowExternalProviders",
  "SKBorrowMarketsScope",
  "SKBorrowSignatureResult",
  "SKBorrowTx",
  "SKBorrowTxMeta",
  "SKBorrowTxResult",
  "SKBorrowWallet",
  "SKColorRole",
  "SKCustomTranslations",
  "SKEip712TypedData",
  "SKExternalProviders",
  "SKHostVariant",
  "SKLanguage",
  "SKLayout",
  "SKNetwork",
  "SKPreferredTokenYieldsPerNetwork",
  "SKSignMessageResult",
  "SKToken",
  "SKTrackEvent",
  "SKTrackPage",
  "SKTransactionResult",
  "SKTransactionType",
  "SKTranslationTree",
  "SKTx",
  "SKTxMeta",
  "SKWallet",
  "SKWalletPolicy",
  "SKYieldProviderOrder",
  "SKZamaPermitMeta",
  "SKZamaPermitResult",
  "SolanaTx",
  "SubstrateChainIds",
  "SupportedSKChainIds",
  "TonTx",
  "TronTx",
  "YieldCategory",
  "YieldProviderId",
  "YieldWidgetConfiguration",
  "YieldWidgetConfigurationIssue",
  "YieldWidgetElement",
  "YieldWidgetElementConstructor",
  "YieldWidgetEventDetails",
  "YieldWidgetEventMap",
  "YieldWidgetEventNames",
  "YieldWidgetHelpType",
  "YieldWidgetProperty",
  "defineYieldWidget",
  "yieldWidgetEvents",
  "yieldWidgetProperties",
];

/** The names `src/index.ts` exports, and whether any is a wildcard. */
const rootExports = async () => {
  const path = join(packageRoot, "src", "index.ts");
  const source = ts.createSourceFile(
    path,
    await readFile(path, "utf8"),
    ts.ScriptTarget.ESNext,
    true
  );
  const names = new Set<string>();
  let wildcard = false;
  for (const statement of source.statements) {
    if (ts.isExportDeclaration(statement)) {
      const clause = statement.exportClause;
      if (clause === undefined) wildcard = true;
      else if (ts.isNamedExports(clause)) {
        for (const element of clause.elements) names.add(element.name.text);
      } else wildcard = true;
    } else if (
      (ts.isVariableStatement(statement) ||
        ts.isTypeAliasDeclaration(statement)) &&
      statement.modifiers?.some(
        (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword
      )
    ) {
      if (ts.isTypeAliasDeclaration(statement)) names.add(statement.name.text);
      else {
        for (const declaration of statement.declarationList.declarations) {
          names.add(declaration.name.getText(source));
        }
      }
    }
  }
  return { names: [...names].sort(), wildcard };
};

describe("root entry", () => {
  it("exports every published name explicitly", async () => {
    const { names, wildcard } = await rootExports();

    expect(names).toStrictEqual([...publishedRootExports].sort());
    expect(wildcard).toBe(false);
  });
});
