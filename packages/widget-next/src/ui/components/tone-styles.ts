import * as stylex from "@stylexjs/stylex";

import { color } from "../tokens/color.stylex.ts";

/** A tone's soft tint with its text color on top. */
export const toneSoftStyles = stylex.create({
  neutral: { backgroundColor: color.surface, color: color.text },
  accent: { backgroundColor: color.accentSoft, color: color.accentText },
  success: { backgroundColor: color.successSoft, color: color.success },
  warning: { backgroundColor: color.warningSoft, color: color.warning },
  danger: { backgroundColor: color.dangerSoft, color: color.danger },
  info: { backgroundColor: color.infoSoft, color: color.info },
});
