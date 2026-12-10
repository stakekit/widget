/**
 * What `perf:compare` injects into each measured page, before the page's own
 * scripts: named DOM conditions on the journeys' test ids, timed by a
 * `MutationObserver` with `performance.now()`. Neither widget is
 * instrumented; the conditions read the light DOM and every open
 * `<yield-widget>` shadow root.
 *
 * `installPageProbe` runs in the page (Playwright serializes it), so it
 * references nothing outside its body.
 */

/** The DOM conditions the measures wait for, with their arguments. */
export type Condition =
  /** Earn's call-to-action is enabled with a token preselected (no wallet). */
  | { readonly _tag: "EarnReady" }
  /** Earn's amount field is ready for typing with the wallet's balance. */
  | { readonly _tag: "EarnReadyWithWallet" }
  /** The amount field shows `digits` and its USD value `usd`. */
  | { readonly _tag: "Amount"; readonly digits: string; readonly usd: string }
  /** The token picker is open with its first row visible. */
  | { readonly _tag: "PickerOpen" }
  /** The token picker lists `rows` rows, the first matching `filter`. */
  | {
      readonly _tag: "PickerFiltered";
      readonly filter: string;
      readonly rows: number;
    }
  /** A button labelled `label` is enabled. */
  | { readonly _tag: "Button"; readonly label: string }
  /** Text containing `text` is shown. */
  | { readonly _tag: "Text"; readonly text: string };

/** The probe the page holds as `window.perfProbe`. */
type PageProbe = {
  /** Starts timing `condition`; resolves once observing. */
  readonly arm: (name: string, condition: Condition) => void;
  /** When `name`'s condition first held, in `performance.now()` time. */
  readonly settled: (name: string, timeoutMs: number) => Promise<number>;
  /** When the last keydown or click reached the page (its event time stamp). */
  readonly lastInput: () => number;
  /** The frame's height changes since navigation: `[time, height]` pairs. */
  readonly frameHeights: () => ReadonlyArray<readonly [number, number]>;
};

declare global {
  interface Window {
    perfProbe: PageProbe;
  }
}

export const installPageProbe = (
  armed: ReadonlyArray<readonly [string, Condition]>
) => {
  const roots = (): Array<Document | ShadowRoot> => [
    document,
    ...[...document.querySelectorAll("yield-widget")].flatMap((host) =>
      host.shadowRoot ? [host.shadowRoot] : []
    ),
  ];
  const queryAll = (selector: string): Array<Element> =>
    roots().flatMap((root) => [...root.querySelectorAll(selector)]);
  const byTestId = (testId: string) =>
    queryAll(`[data-testid="${testId}"]`).at(0);
  const text = (element: Element | undefined) =>
    (element?.textContent ?? "").replace(/\s+/gu, " ").trim();
  const enabledButton = (label: string) =>
    queryAll("button").some(
      (button) =>
        text(button) === label &&
        button instanceof HTMLButtonElement &&
        !button.disabled &&
        button.getAttribute("aria-disabled") !== "true"
    );
  const pickerRows = () =>
    byTestId("select-modal__container")?.querySelectorAll("[role='option']") ??
    [];

  const holds = (condition: Condition): boolean => {
    switch (condition._tag) {
      case "EarnReady":
        return (
          text(byTestId("select-token")) !== "" &&
          enabledButton("Connect wallet")
        );
      case "EarnReadyWithWallet": {
        const input = byTestId("number-input");
        return (
          input instanceof HTMLInputElement &&
          !input.disabled &&
          text(byTestId("select-token")) !== "" &&
          text(byTestId("stake-token-section")).includes("available")
        );
      }
      case "Amount": {
        const input = byTestId("number-input");
        return (
          input instanceof HTMLInputElement &&
          input.value.replace(/\D/gu, "") === condition.digits &&
          text(byTestId("stake-token-section")).includes(condition.usd)
        );
      }
      case "PickerOpen": {
        const first = pickerRows()[0];
        return first !== undefined && first.getBoundingClientRect().height > 0;
      }
      case "PickerFiltered": {
        const rows = pickerRows();
        return (
          rows.length === condition.rows &&
          text(rows[0]).includes(condition.filter)
        );
      }
      case "Button":
        return enabledButton(condition.label);
      case "Text":
        return queryAll("body, [data-sk-root]").some((root) =>
          text(root).includes(condition.text)
        );
    }
  };

  type Pending = {
    readonly condition: Condition;
    at: number | undefined;
    readonly waiters: Array<(at: number) => void>;
  };
  const pending = new Map<string, Pending>();
  const observed = new WeakSet<Node>();
  const frameHeights: Array<readonly [number, number]> = [];
  const resizes = new ResizeObserver((entries) => {
    const now = performance.now();
    for (const entry of entries) {
      frameHeights.push([
        now,
        Math.round(entry.borderBoxSize[0]?.blockSize ?? 0),
      ]);
    }
  });
  const watchedFrames = new WeakSet<Element>();

  const check = () => {
    const now = performance.now();
    for (const root of roots()) {
      if (!observed.has(root)) {
        observed.add(root);
        mutations.observe(root, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
      }
    }
    for (const frame of queryAll("[data-sk-frame]")) {
      if (!watchedFrames.has(frame)) {
        watchedFrames.add(frame);
        resizes.observe(frame);
      }
    }
    for (const entry of pending.values()) {
      if (entry.at !== undefined || !holds(entry.condition)) continue;
      entry.at = now;
      for (const resolve of entry.waiters.splice(0)) resolve(now);
    }
  };
  const mutations = new MutationObserver(check);

  let lastInput = Number.NaN;
  for (const type of ["keydown", "click"]) {
    window.addEventListener(
      type,
      (event) => {
        lastInput = event.timeStamp;
      },
      { capture: true }
    );
  }

  const probe: PageProbe = {
    arm: (name, condition) => {
      pending.set(name, { condition, at: undefined, waiters: [] });
      check();
    },
    settled: (name, timeoutMs) => {
      const entry = pending.get(name);
      if (entry === undefined) {
        return Promise.reject(new Error(`"${name}" was never armed`));
      }
      if (entry.at !== undefined) return Promise.resolve(entry.at);
      const { promise, resolve, reject } = Promise.withResolvers<number>();
      // Cleared once the condition holds: a pending timer would keep its
      // closures alive into the heap the stake flows measure.
      const timer = setTimeout(() => {
        reject(
          new Error(
            `${entry.condition._tag} never held within ${timeoutMs / 1000} s`
          )
        );
      }, timeoutMs);
      entry.waiters.push((at) => {
        clearTimeout(timer);
        resolve(at);
      });
      return promise;
    },
    lastInput: () => lastInput,
    frameHeights: () => frameHeights,
  };
  window.perfProbe = probe;
  // Conditions timed from navigation start; the document observer sees the
  // page build itself from here on.
  for (const [name, condition] of armed) probe.arm(name, condition);
  check();
};
