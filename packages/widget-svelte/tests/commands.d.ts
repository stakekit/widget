declare module "vitest/browser" {
  interface BrowserCommands {
    /** Renders the module's `render()` in Node, as the host's server does. */
    renderOnServer: (modulePath: string) => Promise<string>;
  }
}

export {};
