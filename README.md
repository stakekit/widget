# Yield Widget

`@stakekit/widget` embeds staking, yield positions and borrowing in your app.
Use the `<yield-widget>` custom element in any framework or plain HTML. It
renders into its own shadow root. There's no stylesheet to import and no
React runtime required.

Replacing `SKApp` or `renderSKWidget`? See [Migrating from 0.0.x to 1.0](packages/widget/MIGRATION.md).

## Quick start

```sh
pnpm add @stakekit/widget@^1
```

In your HTML:

```html
<yield-widget>
  <button slot="footer" type="button" id="contact-support">
    Contact support
  </button>
</yield-widget>
<script type="module" src="/src/main.ts"></script>
```

In `src/main.ts`:

```ts
import "@stakekit/widget/define";

const widget = document.querySelector("yield-widget")!;
widget.addEventListener("yield-track", ({ detail }) => {
  if (detail.event === "Connected wallet") {
    console.log(detail.properties.address);
  }
});
widget.config = {
  apiKey: "your-api-key",
  layout: "dashboard",
  appearance: { colorScheme: "dark" },
};

document
  .querySelector("#contact-support")!
  .addEventListener("click", () => widget.openHelp("getInTouch"));
```

Only `apiKey` is required. The default layout is `compact`. For Borrow, use
`layout: "dashboard"` and `borrowEnabled: true`. To change a live setting,
call `widget.update({ language: "fr" })`. Assigning `config` again replaces
all settings rather than patching them.

## Choose an entry point

- `@stakekit/widget/define` registers the element and types the tag for DOM
  queries. Import it in the browser before your framework renders the widget.
- `@stakekit/widget` has no side effects. Import types, chain and yield
  constants, or call `defineYieldWidget()` yourself to register the element.
- `@stakekit/widget/react` provides React 19 JSX types only. Use
  `import type {} from "@stakekit/widget/react"` alongside `/define`.

Without a bundler, load the module from a CDN:

```html
<yield-widget api-key="your-api-key"></yield-widget>
<script
  type="module"
  src="https://unpkg.com/@stakekit/widget@1/dist/yield-widget.js"
></script>
```

If you self-host, deploy `yield-widget.js` with the `chunks/` and `assets/`
folders from the same `dist`, keeping their layout. With a bundler, deploy all
emitted chunks. Some pages load on first use.

Supported browsers: Safari 17, Chrome 114, Firefox 125 and later. Only one
widget runs per document. Remove it before mounting another; a second
concurrent widget shows a notice and emits `yield-error`.

## Integration guides

- [Configuration](docs/configuration.md): properties, attributes, live updates,
  URL parameters, events, methods, slots and styling.
- [External providers](docs/external-providers.md): use a host-managed wallet,
  handle transactions and approvals, and enable Borrow or confidential vaults.
- [Framework setup](docs/configuration.md#frameworks): client-only rendering,
  React hydration, Angular and Vue. React does not set `config` when hydrating
  server HTML. In Next.js use `next/dynamic` with `ssr: false`.

The [example hosts](packages/examples) run against the built widget in CI:
[React 19 with Vite](packages/examples/with-vite),
[Next.js](packages/examples/with-nextjs), [Angular](packages/examples/with-angular),
[plain HTML](packages/examples/with-html) and [CDN](packages/examples/with-cdn).
The package's `customElements` field points editors to the Custom Elements
Manifest for completion and type hints.

## Development

```sh
mise install
mise exec -- pnpm install
mise run dev
```

The [playground](packages/widget/playground) on port 5174 connects to the real
API. Configure the widget from its panel or a page link, try the slots and
methods, and inspect `yield-*` events. API key and URL overrides stay in
localStorage, not the link. Defaults come from `VITE_API_KEY`, `VITE_API_URL`,
`VITE_YIELDS_API_URL` and `VITE_BORROW_API_URL` (see
[`.env.example`](packages/widget/.env.example)).

The **scripted** wallet returns fake hashes without signing. **Injected** uses
`window.ethereum` and can sign and broadcast real transactions. Run
`skDev.wallet.help()` in the console to control responses, accounts and chains.

`?gallery` shows Design System Cases. On the dev server, `?devtools` mounts
the root directly instead of going through the element. The playground also
builds as the preview website.

See [AGENTS.md](AGENTS.md) for contributor guidance and checks, and
[Releases](docs/releases.md) for publishing.
