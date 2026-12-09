/**
 * A token as patterns draw it: its symbol or name, and plain logo URLs the
 * Feature has already resolved.
 */
export type TokenLogo = Readonly<{
  /** The symbol or name: the avatar's label and its fallback's initials. */
  name: string;
  /** The token's logo URL. */
  src?: string | undefined;
  /** The network's logo URL, drawn as a badge on the token's. */
  networkSrc?: string | undefined;
  /**
   * `square` for a logo that is a wallet's or a validator's, such as a
   * validator option's; a token's, network's or provider's stays round.
   */
  shape?: "round" | "square";
}>;
