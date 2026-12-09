import { HttpResponse, http } from "msw";

import { mockDelay } from "./delay.ts";

export const getExternalApiMock = (appOrigin: () => string) => [
  http.all(
    "https://assets.stakek.it/*",
    () => new HttpResponse(null, { status: 204 })
  ),

  http.all(
    "https://token-icons.s3.amazonaws.com/*",
    () => new HttpResponse(null, { status: 204 })
  ),

  http.all(
    "https://chain-icons.s3.amazonaws.com/*",
    () => new HttpResponse(null, { status: 204 })
  ),

  http.post(
    "https://cca-lite.coinbase.com/amp",
    () => new HttpResponse(null, { status: 204 })
  ),

  http.post(
    "https://pulse.walletconnect.org/e",
    () => new HttpResponse(null, { status: 204 })
  ),

  http.get("https://i18n.stakek.it/locales/:language/errors.json", async () => {
    await mockDelay();

    return HttpResponse.json({});
  }),

  http.get("https://api.web3modal.org/appkit/v1/config", async () => {
    await mockDelay();

    return HttpResponse.json({
      features: [],
    });
  }),

  http.get("https://api.web3modal.org/projects/v1/origins", async () => {
    await mockDelay();

    return HttpResponse.json({
      allowedOrigins: [appOrigin()],
    });
  }),

  http.get("https://dapp.stakek.it/tonconnect-manifest.json", async () => {
    await mockDelay();

    return HttpResponse.json({
      url: appOrigin(),
      name: "StakeKit Widget Test",
      iconUrl: "https://assets.stakek.it/stakekit/sk-icon_320x320.png",
    });
  }),
];
