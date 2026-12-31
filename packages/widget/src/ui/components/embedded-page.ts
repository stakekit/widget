import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";

import { sx } from "../sx.ts";

/**
 * Another site's page embedded in a frame that fills its parent, such as a
 * verification provider's page in a `page` Modal. The page learns only this
 * site's origin of where it is embedded.
 */
export const EmbeddedPage = <M>(
  h: Html.H<M>,
  {
    src,
    title,
    testId,
  }: Readonly<{
    src: string;
    /** Names the frame for assistive technology. */
    title: string;
    /** Rendered as `data-testid`. */
    testId?: string | undefined;
  }>
) =>
  h.iframe
    .attrs({
      "data-testid": testId,
      referrerpolicy: "strict-origin-when-cross-origin",
      src,
      title,
    })
    .pipe(sx(styles.root));

const styles = stylex.create({
  root: {
    borderStyle: "none",
    display: "block",
    flexGrow: 1,
    minHeight: 0,
    width: "100%",
  },
});
