import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

// `svelte-package` ships .svelte files as JavaScript: Svelte 5 would strip the
// types itself, but older tooling in a host may not read `lang="ts"`.
export default {
  preprocess: vitePreprocess({ script: true }),
};
