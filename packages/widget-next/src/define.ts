/**
 * `@stakekit/widget/define` and the CDN file (`dist/yield-widget.js`):
 * defines `<yield-widget>` on import. Its declaration brings the
 * `HTMLElementTagNameMap` entry.
 */
import "./public-api/element.js";
import { defineYieldWidget } from "./app/element/define.ts";

defineYieldWidget();
