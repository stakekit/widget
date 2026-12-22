import { Effect } from "effect";

/** Ends once the document is complete; at once where there is no document. */
export const pageLoaded = Effect.callback<void>((resume) => {
  if (typeof document === "undefined" || document.readyState === "complete") {
    resume(Effect.void);
    return;
  }
  const onReadyStateChange = () => {
    if (document.readyState !== "complete") return;
    document.removeEventListener("readystatechange", onReadyStateChange);
    resume(Effect.void);
  };
  document.addEventListener("readystatechange", onReadyStateChange);
  return Effect.sync(() =>
    document.removeEventListener("readystatechange", onReadyStateChange)
  );
});

/**
 * What an extension injected, as `read` finds it on the page. An extension may
 * inject after the widget starts, so its absence is final only once the page
 * has loaded.
 */
export const injectedOncePageLoaded = <A>(
  read: () => A | undefined
): Effect.Effect<A | undefined> =>
  Effect.suspend(() => {
    const injected = read();
    return injected === undefined
      ? pageLoaded.pipe(Effect.map(read))
      : Effect.succeed(injected);
  });
