/** Loaded in Node by the `renderOnServer` browser command. */
import { render as renderComponent } from "svelte/server";

import YieldWidget from "../../src/yield-widget.svelte";
import { props } from "./props.ts";

export const render = (): Promise<string> =>
  Promise.resolve(renderComponent(YieldWidget, { props }).body);
