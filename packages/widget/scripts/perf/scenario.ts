/**
 * The API both widgets run against in `perf:compare`: the journeys' MSW
 * fixtures (`tests/mocks`), with the token lists, balances and prices of a
 * wallet holding the picker's 500 tokens on Ethereum. Loaded through Vite
 * (`compare.ts`), so the API URLs resolve as the builds resolved them.
 */
import BigNumber from "bignumber.js";
import { delay, HttpResponse, http } from "msw";

import { formatUsd } from "../../src/shared/lib/number-format.ts";
import {
  yieldApiActionDtoFixture,
  yieldApiTransactionDtoFixture,
} from "../../tests/fixtures/index.ts";
import type { TokenDto } from "../../tests/generated/legacy-api-types.ts";
import { legacyApiRoute, yieldApiRoute } from "../../tests/mocks/api-routes.ts";
import { mockDelay } from "../../tests/mocks/delay.ts";
import { getHandlers } from "../../tests/mocks/handlers.ts";

/** The default fixtures' Yield, which every token is available in. */
const yieldId = "ethereum-eth-native-staking";

/** Tokens in the picker, the native token first. */
const pickerTokenCount = 500;

/** What the picker filter types: matches `PERF42` and `PERF420`–`PERF429`. */
export const pickerFilter = "PERF42";
export const pickerFilterMatches = 11;

/** ETH's price in USD; every other token is worth 1 USD. */
const ethPrice = 2000;

/** The USD value Earn's amount field shows for `amount` ETH. */
export const usdOfEth = (amount: string) =>
  formatUsd(new BigNumber(amount).times(ethPrice), "en");

/** ETH first, then ERC-20 tokens `PERF1`–`PERF499`. */
const tokens: ReadonlyArray<TokenDto> = [
  {
    name: "Ethereum",
    symbol: "ETH",
    decimals: 18,
    network: "ethereum",
    coinGeckoId: "ethereum",
    logoURI: "https://assets.stakek.it/tokens/eth.svg",
  },
  ...Array.from({ length: pickerTokenCount - 1 }, (_, offset): TokenDto => ({
    name: `Perf Token ${offset + 1}`,
    symbol: `PERF${offset + 1}`,
    decimals: 18,
    network: "ethereum",
    address: `0x${(offset + 1).toString(16).padStart(40, "0")}`,
    logoURI: `https://assets.stakek.it/tokens/perf-${offset + 1}.svg`,
  })),
];

const listed = tokens.map((token) => ({ token, availableYields: [yieldId] }));

/** The wallet's balance of each token: 10 ETH, 1 of every other token. */
const balances = listed.map((entry) => ({
  ...entry,
  amount: entry.token.address === undefined ? "10" : "1",
}));

/** The stake transaction the wallet signs, and its estimated fee. */
const stakeTransaction = {
  network: "ethereum",
  type: "STAKE",
  unsignedTransaction: JSON.stringify({
    from: "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7",
    gasLimit: "56572",
    value: "1000000000000000000",
    to: "0x00000000219ab540356cbb839cbe05303d7705fa",
    data: "0x",
    nonce: 1,
    type: 2,
    maxFeePerGas: "50000000000",
    maxPriorityFeePerGas: "0",
    chainId: 1,
  }),
  gasEstimate: JSON.stringify({
    amount: "0.0028286",
    gasLimit: "56572",
    token: listed[0]?.token,
  }),
} as const;

const scenarioHandlers = [
  http.get(legacyApiRoute("/v1/tokens"), async () => {
    await mockDelay();
    return HttpResponse.json(listed);
  }),
  http.get(yieldApiRoute("/v1/tokens"), async ({ request }) => {
    await mockDelay();
    const url = new URL(request.url);
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const limit = Number(url.searchParams.get("limit") ?? 100);
    return HttpResponse.json({
      items: listed.slice(offset, offset + limit),
      total: listed.length,
      limit,
      offset,
    });
  }),
  http.get(
    legacyApiRoute("/v2/networks/:network/addresses/:address/tokens"),
    async () => {
      await mockDelay();
      return HttpResponse.json(balances);
    }
  ),
  http.post(legacyApiRoute("/v1/tokens/balances"), async () => {
    await mockDelay();
    return HttpResponse.json(balances);
  }),
  // Prices are keyed `${network}-${address}`: ETH at 2,000 USD, every other
  // token at 1 USD.
  http.post(legacyApiRoute("/v1/tokens/prices"), async ({ request }) => {
    await mockDelay();
    const body = (await request.json()) as {
      readonly tokenList?: ReadonlyArray<TokenDto>;
    };
    return HttpResponse.json(
      Object.fromEntries(
        (body.tokenList ?? []).map((token) => [
          `${token.network}-${token.address?.toLowerCase() ?? ""}`,
          { price: token.address === undefined ? ethPrice : 1, price_24_h: 0 },
        ])
      )
    );
  }),
  // Every stake: one transaction, broadcast from the hash the wallet
  // returns and confirmed on the first status read.
  http.post(yieldApiRoute("/v1/actions/enter"), async ({ request }) => {
    await mockDelay();
    const body = (await request.json()) as {
      readonly address: string;
      readonly arguments?: { readonly amount?: string };
    };
    return HttpResponse.json(
      yieldApiActionDtoFixture({
        yieldId,
        type: "STAKE",
        address: body.address,
        amount: body.arguments?.amount ?? null,
        transactions: [
          yieldApiTransactionDtoFixture({
            ...stakeTransaction,
            status: "CREATED",
          }),
        ],
      })
    );
  }),
  http.put(
    yieldApiRoute("/v1/transactions/:transactionId/submit-hash"),
    async ({ params, request }) => {
      await mockDelay();
      const { hash } = (await request.json()) as { readonly hash: string };
      return HttpResponse.json(
        yieldApiTransactionDtoFixture({
          ...stakeTransaction,
          id: String(params.transactionId),
          hash,
          status: "BROADCASTED",
        })
      );
    }
  ),
  http.get(
    yieldApiRoute("/v1/transactions/:transactionId"),
    async ({ params }) => {
      await mockDelay();
      return HttpResponse.json(
        yieldApiTransactionDtoFixture({
          ...stakeTransaction,
          id: String(params.transactionId),
          hash: `0x${"1".padStart(64, "0")}`,
          explorerUrl: "https://etherscan.io/tx/0x1",
          status: "CONFIRMED",
        })
      );
    }
  ),
];

/** Extra milliseconds on top of the fixtures' own delay, never on assets. */
export const apiLatency = { standard: 150, supplementalRwa: 1200 } as const;

// Fall through after the delay so both profiles serve identical responses.
const delayedApi = async ({ request }: { request: Request }) => {
  const { pathname, searchParams } = new URL(request.url);
  const supplemental =
    pathname === "/v1/tokens" &&
    !searchParams.has("enter") &&
    searchParams.get("yieldTypes") === "real_world_asset";
  await delay(supplemental ? apiLatency.supplementalRwa : apiLatency.standard);
};

/** The scenario first, then the journeys' fixtures and their catch-all. */
export const getPerfHandlers = (appOrigin: () => string) => [
  ...scenarioHandlers,
  ...getHandlers(appOrigin),
];

export const getDelayedPerfHandlers = (appOrigin: () => string) => [
  http.all(legacyApiRoute("/*"), delayedApi),
  http.all(yieldApiRoute("/*"), delayedApi),
  ...getPerfHandlers(appOrigin),
];
