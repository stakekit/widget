import { sampleCases } from "../case-samples.ts";
import { ListSkeleton } from "../index.ts";

export const ListSkeletonCases = sampleCases("ListSkeleton", {
  default: (h) => ListSkeleton(h, { label: "Loading positions" }),
  threeRows: (h) =>
    ListSkeleton(h, { rows: 3, label: "Loading activity", testId: "loading" }),
});
