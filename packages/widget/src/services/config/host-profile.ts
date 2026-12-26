export type WidgetVariant = "default" | "finery" | "porto" | "utila" | "zerion";

/** How the Earn form presents its amount, its yield and what it earns. */
type EarnPresentation = Readonly<{
  /** The amount's title: above its card, or inside it. */
  amountTitle: "above" | "inside";
  /** The Dashboard Layout, whatever the variant, is always condensed. */
  condensed: boolean;
  /** Pressing the available balance fills it in, as Max does. */
  fillsFromBalance: boolean;
  /**
   * What the yield card says of the yield under its rate: the strategy with
   * what the user receives, or the tokens its rewards are paid in.
   */
  yieldDetail: "strategy" | "rewardTokens";
  /**
   * The "Earn" title of the yield card: above it, as the amount's title is;
   * inside it (Zerion); or left out (Utila, whose own UI has none).
   */
  yieldTitle: "above" | "inside" | "hidden";
  /** Words the yearly estimate as earnings, rather than "Yearly" alone. */
  yearlyEarningsWording: boolean;
}>;

/**
 * The Presentation Settings a Host Profile overrides over the Layout's
 * defaults. Application composition merges them and checks at compile time
 * that the names and values are the Design System's.
 */
type PresentationOverrides = Readonly<{
  callToActionSize?: "md" | "lg";
  gutter?: "md" | "lg";
  surfaceStyle?: "filled" | "elevated" | "outlined";
  tabsIndicator?: "underline" | "pill" | "tint";
}>;

/**
 * Named capabilities a host variant enables, resolved once from `variant` and
 * the Layout. Features, services, and wallet adapters read these rather
 * than the variant name. A host's own chain picker is not one of them: any
 * host may fill the `chain-picker` slot. The Appearance Preset and Presentation
 * Setting overrides give the host its look; only application composition reads
 * them, and the Design System owns the preset's values.
 */
export type HostProfile = Readonly<{
  appearancePreset: "default" | "finery" | "porto" | "utila";
  earnPresentation: EarnPresentation;
  forcesInstitutionalWallets: boolean;
  hidesHeaderWalletControl: boolean;
  hostTokenIconMapping: boolean;
  hostTracking: boolean;
  presentation: PresentationOverrides;
  /** Lists positions with rewards to claim ahead of other pending actions. */
  prioritizePendingClaims: boolean;
  requiresTermsAcknowledgement: boolean;
  showsPendingApprovalsNotice: boolean;
  /** Shows the yield's additional information on Review. */
  showsReviewAdditionalInfo: boolean;
  translationOverlay: "none" | "utila";
  /** Captured at Wallet Bootstrap as part of Wallet Topology. */
  walletCatalogue: "default" | "porto";
}>;

const standardEarnPresentation: EarnPresentation = {
  amountTitle: "above",
  condensed: false,
  fillsFromBalance: false,
  yieldDetail: "strategy",
  yieldTitle: "above",
  yearlyEarningsWording: false,
};

const standardProfile: HostProfile = {
  appearancePreset: "default",
  earnPresentation: standardEarnPresentation,
  forcesInstitutionalWallets: false,
  hidesHeaderWalletControl: false,
  hostTokenIconMapping: false,
  hostTracking: false,
  presentation: {},
  prioritizePendingClaims: false,
  requiresTermsAcknowledgement: false,
  showsPendingApprovalsNotice: false,
  showsReviewAdditionalInfo: false,
  translationOverlay: "none",
  walletCatalogue: "default",
};

/** Each variant's profile; Widget Configuration adjusts it for the Layout. */
export const variantHostProfiles: Readonly<Record<WidgetVariant, HostProfile>> =
  {
    default: standardProfile,
    finery: {
      ...standardProfile,
      appearancePreset: "finery",
      forcesInstitutionalWallets: true,
      presentation: { surfaceStyle: "elevated", tabsIndicator: "underline" },
    },
    porto: {
      ...standardProfile,
      appearancePreset: "porto",
      earnPresentation: { ...standardEarnPresentation, condensed: true },
      presentation: {
        callToActionSize: "md",
        surfaceStyle: "outlined",
        tabsIndicator: "pill",
      },
      walletCatalogue: "porto",
    },
    utila: {
      ...standardProfile,
      appearancePreset: "utila",
      earnPresentation: {
        ...standardEarnPresentation,
        condensed: true,
        yieldTitle: "hidden",
      },
      presentation: {
        callToActionSize: "lg",
        gutter: "md",
        surfaceStyle: "outlined",
        tabsIndicator: "tint",
      },
      requiresTermsAcknowledgement: true,
      showsPendingApprovalsNotice: true,
      translationOverlay: "utila",
    },
    zerion: {
      ...standardProfile,
      earnPresentation: {
        amountTitle: "inside",
        condensed: false,
        fillsFromBalance: true,
        yieldDetail: "rewardTokens",
        yieldTitle: "inside",
        yearlyEarningsWording: true,
      },
      hidesHeaderWalletControl: true,
      hostTokenIconMapping: true,
      hostTracking: true,
      prioritizePendingClaims: true,
      showsReviewAdditionalInfo: true,
    },
  };
