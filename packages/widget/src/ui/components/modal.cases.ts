import type { Html } from "effect/ui/html";

import {
  Button,
  EmbeddedPage,
  Modal,
  Select,
  type SelectOption,
  Stack,
  Text,
} from "../index.ts";
import {
  PopupCaseMessage,
  type PopupSample,
  popupCases,
} from "../overlays/popup-cases.ts";

type H = Html.H<PopupCaseMessage>;

const networks: ReadonlyArray<SelectOption> = [
  { value: "ethereum", label: "Ethereum" },
  { value: "solana", label: "Solana" },
];

/** The button a Feature opens its Modal from. */
const opener = (h: H) =>
  Button(h, {
    label: "Open details",
    variant: "secondary",
    testId: "opener",
    onPress: PopupCaseMessage.ChangedOpen({ open: true }),
  });

const onEmit = {
  RequestedClose: () => PopupCaseMessage.ChangedOpen({ open: false }),
  PressedBack: () => PopupCaseMessage.Pressed({ action: "back" }),
};

const paragraphs = (h: H, count: number) =>
  Array.from({ length: count }, (_, index) =>
    Text(h, { as: "p" }).children(
      `Paragraph ${index + 1}: rewards accrue every epoch and compound when restaked.`
    )
  );

const details: PopupSample = (h, { open }) =>
  Stack(h, { gap: 8 }).children(
    opener(h),
    Modal(h, {
      props: {
        open,
        title: "Reward details",
        description: "How rewards are paid out.",
        closeLabel: "Close",
        testId: "modal",
        titleTestId: "modal-title",
        closeTestId: "modal-close",
      },
      onEmit,
      slots: {
        body: Text(h, { as: "p" }).children("Rewards are paid every epoch."),
        footer: Button(h, {
          label: "Got it",
          onPress: PopupCaseMessage.ChangedOpen({ open: false }),
        }),
      },
    })
  );

const withBack: PopupSample = (h, { open }) =>
  Modal(h, {
    props: {
      open,
      title: "Choose a validator",
      closeLabel: "Close",
      back: { label: "Back", testId: "modal-back" },
      size: "picker",
      bodyTestId: "modal-body",
    },
    onEmit,
    slots: { body: Text(h, { as: "p" }).children("Validators") },
  });

const longBody: PopupSample = (h, { open }) =>
  Modal(h, {
    props: {
      open,
      title: "Terms",
      closeLabel: "Close",
      bodyTestId: "modal-body",
      initialFocus: "dialog",
    },
    onEmit,
    slots: {
      body: paragraphs(h, 30),
      footer: Button(h, {
        label: "Accept",
        onPress: PopupCaseMessage.ChangedOpen({ open: false }),
      }),
    },
  });

const pageSized: PopupSample = (h, { open }) =>
  Stack(h, { gap: 8 }).children(
    opener(h),
    Modal(h, {
      props: {
        open,
        title: "Verification",
        closeLabel: "Close",
        size: "page",
        testId: "modal",
      },
      onEmit,
      slots: {
        body: EmbeddedPage(h, {
          src: "about:blank",
          title: "Verification page",
          testId: "embedded-page",
        }),
      },
    })
  );

/** A wallet's own modal over it: the Modal steps aside and comes back. */
const steppingAside: PopupSample = (h, { open, aside }) =>
  Stack(h, { gap: 8 }).children(
    opener(h),
    Modal(h, {
      props: {
        open,
        suspended: aside,
        title: "Connect a wallet",
        closeLabel: "Close",
        testId: "modal",
      },
      onEmit,
      slots: {
        body: Button(h, {
          label: "Open the wallet's modal",
          onPress: PopupCaseMessage.ChangedAside({ aside: true }),
        }),
      },
    }),
    // Stands in for the SDK modal, which the page shows over the Widget.
    aside &&
      Button(h, {
        label: "Close the wallet's modal",
        testId: "wallet-modal-close",
        onPress: PopupCaseMessage.ChangedAside({ aside: false }),
      })
  );

/** A Select's list opens above the Modal it sits in. */
const withSelect: PopupSample = (h, { open, nestedOpen, value }) =>
  Modal(h, {
    props: { open, title: "Choose a network", closeLabel: "Close" },
    onEmit,
    slots: {
      body: Select(h, {
        options: networks,
        value,
        open: nestedOpen,
        onOpenChange: (next) =>
          PopupCaseMessage.ChangedNestedOpen({ open: next }),
        onValueChange: (next) => PopupCaseMessage.Picked({ value: next }),
        label: "Network",
        closeLabel: "Close the list",
        testId: "network",
      }),
    },
  });

export const ModalCases = popupCases("Modal", {
  closed: { view: details },
  open: { open: true, view: details },
  back: { open: true, view: withBack },
  scrolls: { open: true, view: longBody },
  page: { open: true, view: pageSized },
  pageClosed: { view: pageSized },
  steppedAside: { view: steppingAside },
  withSelect: { open: true, value: "ethereum", view: withSelect },
});
