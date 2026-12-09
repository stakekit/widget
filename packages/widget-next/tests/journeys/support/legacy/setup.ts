/**
 * `journeys-legacy` setup, run before the shared `../setup.ts`: the old
 * Widget's Motion animations are skipped unless a journey enables them, and
 * React's console-reported defects fail the test.
 */
import { MotionGlobalConfig } from "motion/react";

import { failOnReactErrors } from "./fail-on-react-errors.ts";

MotionGlobalConfig.skipAnimations = true;
// Before the shared setup's console spies, so they forward to the detecting
// console.error.
failOnReactErrors();
