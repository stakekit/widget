declare global {
  /** The package version, defined by Vite from `package.json`. */
  const __YIELD_WIDGET_VERSION__: string;
}

/** This build's version, which `defineYieldWidget()` compares with another definition's. */
export const version: string = __YIELD_WIDGET_VERSION__;
