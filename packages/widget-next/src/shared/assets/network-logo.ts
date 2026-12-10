import type { Token } from "../../domain/token/token.ts";
import { config } from "../config/widget-defaults.ts";

export const networkLogoUrl = (network: Token["network"]) =>
  `${config.assetsUrl}/networks/${network}.svg`;
