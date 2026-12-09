/**
 * The Design System Cases the `?gallery` page shows. Issue 07 fills the list
 * from the Design System's `*.cases.ts`.
 */
import type { BrowserCase } from "effect/ui/html/testing";
import type { Case } from "effect/ui/testing";

/** One named state of a Design System part. */
export type GalleryCase = Readonly<{
  part: string;
  name: string;
  case: Parameters<typeof BrowserCase.mount<Case.AnyComponent, never>>[0];
}>;

export const galleryCases: ReadonlyArray<GalleryCase> = [];
