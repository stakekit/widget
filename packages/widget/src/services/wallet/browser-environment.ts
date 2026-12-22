export const isWalletIframe = () => window.parent !== window;

export const isMobileWalletEnvironment = () => {
  const hasTouchEvent = () => {
    try {
      document.createEvent("TouchEvent");
      return true;
    } catch {
      return false;
    }
  };

  return (
    /android|blackberry|iemobile|ipad|iphone|ipod|kindle|mobile|opera mini|silk|windows phone/i.test(
      navigator.userAgent
    ) || hasTouchEvent()
  );
};
