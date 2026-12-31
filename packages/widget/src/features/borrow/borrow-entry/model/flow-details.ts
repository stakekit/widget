import type { BorrowEntryFlowDetails } from "../../../../domain/borrow-flow/review-intake.ts";
import { decodeTokenId } from "../../../../domain/borrow/ids.ts";
import type { Integration } from "../../../../domain/borrow/integration.ts";
import type { Market } from "../../../../domain/borrow/market.ts";

/**
 * The details beside a Borrow entry's flow: the live catalog entry of the
 * market the flow started on while it is still published, else the one
 * captured at start. It never follows the entry form's selection, and never
 * falls back to another market.
 */
export const borrowFlowDetailsOf = (
  captured: BorrowEntryFlowDetails,
  markets: ReadonlyArray<Market> | null,
  integrations: ReadonlyArray<Integration> | null
): BorrowEntryFlowDetails => {
  const market =
    markets?.find((candidate) => candidate.id === captured.market.id) ??
    captured.market;
  const integration =
    integrations?.find((candidate) => candidate.id === market.integrationId) ??
    captured.integration;
  const capturedCollateral = captured.collateralToken;
  const collateralToken =
    capturedCollateral === null
      ? null
      : (market.collateralTokens.find(
          (candidate) =>
            decodeTokenId(candidate.token) ===
            decodeTokenId(capturedCollateral.token)
        ) ?? capturedCollateral);
  return { collateralToken, integration, market };
};
