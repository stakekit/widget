/*
 * The analytics the widget reports to its host (spec §2, §7): each tracked
 * event and page by its display name, with the properties it sends. The
 * emitters are typed by these maps, so a name or a property the host is told
 * about is one the widget sends.
 */
import type { YieldCategory } from "../earn/contract.js";
import type { SKActionType, SKNetwork } from "../wallet/contract.js";

/** The properties of an event or page view that sends none: `{}`. */
type SKNoTrackProperties = Readonly<Record<never, never>>;

type ValidatorProperties<Address> = {
  readonly validatorAddress: Address;
  readonly validatorName: string | undefined;
};

type BorrowCollateralProperties = {
  /** Absent for a chain's native token. */
  readonly collateralTokenAddress: string | undefined;
  readonly collateralTokenSymbol: string | undefined;
};

type TransactionProperties = {
  readonly network: SKNetwork;
  readonly txId: string;
  /** The Yield ID, or the borrow integration ID. */
  readonly yieldId: string;
};

/** Emitters use branded identifiers; hosts receive plain strings. */
export type SKTrackEventProperties<
  YieldId extends string = string,
  MarketId extends string = string,
  ValidatorAddress extends string = string,
  PendingAction extends SKActionType = SKActionType,
> = {
  readonly "Tab clicked": {
    readonly selected:
      | "activity"
      | "borrow"
      | "earn"
      | "manage"
      | "positions"
      | YieldCategory;
  };
  readonly "Connect wallet clicked": SKNoTrackProperties;
  readonly "Add ledger account clicked": SKNoTrackProperties;
  readonly "Select token modal opened": SKNoTrackProperties;
  readonly "Exit receive token modal opened": SKNoTrackProperties;
  /** `token`: the selected token's symbol. */
  readonly "Token selected": { readonly token: string };
  readonly "Select yield modal opened": SKNoTrackProperties;
  readonly "Select validator modal opened": SKNoTrackProperties;
  readonly "Select validator modal closed": SKNoTrackProperties;
  readonly "Select validator view more clicked": SKNoTrackProperties;
  readonly "Validator selected": ValidatorProperties<ValidatorAddress>;
  readonly "Validator removed": ValidatorProperties<ValidatorAddress>;
  readonly "Widget disconnect clicked": SKNoTrackProperties;
  readonly "Back clicked": SKNoTrackProperties;
  /** `modal`: the help dialog's title, in the widget's language. */
  readonly "Help modal opened": { readonly modal: string };
  readonly "Terms modal opened": SKNoTrackProperties;
  readonly "Terms modal accepted": SKNoTrackProperties;
  readonly "Terms modal declined": SKNoTrackProperties;
  readonly "Earn page max clicked": SKNoTrackProperties;
  readonly "Earn page min clicked": SKNoTrackProperties;
  readonly "Borrow page max clicked": BorrowCollateralProperties & {
    readonly field: "collateral";
    readonly marketId: MarketId;
  };
  readonly "Borrow market selected": { readonly marketId: MarketId };
  readonly "Borrow collateral selected": BorrowCollateralProperties & {
    /** Absent before a market is selected. */
    readonly marketId: MarketId | undefined;
  };
  readonly "Borrow review clicked": BorrowCollateralProperties & {
    readonly borrowAmount: string;
    readonly collateralAmount: string;
    readonly marketId: MarketId;
  };
  readonly "Connected wallet": {
    readonly address: string;
    readonly network: SKNetwork;
  };
  readonly "Chain modal opened": SKNoTrackProperties;
  readonly "Account modal opened": SKNoTrackProperties;
  readonly "Terms clicked": SKNoTrackProperties;
  readonly "Transaction signed": TransactionProperties;
  readonly "Transaction submitted": TransactionProperties;
  readonly "Position details page max clicked": { readonly yieldId: YieldId };
  readonly "Position details page min clicked": { readonly yieldId: YieldId };
  /** `amount`: absent when the exit names none, or keeps it confidential. */
  readonly "Unstake clicked": {
    readonly amount?: string;
    readonly yieldId: YieldId;
  };
  readonly "Pending action clicked": {
    readonly type: PendingAction;
    readonly yieldId: YieldId;
  };
  readonly "Validators submitted": {
    readonly type: PendingAction;
    readonly validators: ReadonlyArray<ValidatorAddress>;
    readonly yieldId: YieldId;
  };
  readonly "View transaction clicked": SKNoTrackProperties;
  readonly "Action steps cancelled": SKNoTrackProperties;
};

/** What each tracked page view sends, by the page's display name. */
export type SKTrackPageProperties = {
  readonly Earn: SKNoTrackProperties;
  readonly Borrow: SKNoTrackProperties;
  readonly "Borrow review": SKNoTrackProperties;
  readonly "Borrow steps": SKNoTrackProperties;
  readonly "Borrow complete": SKNoTrackProperties;
  readonly Positions: SKNoTrackProperties;
  readonly Activity: SKNoTrackProperties;
  /** `yield`: the yield's name; a borrow market position sends none. */
  readonly "Position details": { readonly yield?: string };
  readonly "Stake review": SKNoTrackProperties;
  readonly "Unstake review": SKNoTrackProperties;
  readonly "Pending action review": SKNoTrackProperties;
  readonly "Staking steps": SKNoTrackProperties;
  readonly "Unstake steps": SKNoTrackProperties;
  readonly "Activity steps": SKNoTrackProperties;
  readonly "Pending action steps": SKNoTrackProperties;
  readonly "Stake complete": SKNoTrackProperties;
  readonly "Activity complete": SKNoTrackProperties;
  readonly "Unstake complete": SKNoTrackProperties;
  readonly "Pending action complete": SKNoTrackProperties;
};

export type SKTrackEvent = keyof SKTrackEventProperties;

export type SKTrackPage = keyof SKTrackPageProperties;

/** `yield-track`'s `detail`: narrow on `event` to read its `properties`. */
export type SKTrackEventDetail<Event extends SKTrackEvent = SKTrackEvent> = {
  readonly [Name in Event]: {
    readonly event: Name;
    readonly properties: SKTrackEventProperties[Name];
  };
}[Event];

/** `yield-page-view`'s `detail`: narrow on `page` to read its `properties`. */
export type SKTrackPageDetail<Page extends SKTrackPage = SKTrackPage> = {
  readonly [Name in Page]: {
    readonly page: Name;
    readonly properties: SKTrackPageProperties[Name];
  };
}[Page];
