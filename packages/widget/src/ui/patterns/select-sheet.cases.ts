import { Layer, Record, Schema } from "effect";
import { UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";
import { Case } from "effect/ui/testing";

import { networkLogo, tokenLogo } from "../case-images.ts";
import {
  Avatar,
  Button,
  PickerTrigger,
  Select,
  SelectSheet,
  Stack,
  Text,
} from "../index.ts";
import { makeOverlayStack, OverlayStack } from "../overlays/overlay-stack.ts";
import type { SelectSheetOption, SelectSheetOptions } from "./select-sheet.ts";

/** What a select sheet's caller does in a Case, as a Feature would. */
const SheetCaseMessage = UiSchema.TaggedEnum({
  ChangedOpen: { open: Schema.Boolean },
  ChangedQuery: { query: Schema.String },
  /** A choice of one: kept, and the sheet closes. */
  Chose: { id: Schema.String },
  /** A choice of one that keeps the sheet open, such as a network's. */
  ChoseAndStayed: { id: Schema.String },
  /** A choice of several: toggled, and the sheet stays open. */
  Toggled: { id: Schema.String },
  ChangedSort: { sort: Schema.Literals(["recommended", "rate"]) },
  ChangedSortOpen: { open: Schema.Boolean },
  ChangedSuspended: { suspended: Schema.Boolean },
  Pressed: { action: Schema.String },
});

type SheetCaseMessage = typeof SheetCaseMessage.Type;

const SheetCaseModel = Schema.Struct({
  open: Schema.Boolean,
  query: Schema.String,
  selected: Schema.Array(Schema.String),
  sort: Schema.Literals(["recommended", "rate"]),
  sortOpen: Schema.Boolean,
  suspended: Schema.Boolean,
  /** The choices and presses so far, in order. */
  log: Schema.Array(Schema.String),
});

type SheetCaseState = typeof SheetCaseModel.Type;
type H = Html.H<SheetCaseMessage>;

type SheetSample = Readonly<{
  open?: boolean;
  selected?: ReadonlyArray<string>;
  view: (h: H, state: SheetCaseState) => View.Content<SheetCaseMessage>;
}>;

const logged = (state: SheetCaseState, entry: string) => [...state.log, entry];

/**
 * The Cases of `SelectSheet`: one Case per sample, each in a caller that
 * keeps the sheet's open state, query and choice, over a fresh overlay stack.
 */
const sheetCases = <const Key extends string>(
  samples: Readonly<Record<Key, SheetSample>>
) => {
  const byName = new Map<string, SheetSample>(Object.entries(samples));
  const SheetCaller = Html.component({
    name: "SelectSheet",
    props: Schema.Struct({ sample: Schema.String }),
    model: SheetCaseModel,
    message: SheetCaseMessage,
  }).make({
    init: ($) => ({
      open: byName.get($.props.sample)?.open ?? false,
      query: "",
      selected: byName.get($.props.sample)?.selected ?? [],
      sort: "recommended" as const,
      sortOpen: false,
      suspended: false,
      log: [],
    }),
    update: {
      ChangedOpen: ($, { open }) =>
        $.evolve({
          open,
          log: (log) => (open ? log : [...log, "closed"]),
        }),
      ChangedQuery: ($, { query }) => $.evolve({ query }),
      Chose: ($, { id }) =>
        $.evolve({ selected: [id], open: false, log: (log) => [...log, id] }),
      ChoseAndStayed: ($, { id }) =>
        $.evolve({ selected: [id], log: (log) => [...log, id] }),
      Toggled: ($, { id }) =>
        $.evolve({
          selected: (selected) =>
            selected.includes(id)
              ? selected.filter((each) => each !== id)
              : [...selected, id],
          log: (log) => [...log, id],
        }),
      ChangedSort: ($, { sort }) => $.evolve({ sort, sortOpen: false }),
      ChangedSortOpen: ($, { open }) => $.evolve({ sortOpen: open }),
      ChangedSuspended: ($, { suspended }) => $.evolve({ suspended }),
      Pressed: ($, { action }) => $.evolve({ log: logged($.model, action) }),
    },
    view: (h, model) =>
      Stack(h, { gap: 8 }).children(
        byName.get(h.props.sample)?.view(h, model) ?? h.div,
        Text(h, { tone: "muted" })
          .attr("data-testid", "picked")
          .children(model.log.join(", "))
      ),
  });
  return Case.make(
    SheetCaller,
    Record.map(samples, (_, sample) => ({
      props: { sample },
      layer: Layer.sync(OverlayStack, makeOverlayStack),
    }))
  );
};

const symbols = [
  "ETH",
  "USDC",
  "USDT",
  "DAI",
  "WBTC",
  "stETH",
  "MATIC",
  "SOL",
  "ATOM",
  "DOT",
  "AVAX",
  "NEAR",
];

const tokens: ReadonlyArray<SelectSheetOption<SheetCaseMessage>> = Array.from(
  { length: 60 },
  (_, index) => {
    const symbol = symbols[index % symbols.length] ?? "ETH";
    const round = Math.floor(index / symbols.length);
    const id = round === 0 ? symbol : `${symbol}-${round}`;
    return {
      id,
      title: id,
      subtitle: round === 0 ? "Ethereum" : `Network ${round}`,
      value: `${(index * 1.5).toFixed(2)} ${symbol}`,
      subvalue: `$${(index * 3.25).toFixed(2)}`,
      logo: { name: symbol, src: tokenLogo, networkSrc: networkLogo },
    };
  }
);

/** As on a validator card, the chosen item can replace its own trigger. */
const opener = (h: H, label: string) =>
  PickerTrigger(h, {
    label,
    pickerKey: "select-sheet",
    testId: "opener",
    onPress: SheetCaseMessage.ChangedOpen({ open: true }),
  }).key(label);

/** What every sheet of these Cases shares: its caller's state. */
const shared = (state: SheetCaseState) => ({
  open: state.open,
  suspended: state.suspended,
  onClose: SheetCaseMessage.ChangedOpen({ open: false }),
  closeLabel: "Close",
});

const search = (state: SheetCaseState, label: string) => ({
  value: state.query,
  onChange: (query: string) => SheetCaseMessage.ChangedQuery({ query }),
  label,
  placeholder: label,
  clearLabel: "Clear search",
});

const chose = (id: string) => SheetCaseMessage.Chose({ id });
const toggled = (id: string) => SheetCaseMessage.Toggled({ id });

/** Matches the query's terms, case aside, in an option's title. */
const matching = <T extends Readonly<{ title: string }>>(
  options: ReadonlyArray<T>,
  query: string
) =>
  options.filter((option) =>
    option.title.toLowerCase().includes(query.trim().toLowerCase())
  );

/** What every searchable token sheet says of a search without a match. */
const noTokens = {
  title: "No tokens found",
  body: "Try another name or symbol.",
};

/** A token sheet that filters by the query and keeps the choice. */
type TokenSheetExtras = Partial<
  Pick<
    SelectSheetOptions<SheetCaseMessage>,
    | "loading"
    | "loadingLabel"
    | "hasMore"
    | "loadingMore"
    | "loadingMoreLabel"
    | "onEndReached"
    | "error"
  >
> &
  Readonly<{
    /** Unset, the tokens matching the query. */
    options?: ReadonlyArray<SelectSheetOption<SheetCaseMessage>>;
    searchable?: boolean;
  }>;

const tokenSheet =
  ({ options, searchable = true, ...extras }: TokenSheetExtras = {}) =>
  (h: H, state: SheetCaseState) =>
    Stack(h, { gap: 8 }).children(
      opener(h, `Change token, ${state.selected[0] ?? "none"}`),
      SelectSheet(h, {
        ...shared(state),
        ...extras,
        title: "Select a token",
        listLabel: "Tokens",
        empty: noTokens,
        options: options ?? matching(tokens, state.query),
        selectedId: state.selected[0],
        onSelect: chose,
        search: searchable ? search(state, "Search tokens") : undefined,
      })
    );

/** Several tokens chosen, a row apart by many. */
const severalTokens = (h: H, state: SheetCaseState) =>
  SelectSheet(h, {
    ...shared(state),
    title: "Select tokens",
    listLabel: "Tokens",
    empty: noTokens,
    options: matching(tokens, state.query),
    multiple: { selectedIds: state.selected },
    onSelect: toggled,
    search: search(state, "Search tokens"),
  });

/** Two titled runs, each longer than the sheet. */
const groupedTokens = (h: H, state: SheetCaseState) =>
  SelectSheet(h, {
    ...shared(state),
    title: "Select a token",
    listLabel: "Tokens",
    onSelect: chose,
    search: search(state, "Search tokens"),
    empty: noTokens,
    groups: [
      { key: "yours", label: "Your tokens", options: tokens.slice(0, 20) },
      { key: "all", label: "All tokens", options: tokens.slice(20) },
    ].map((group) => ({
      ...group,
      options: matching(group.options, state.query),
    })),
  });

/** Its next page adds options over the ones it has, such as preferred ones. */
const pageAbove = (h: H, state: SheetCaseState) =>
  SelectSheet(h, {
    ...shared(state),
    title: "Select a token",
    listLabel: "Tokens",
    options: state.log.includes("load")
      ? [
          ...Array.from({ length: 10 }, (_, index) => ({
            id: `new-${index}`,
            title: `New ${index}`,
            subtitle: "Ethereum",
          })),
          ...tokens,
        ]
      : tokens,
    selectedId: state.selected[0],
    onSelect: chose,
    search: search(state, "Search tokens"),
    footer: [
      {
        label: "Load",
        onPress: SheetCaseMessage.Pressed({ action: "load" }),
      },
    ],
  });

const yieldOptions = [
  {
    id: "usdc",
    title: "USDC Lending",
    subtitle: "USD Coin on Aave",
    keywords: "stablecoin",
  },
  {
    id: "eeth",
    title: "eETH",
    subtitle: "Ether.fi staked ETH",
    keywords: "restaking",
  },
  { id: "vault", title: "A+ (Vault)", subtitle: "Morpho [beta]", keywords: "" },
  { id: "dot", title: "DOT Staking", subtitle: "Polkadot", keywords: "" },
];

/**
 * Matches every whitespace-separated term, case aside, in an option's
 * title, subtitle or keywords it never shows, as a Feature would.
 */
const highlighted = (h: H, state: SheetCaseState) => {
  const terms = state.query.toLowerCase().split(/\s+/).filter(Boolean);
  return Stack(h, { gap: 8 }).children(
    opener(h, "Yields"),
    SelectSheet(h, {
      ...shared(state),
      title: "Select a yield",
      listLabel: "Yields",
      empty: { title: "No yields found" },
      search: search(state, "Search yields"),
      options: yieldOptions
        .filter(({ title, subtitle, keywords }) => {
          const searched = [title, subtitle, keywords].join(" ").toLowerCase();
          return terms.every((term) => searched.includes(term));
        })
        .map(({ keywords: _keywords, ...option }) => option),
      onSelect: chose,
    })
  );
};

const validatorOptions: ReadonlyArray<SelectSheetOption<SheetCaseMessage>> = [
  {
    id: "figment",
    title: "Figment",
    value: "5.10%",
    subvalue: "APY",
    details: [
      { label: "Commission", value: "5%" },
      { label: "Staked", value: "1,204,330 SOL" },
      { label: "Voting power", value: "1.2%" },
    ],
  },
  {
    id: "chorus",
    title: "Chorus One",
    value: "4.90%",
    subvalue: "APY",
    details: [
      { label: "Commission", value: "7%" },
      { label: "Staked", value: "980,112 SOL" },
    ],
  },
  {
    id: "p2p",
    title: "P2P",
    value: "4.80%",
    subvalue: "APY",
    details: [{ label: "Commission", value: "8%" }],
  },
];

/** Takes several validators; the footer confirms. */
const validators = (searchable: boolean) => (h: H, state: SheetCaseState) =>
  Stack(h, { gap: 8 }).children(
    opener(h, "Validators"),
    SelectSheet(h, {
      ...shared(state),
      title: "Select validators",
      listLabel: "Validators",
      options: validatorOptions,
      multiple: { selectedIds: state.selected },
      onSelect: toggled,
      footer: [
        {
          label: `Confirm ${state.selected.length}`,
          variant: "primary",
          onPress: SheetCaseMessage.Pressed({ action: "confirm" }),
        },
      ],
      ...(searchable ? { search: search(state, "Search validators") } : {}),
    })
  );

const groupedValidators = (h: H, state: SheetCaseState) =>
  Stack(h, { gap: 8 }).children(
    opener(h, "Validators"),
    SelectSheet(h, {
      ...shared(state),
      title: "Select a validator",
      listLabel: "Validators",
      onSelect: chose,
      search: search(state, "Search validators"),
      groups: [
        {
          key: "preferred",
          label: "Preferred",
          options: [
            { id: "figment", title: "Figment", subtitle: "Commission 5%" },
            {
              id: "full",
              title: "Full validator",
              subtitle: "Not accepting stake",
              disabled: true,
            },
          ],
        },
        {
          key: "all",
          label: "All validators",
          options: [
            {
              id: "chorus",
              title: "Chorus One",
              badges: [{ label: "Top", tone: "accent" }],
            },
            { id: "p2p", title: "P2P" },
          ],
        },
      ],
    })
  );

const validatorAddress = "cosmosvaloper1abcdefghijklmnopqrstuvwxyz0123456789";

/** Without a search field, a detail's copy button follows its row. */
const copyDetail = (h: H, state: SheetCaseState) =>
  SelectSheet(h, {
    ...shared(state),
    title: "Select a validator",
    listLabel: "Validators",
    selectedId: state.selected[0],
    onSelect: chose,
    options: [
      {
        id: "figment",
        title: "Figment",
        value: "5.10%",
        details: [
          { label: "Commission", value: "5%" },
          {
            label: "Address",
            value: "cosmosva…23456789",
            copy: {
              value: validatorAddress,
              label: "Copy address",
              copiedLabel: "Copied",
            },
          },
        ],
      },
      { id: "p2p", title: "P2P", value: "4.80%" },
    ],
  });

const addressDetail = (address: string) => ({
  label: "Address",
  value: `${address.slice(0, 8)}…${address.slice(-8)}`,
  copy: { value: address, label: "Copy address", copiedLabel: "Copied" },
});

/**
 * With a search field the options are a listbox's, which hold no control:
 * each address's copy button draws over its option from outside the list.
 */
const copyInListbox = (h: H, state: SheetCaseState) =>
  SelectSheet(h, {
    ...shared(state),
    title: "Select a validator",
    listLabel: "Validators",
    selectedId: state.selected[0],
    onSelect: chose,
    search: search(state, "Search validators"),
    options: matching(
      [
        {
          id: "figment",
          title: "Figment",
          value: "5.10%",
          details: [
            { label: "Commission", value: "5%" },
            addressDetail(validatorAddress),
          ],
        },
        {
          id: "p2p",
          title: "P2P",
          value: "4.80%",
          details: [
            { label: "Commission", value: "8%" },
            addressDetail("cosmosvaloper1p2porg000000000000000000000000000000"),
          ],
        },
      ],
      state.query
    ),
  });

const markets = (h: H, state: SheetCaseState) =>
  SelectSheet(h, {
    ...shared(state),
    title: "Select a market",
    listLabel: "Markets",
    onSelect: chose,
    groups: [
      {
        key: "usdc",
        label: "USDC",
        logo: { name: "USDC", src: tokenLogo },
        caption: "from 0.02%",
        options: [
          { id: "usdc-eth", title: "ETH collateral", value: "0.02%" },
          { id: "usdc-wbtc", title: "WBTC collateral", value: "0.04%" },
        ],
      },
      {
        key: "eth",
        label: "ETH",
        logo: { name: "ETH", src: tokenLogo },
        caption: "from 1.20%",
        options: [{ id: "eth-usdc", title: "USDC collateral", value: "1.20%" }],
      },
    ],
  });

const networkNames = [
  "Ethereum",
  "Polygon",
  "Arbitrum One",
  "Avalanche",
  "Base",
  "Optimism",
  "Sepolia",
];

/**
 * A condensed sheet, as a network picker builds it: the current network in
 * its own group, and the sheet stays open after a choice.
 */
const networks = (h: H, state: SheetCaseState) => {
  const current = state.selected[0];
  const matches = matching(
    networkNames.map((name) => ({ id: name, title: name })),
    state.query
  );
  const option = (network: Readonly<{ id: string; title: string }>) => ({
    ...network,
    leading: Avatar(h, {
      key: `network:${network.id}`,
      src: networkLogo,
      fallback: network.title.slice(0, 1),
      size: "sm",
    }),
  });
  return SelectSheet(h, {
    ...shared(state),
    density: "condensed",
    title: "Switch networks",
    listLabel: "Networks",
    notice: Text(h).children("Your wallet is on another network."),
    search: { ...search(state, "Search networks"), placeholder: "Search" },
    groups: [
      {
        key: "current",
        label: "Current",
        options: matches.filter((network) => network.id === current),
      },
      {
        key: "networks",
        label: "Networks",
        options: matches.filter((network) => network.id !== current),
      },
    ].flatMap((group) =>
      group.options.length === 0
        ? []
        : [{ ...group, options: group.options.map(option) }]
    ),
    selectedId: current,
    onSelect: (id) => SheetCaseMessage.ChoseAndStayed({ id }),
  });
};

const morphoYield = {
  id: "morpho",
  title: "Morpho USDC Vault",
  subtitle: "via Morpho",
  value: "5.10%",
  badges: [
    { label: "Risk A", tone: "info" as const, hint: "Rated by Credora" },
  ],
};
const aaveYield = {
  id: "aave",
  title: "Aave USDC",
  subtitle: "via Aave",
  value: "4.20%",
};

/** The search field with a sort beside it. */
const sortedSearch = (h: H, state: SheetCaseState, label: string) => ({
  ...search(state, label),
  order: state.sort,
  action: Select(h, {
    label: "Sort yields",
    closeLabel: "Close",
    iconTrigger: { icon: "SortIcon", marked: state.sort !== "recommended" },
    options: [
      { value: "recommended", label: "Recommended" },
      { value: "rate", label: "Highest rate" },
    ],
    value: state.sort,
    open: state.sortOpen,
    onOpenChange: (open) => SheetCaseMessage.ChangedSortOpen({ open }),
    onValueChange: (sort) => SheetCaseMessage.ChangedSort({ sort }),
    testId: "sort",
  }),
});

/** A yield sheet with a sort beside its search field. */
const sortedYields = (h: H, state: SheetCaseState) =>
  SelectSheet(h, {
    ...shared(state),
    title: "Select a yield",
    listLabel: "Yields",
    onSelect: chose,
    search: sortedSearch(h, state, "Search yields"),
    options:
      state.sort === "rate"
        ? [morphoYield, aaveYield]
        : [aaveYield, morphoYield],
  });

/** More options than the sheet shows; the other sort reverses them. */
const sortedTokens = (h: H, state: SheetCaseState) =>
  SelectSheet(h, {
    ...shared(state),
    title: "Select a token",
    listLabel: "Tokens",
    onSelect: chose,
    search: sortedSearch(h, state, "Search tokens"),
    options: state.sort === "rate" ? tokens.toReversed() : tokens,
  });

/** A footer button asks over the sheet; it hides until resumed. */
const suspendable = (h: H, state: SheetCaseState) =>
  Stack(h, { gap: 8 }).children(
    Button(h, {
      label: "Resume",
      variant: "secondary",
      testId: "resume",
      onPress: SheetCaseMessage.ChangedSuspended({ suspended: false }),
    }),
    SelectSheet(h, {
      ...shared(state),
      title: "Select a token",
      listLabel: "Tokens",
      options: tokens.slice(0, 3),
      onSelect: chose,
      footer: [
        {
          label: "Ask",
          onPress: SheetCaseMessage.ChangedSuspended({ suspended: true }),
        },
      ],
    })
  );

const few = tokens.slice(0, 4);

export const SelectSheetCases = sheetCases({
  tokens: { selected: ["ETH"], view: tokenSheet() },
  deepChoice: { selected: ["SOL-3"], view: tokenSheet() },
  withoutSearch: { selected: ["ETH"], view: tokenSheet({ searchable: false }) },
  highlights: { view: highlighted },
  groups: { view: groupedValidators },
  loading: {
    open: true,
    view: tokenSheet({
      searchable: false,
      loading: true,
      loadingLabel: "Loading tokens",
      options: [],
    }),
  },
  loadMore: {
    open: true,
    view: tokenSheet({
      searchable: false,
      options: few,
      hasMore: true,
      loadingMoreLabel: "Loading more tokens",
      onEndReached: SheetCaseMessage.Pressed({ action: "end" }),
    }),
  },
  loadingMore: {
    open: true,
    view: tokenSheet({
      options: few,
      hasMore: true,
      loadingMore: true,
      loadingMoreLabel: "Loading more tokens",
      onEndReached: SheetCaseMessage.Pressed({ action: "end" }),
    }),
  },
  loadError: {
    open: true,
    view: tokenSheet({
      searchable: false,
      options: [],
      error: {
        title: "Couldn't load tokens",
        body: "Check your connection and try again.",
        action: {
          label: "Try again",
          onPress: SheetCaseMessage.Pressed({ action: "retry" }),
        },
      },
    }),
  },
  loadingWithOptions: {
    open: true,
    view: tokenSheet({
      loading: true,
      loadingLabel: "Loading tokens",
      options: few,
    }),
  },
  multiple: { selected: ["figment"], view: validators(true) },
  multipleWithoutSearch: { selected: ["figment"], view: validators(false) },
  footerAndTestIds: {
    view: (h, state) =>
      Stack(h, { gap: 8 }).children(
        opener(h, "Validators"),
        SelectSheet(h, {
          ...shared(state),
          title: "Select validators",
          listLabel: "Validators",
          options: validatorOptions.map((option) => ({
            ...option,
            testId: `validator-${option.id}`,
          })),
          multiple: { selectedIds: state.selected },
          onSelect: toggled,
          search: search(state, "Search validators"),
          testIds: {
            container: "sheet",
            title: "sheet-title",
            search: "sheet-search",
          },
          footer: [
            {
              label: "View all",
              onPress: SheetCaseMessage.Pressed({ action: "view all" }),
            },
            {
              label: "Confirm",
              variant: "primary",
              disabled: true,
              onPress: SheetCaseMessage.Pressed({ action: "confirm" }),
            },
          ],
        })
      ),
  },
  copyDetail: { open: true, selected: ["p2p"], view: copyDetail },
  copyInListbox: { open: true, view: copyInListbox },
  groupHeaderWithLogo: { open: true, view: markets },
  condensed: { open: true, selected: ["Ethereum"], view: networks },
  suspended: { open: true, view: suspendable },
  announcedBadge: {
    open: true,
    view: (h, state) =>
      SelectSheet(h, {
        ...shared(state),
        density: "condensed",
        title: "Switch networks",
        listLabel: "Networks",
        onSelect: chose,
        options: [
          {
            id: "polygon",
            title: "Polygon",
            badges: [
              { label: "Confirm in wallet", tone: "warning", announce: true },
            ],
          },
          { id: "base", title: "Base", badges: [{ label: "New" }] },
        ],
      }),
  },
  endStatus: {
    open: true,
    view: (h, state) =>
      SelectSheet(h, {
        ...shared(state),
        density: "condensed",
        title: "Switch networks",
        listLabel: "Networks",
        search: search(state, "Search networks"),
        onSelect: chose,
        options: [
          {
            id: "polygon",
            title: "Polygon",
            endStatus: { busy: true, label: "Confirm in wallet" },
          },
          {
            id: "base",
            title: "Base",
            endStatus: { label: "Couldn't switch. Try again", tone: "danger" },
          },
          { id: "arbitrum", title: "Arbitrum", endStatus: { busy: true } },
          { id: "optimism", title: "Optimism" },
        ],
      }),
  },
  sortedYields: { open: true, view: sortedYields },
  sortedTokens: { open: true, view: sortedTokens },
  groupedTokens: { open: true, view: groupedTokens },
  severalTokens: {
    open: true,
    selected: ["USDC", "SOL-3"],
    view: severalTokens,
  },
  pageAbove: { open: true, selected: ["SOL-3"], view: pageAbove },
});
