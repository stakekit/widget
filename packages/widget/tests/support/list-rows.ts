/**
 * What a virtual list shows, frame by frame: how much of its scrolling box
 * its rows cover, and whether it has settled.
 */

/** Waits `count` animation frames. */
export const frames = async (count: number) => {
  for (let left = count; left > 0; left -= 1) {
    const frame = Promise.withResolvers<void>();
    requestAnimationFrame(() => frame.resolve());
    await frame.promise;
  }
};

/**
 * How much of `scroller`'s box the list rows drawn in it (`[data-index]`)
 * cover, from 0 to 1, in tenths: a box with no row in view covers 0.
 */
export const rowsCover = (scroller: Element) => {
  const box = scroller.getBoundingClientRect();
  if (box.height === 0) return 0;
  const spans = [...scroller.querySelectorAll("[data-index]")]
    .map((row) => row.getBoundingClientRect())
    .map(({ top, bottom }) => ({
      top: Math.max(top, box.top),
      bottom: Math.min(bottom, box.bottom),
    }))
    .filter(({ top, bottom }) => bottom > top)
    .sort((a, b) => a.top - b.top);
  let reach = box.top;
  let covered = 0;
  for (const { top, bottom } of spans) {
    covered += Math.max(0, bottom - Math.max(top, reach));
    reach = Math.max(reach, bottom);
  }
  return Math.round((covered / box.height) * 10) / 10;
};

/**
 * Whether `element`'s subtree comes to rest: ten frames pass with no change
 * in it within `windows` such tries. A list still settling its rows rests
 * soon; one caught in a loop of drawing and measuring never does.
 */
export const settles = async (element: Element, windows = 20) => {
  let changes = 0;
  const observer = new MutationObserver((records) => {
    changes += records.length;
  });
  observer.observe(element, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  try {
    for (let tries = 0; tries < windows; tries += 1) {
      changes = 0;
      await frames(10);
      if (changes === 0) return true;
    }
    return false;
  } finally {
    observer.disconnect();
  }
};
