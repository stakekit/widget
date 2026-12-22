import { Address, beginCell, internal, storeMessageRelaxed } from "@ton/core";

export const tonMessage = internal({
  to: Address.parseRaw(
    "0:0000000000000000000000000000000000000000000000000000000000000000"
  ),
  value: 123n,
  body: "Deposit",
});

/** `tonMessage` as the API sends it to sign; reading it takes a moment. */
export const tonMessageTransaction = JSON.stringify({
  seqno: 0,
  message: beginCell()
    .store(storeMessageRelaxed(tonMessage))
    .endCell()
    .toBoc()
    .toString("base64"),
});
