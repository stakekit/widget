export const isWalletIframe = () => window.parent !== window;

/**
 * Whether wallets are apps on this device. An iPad names itself a Mac, so its
 * touch pointer tells; a laptop with a touchscreen has a finer one first.
 */
export const isMobileWalletEnvironment = () =>
  /android|blackberry|iemobile|ipad|iphone|ipod|kindle|mobile|opera mini|silk|windows phone/i.test(
    navigator.userAgent
  ) || window.matchMedia("(pointer: coarse)").matches;
