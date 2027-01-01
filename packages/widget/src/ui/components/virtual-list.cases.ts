import {
  Box,
  Button,
  CopyButton,
  ListRow,
  Text,
  VirtualList,
} from "../index.ts";
import { PopupCaseMessage, popupCases } from "../overlays/popup-cases.ts";

type Validator = Readonly<{ id: string; name: string }>;

const validators = (
  count: number,
  prefix = "Validator"
): ReadonlyArray<Validator> =>
  Array.from({ length: count }, (_, index) => ({
    id: `${prefix}-${index}`,
    name: `${prefix} ${index + 1}`,
  }));

export const VirtualListCases = popupCases("VirtualList", {
  items: {
    view: (h, { pressed }) =>
      Box(h, { width: "full" }).children(
        VirtualList(h, {
          label: "Validators",
          items: validators(500),
          getKey: ({ id }) => id,
          renderItem: ({ name }) =>
            Box(h, { paddingBlock: 12, paddingInline: 12 }).children(
              Text(h).children(name)
            ),
          estimateSize: 44,
          maxHeight: "md",
          hasMore: true,
          onEndReached: PopupCaseMessage.Pressed({ action: "end" }),
        }),
        Text(h, { tone: "muted" })
          .attr("data-testid", "pressed")
          .children(pressed.join(", "))
      ),
  },
  stickyGroups: {
    view: (h) =>
      VirtualList(h, {
        label: "Yields",
        groups: ["Ethereum", "Solana", "Cosmos"].map((network) => ({
          key: network,
          label: network,
          caption: "from 2.1%",
          items: validators(40, network),
        })),
        stickyHeaders: true,
        getKey: ({ id }) => id,
        renderItem: ({ name }) =>
          Box(h, { paddingBlock: 12, paddingInline: 12 }).children(
            Text(h).children(name)
          ),
        estimateSize: 44,
        maxHeight: "md",
      }),
  },
  listbox: {
    value: "Ethereum-1",
    view: (h, { value }) =>
      VirtualList(h, {
        label: "Tokens",
        listRole: "listbox",
        listId: "tokens",
        groups: ["Ethereum", "Solana"].map((network) => ({
          key: network,
          label: network,
          items: validators(20, network),
        })),
        stickyHeaders: true,
        getKey: ({ id }) => id,
        renderOption: ({ id, name }, index) =>
          ListRow(h, {
            title: name,
            option: {
              id: `token-${id}`,
              selected: id === value,
              active: index === 0,
              onSelect: PopupCaseMessage.Picked({ value: id }),
              groupLabel: id.split("-")[0],
            },
          }),
        estimateSize: 44,
        maxHeight: "md",
      }),
  },
  listboxActions: {
    view: (h, { value }) =>
      VirtualList(h, {
        label: "Validators",
        listRole: "listbox",
        items: validators(60),
        getKey: ({ id }) => id,
        renderOption: ({ id, name }, index) =>
          ListRow(h, {
            title: name,
            details: [
              {
                label: "Address",
                value: `${id}-address`,
                copy: {
                  value: `${id}-address`,
                  label: "Copy address",
                  copiedLabel: "Copied",
                },
              },
            ],
            option: {
              id: `validator-${id}`,
              selected: id === value,
              active: index === 0,
              onSelect: PopupCaseMessage.Picked({ value: id }),
            },
          }),
        // Over each option's address, outside the listbox.
        renderActions: ({ id }, index) => [
          CopyButton(h, {
            key: `copy:${id}`,
            props: {
              value: `${id}-address`,
              label: "Copy address",
              copiedLabel: "Copied",
              tabbable: index === 0,
            },
          }),
        ],
        estimateSize: 80,
        maxHeight: "md",
      }),
  },
  loadingMore: {
    view: (h) =>
      VirtualList(h, {
        label: "Activity",
        items: validators(3, "Action"),
        getKey: ({ id }) => id,
        renderItem: ({ name }) => Text(h).children(name),
        estimateSize: 24,
        loadingMore: true,
        loadingMoreLabel: "Loading more",
        maxHeight: "sm",
      }),
  },
  // Its pages bring no row it may show, so the list never fills; each ends
  // loaded or failed by its button.
  emptyPages: {
    view: (h, { pressed }) => {
      const last = pressed.at(-1);
      return Box(h, { width: "full" }).children(
        VirtualList(h, {
          label: "Validators",
          items: validators(3),
          getKey: ({ id }) => id,
          renderItem: ({ name }) => Text(h).children(name),
          estimateSize: 24,
          maxHeight: "sm",
          hasMore: last !== "failed",
          loadingMore: last === "end",
          loadingMoreLabel: "Loading more",
          onEndReached: PopupCaseMessage.Pressed({ action: "end" }),
        }),
        ...["loaded", "failed"].map((action) =>
          Button(h, {
            label: action,
            testId: action,
            onPress: PopupCaseMessage.Pressed({ action }),
          })
        ),
        Text(h, { tone: "muted" })
          .attr("data-testid", "pressed")
          .children(pressed.join(", "))
      );
    },
  },
});
