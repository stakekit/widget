import { tokenLogo } from "../case-images.ts";
import { sampleCases } from "../case-samples.ts";
import { Badge, DetailList, DetailRow, DetailRows } from "../index.ts";

export const DetailListCases = sampleCases("DetailList", {
  comparison: (h) =>
    DetailRows(h, {
      rows: [
        {
          label: "Position balance",
          value: "1,250.00 USDC → 1,000.00 USDC",
          wrap: true,
        },
      ],
    }),
  rows: (h) =>
    DetailList(h).children(
      DetailRow(h, {
        label: "Network",
        value: "Ethereum",
        logo: { src: tokenLogo, name: "Ethereum" },
      }),
      DetailRow(h, {
        label: "Status",
        value: Badge(h, { tone: "success", label: "Active" }),
      }),
      DetailRow(h, { label: "Gas", value: "$1.20", tone: "muted" })
    ),
  withCaption: (h) =>
    DetailList(h).children(
      DetailRow(h, {
        label: "Rewards",
        value: "0.42 ETH",
        caption: "$1,400.20",
        tone: "success",
      })
    ),
  copy: (h) =>
    DetailList(h).children(
      DetailRow(h, {
        label: "Address",
        value: "0x1f98…F984",
        copyable: {
          value: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984",
          label: "Copy address",
          copiedLabel: "Copied",
        },
      })
    ),
  withMeter: (h) =>
    DetailList(h).children(
      DetailRow(h, {
        label: "LTV ratio",
        value: "62%",
        tone: "warning",
        meter: {
          value: 62,
          valueText: "62%",
          marker: { value: 86, label: "Liquidation at 86%" },
        },
      })
    ),
  loading: (h) =>
    DetailRows(h, {
      rows: [
        { label: "Fee", value: "0.5%" },
        { label: "Gas", loading: true },
      ],
    }),
});
