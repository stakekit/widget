import { join } from "node:path";

import { SyntaxKind } from "typescript/ast";
import {
  isExportDeclaration,
  isNamedExports,
  isTypeAliasDeclaration,
  isVariableStatement,
} from "typescript/ast/is";
import { API } from "typescript/sync";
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
      layout: "dashboard",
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
        | { type: "pending"; externalId: string }
      >
    >();
  });

  it("opts a wallet into External Transaction Requests with a status lookup", () => {
    const getTransactionStatus = async (externalId: string) =>
      externalId === "missing"
        ? ({ status: "not_found" } as const)
        : ({
            status: "approved",
            approvals: { received: 2, required: 3 },
            url: "https://host.example/requests/1",
          } as const);

    expectTypeOf({
      ...provider,
      getTransactionStatus,
    }).toMatchTypeOf<SKWallet>();
    expectTypeOf({
      ...provider,
      ...borrow,
      getTransactionStatus,
    }).toMatchTypeOf<SKBorrowWallet>();
    expectTypeOf({
      ...provider,
      getTransactionStatus: async () => ({ status: "broadcast" }) as const,
    }).not.toMatchTypeOf<SKWallet>();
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
  "SKRawExternalProviders",
  "SKRawTransactionResult",
  "SKRawTx",
  "SKRawWallet",
  "SKSignMessageResult",
  "SKToken",
  "SKTrackEvent",
  "SKTrackPage",
  "SKTransactionResult",
  "SKTransactionStatus",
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
  "YieldWidgetEventMap",
  "YieldWidgetHelpType",
  "YieldWidgetUpdate",
  "defineYieldWidget",
];

/** The names `src/index.ts` exports, and whether any is a wildcard. */
const rootExports = () => {
  using api = new API();
  using lease = api.createSourceFileFromFile(
    join(packageRoot, "src", "index.ts")
  );
  const source = lease.sourceFile;
  const names = new Set<string>();
  let wildcard = false;
  for (const statement of source.statements) {
    if (isExportDeclaration(statement)) {
      const clause = statement.exportClause;
      if (clause === undefined) wildcard = true;
      else if (isNamedExports(clause)) {
        for (const element of clause.elements) names.add(element.name.text);
      } else wildcard = true;
    } else if (
      (isVariableStatement(statement) || isTypeAliasDeclaration(statement)) &&
      statement.modifiers?.some(
        (modifier) => modifier.kind === SyntaxKind.ExportKeyword
      )
    ) {
      if (isTypeAliasDeclaration(statement)) names.add(statement.name.text);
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
  it("exports every published name explicitly", () => {
    const { names, wildcard } = rootExports();

    expect(names).toStrictEqual([...publishedRootExports].sort());
    expect(wildcard).toBe(false);
  });
});
