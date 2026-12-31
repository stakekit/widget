"use client";

import dynamic from "next/dynamic";

// The widget renders in the browser only: no server rendering. Loading its
// module defines <yield-widget>.
export const Widget = dynamic(
  () => import("./widget.tsx").then((module) => module.Widget),
  { ssr: false }
);
