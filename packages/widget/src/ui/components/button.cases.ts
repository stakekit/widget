import { Schema } from "effect";

import { controlledCases, sampleCases } from "../case-samples.ts";
import {
  Button,
  IconButton,
  Spinner,
  Skeleton,
  Stack,
  Text,
} from "../index.ts";

const variants = [
  "primary",
  "secondary",
  "ghost",
  "soft",
  "danger",
  "dangerOutline",
  "link",
] as const;
const sizes = ["sm", "md", "lg", "cta"] as const;

const pressed = (count: number) => `Pressed ${count} times`;

export const ButtonCases = {
  ...sampleCases("Button", {
    variantsAndSizes: (h) =>
      Stack(h, { gap: 12 }).children(
        ...variants.map((variant) =>
          Stack(h, { direction: "row", gap: 12, align: "center", wrap: true })
            .attr("data-testid", variant)
            .children(
              ...sizes.map((size) =>
                Button(h, { variant, size, label: `${variant} ${size}` })
              )
            )
        )
      ),
    withIcons: (h) =>
      Stack(h, { direction: "row", gap: 12, align: "center" }).children(
        Button(h, { iconStart: "PlusIcon", label: "Add" }),
        Button(h, {
          variant: "primary",
          iconEnd: "ChevronRightIcon",
          label: "Continue",
        })
      ),
    sharedRow: (h) =>
      Stack(h, { direction: "row", gap: 8, wrap: true }).children(
        Button(h, { share: true, label: "Cancel" }),
        Button(h, { share: true, variant: "primary", label: "Confirm" })
      ),
    disabledLook: (h) =>
      Stack(h, { direction: "row", gap: 12, wrap: true }).children(
        Button(h, { variant: "primary", label: "Enabled" }),
        Button(h, { variant: "primary", disabled: true, label: "Disabled" }),
        Button(h, { variant: "soft", disabled: true, label: "Disabled soft" }),
        Button(h, {
          variant: "secondary",
          disabled: true,
          label: "Disabled secondary",
        })
      ),
    testId: (h) => Button(h, { testId: "primary-action", label: "Stake" }),
  }),
  ...controlledCases("Button", Schema.Number, {
    pressable: {
      initial: 0,
      view: (h, count, set) =>
        Stack(h, { gap: 8 }).children(
          Button(h, {
            variant: "primary",
            label: "Stake",
            onPress: set(count + 1),
          }),
          Text(h).children(pressed(count))
        ),
    },
    disabled: {
      initial: 0,
      view: (h, count, set) =>
        Stack(h, { gap: 8 }).children(
          ...variants.map((variant) =>
            Button(h, {
              variant,
              disabled: true,
              label: variant,
              onPress: set(count + 1),
            })
          ),
          Text(h).children(pressed(count))
        ),
    },
    /** Each press is busy until the page finishes it. */
    saving: {
      initial: 0,
      view: (h, count, set) =>
        Stack(h, { gap: 8 }).children(
          Button(h, {
            variant: "primary",
            loading: count % 2 === 1,
            label: "Stake",
            onPress: set(count + 1),
          }),
          Button(h, { label: "Finish", onPress: set(count + 1) }),
          Text(h).children(pressed(count))
        ),
    },
    loading: {
      initial: 0,
      view: (h, count, set) =>
        Stack(h, { gap: 8 }).children(
          Button(h, {
            variant: "primary",
            loading: true,
            label: "Stake",
            onPress: set(count + 1),
          }),
          Text(h).children(pressed(count))
        ),
    },
  }),
};

export const IconButtonCases = {
  ...sampleCases("IconButton", {
    variantsAndSizes: (h) =>
      Stack(h, { gap: 12 }).children(
        ...(["ghost", "secondary"] as const).map((variant) =>
          Stack(h, { direction: "row", gap: 12, align: "center" }).children(
            ...(["xs", "sm", "md"] as const).map((size) =>
              IconButton(h, {
                icon: "XIcon",
                label: `Close ${variant} ${size}`,
                variant,
                size,
              })
            )
          )
        )
      ),
  }),
  ...controlledCases("IconButton", Schema.Number, {
    pressable: {
      initial: 0,
      view: (h, count, set) =>
        Stack(h, { gap: 8 }).children(
          IconButton(h, {
            icon: "XIcon",
            label: "Close",
            onPress: set(count + 1),
          }),
          Text(h).children(pressed(count))
        ),
    },
    disabled: {
      initial: 0,
      view: (h, count, set) =>
        Stack(h, { gap: 8 }).children(
          IconButton(h, {
            icon: "XIcon",
            label: "Close",
            disabled: true,
            onPress: set(count + 1),
          }),
          Text(h).children(pressed(count))
        ),
    },
  }),
};

export const SpinnerCases = sampleCases("Spinner", {
  sizes: (h) =>
    Stack(h, { direction: "row", gap: 12, align: "center" }).children(
      Spinner(h, { size: "sm" }),
      Spinner(h, { size: "md" }),
      Spinner(h, { size: "lg", tone: "accent" })
    ),
  withLabel: (h) => Spinner(h, { label: "Loading positions" }),
  delayed: (h) => Spinner(h, { label: "Loading positions", delayed: true }),
});

export const SkeletonCases = sampleCases("Skeleton", {
  line: (h) => Skeleton(h, { shape: "line" }),
  lineDisplay: (h) =>
    Skeleton(h, { shape: "line", variant: "display", width: "half" }),
  rectPanel: (h) => Skeleton(h, { shape: "rect", height: "panel" }),
  rectSection: (h) => Skeleton(h, { shape: "rect", height: "section" }),
  rectCta: (h) => Skeleton(h, { shape: "rect", height: "cta" }),
  circle: (h) => Skeleton(h, { shape: "circle", size: "lg" }),
  pills: (h) =>
    Stack(h, { direction: "row", gap: 8, align: "center" }).children(
      Skeleton(h, { shape: "pill", width: "sm" }),
      Skeleton(h, { shape: "pill", width: "md" })
    ),
  skeletons: (h) =>
    Stack(h, { direction: "row", gap: 12, align: "center" }).children(
      Skeleton(h, { shape: "circle", size: "md" }),
      Stack(h, { gap: 4, grow: true }).children(
        Skeleton(h, { shape: "line", variant: "heading", width: "half" }),
        Skeleton(h, { shape: "line", variant: "caption", width: "quarter" })
      )
    ),
});
