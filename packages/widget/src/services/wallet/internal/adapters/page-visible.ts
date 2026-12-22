import { type Duration, Effect } from "effect";

/** Ends once the page is shown, or `hidden`. Without a document it is shown. */
const untilPage = (state: "hidden" | "shown") =>
  Effect.callback<void>((resume) => {
    if (typeof document === "undefined") {
      if (state === "shown") resume(Effect.void);
      return;
    }
    const hidden = state === "hidden";
    if (document.hidden === hidden) {
      resume(Effect.void);
      return;
    }
    const onVisibilityChange = () => {
      if (document.hidden !== hidden) return;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      resume(Effect.void);
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return Effect.sync(() =>
      document.removeEventListener("visibilitychange", onVisibilityChange)
    );
  });

/** Ends once the page has been shown for `duration` without a break. */
export const pageShownFor = (duration: Duration.Duration) =>
  untilPage("shown").pipe(
    Effect.andThen(
      Effect.raceFirst(
        Effect.as(Effect.sleep(duration), true),
        Effect.as(untilPage("hidden"), false)
      )
    ),
    Effect.repeat({ until: (uninterrupted) => uninterrupted }),
    Effect.asVoid
  );
