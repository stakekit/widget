import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Button, Skeleton, Stack } from "../../../ui/index.ts";

/** A page's call to action; null leaves it out. */
export type PageCta<M> = Readonly<{
  disabled: boolean;
  hide?: boolean;
  loading: boolean;
  /**
   * The page is still loading what the action needs: a neutral stand-in the
   * action's size takes its place, so the first load never flashes an
   * accent spinner that turns grey once the action is known.
   */
  standIn?: boolean;
  label: string;
  onPress: NoInfer<M>;
  onIntent?: NoInfer<M> | undefined;
  variant?: "primary" | "secondary";
}> | null;

/**
 * A page's column, under the shell's header. Returns the element's builder:
 * the caller adds the page.
 */
export const PageContainer = <M>(
  h: Html.H<M>,
  { testId }: Readonly<{ testId?: string | undefined }> = {}
) => Stack(h, { grow: true, gap: "gutter" }).attr("data-testid", testId);

const pageCtaAction = <M>(
  h: Html.H<M>,
  cta: NonNullable<PageCta<M>>,
  fallbackVariant: "primary" | "secondary"
) =>
  cta.standIn === true
    ? Skeleton(h, { shape: "rect", height: "cta" })
    : Button(h, {
        label: cta.label,
        variant: cta.variant ?? fallbackVariant,
        size: "cta",
        disabled: cta.disabled,
        loading: cta.loading,
        onPress: cta.onPress,
        onIntent: cta.onIntent,
      });

/**
 * A page's call to action at the foot of the page, with an optional second
 * action under it, such as Done under View position, and a notice over it
 * that the action answers, such as a warning to confirm anyway.
 */
export const PageCtaButton = <M>(
  h: Html.H<M>,
  {
    cta,
    secondary = null,
    notice,
  }: Readonly<{
    cta: PageCta<M>;
    secondary?: PageCta<M>;
    notice?: View.Input<M>;
  }>
) => {
  const primary = cta && !cta.hide ? cta : null;
  const second = secondary && !secondary.hide ? secondary : null;
  if (!primary && !second) return null;
  return Stack(h, { grow: true, justify: "end", actionFooter: true }).children(
    Stack(h, { gap: 12 }).children(
      notice,
      Stack(h, { gap: 8 }).children(
        primary && pageCtaAction(h, primary, "primary"),
        second && pageCtaAction(h, second, "secondary")
      )
    )
  );
};
