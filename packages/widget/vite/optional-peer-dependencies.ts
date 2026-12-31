import type { Plugin } from "vite";

// The id Vite gives the stub it bundles for an optional peer dependency that
// is not installed: `__vite-optional-peer-dep:<peer>:<importer>`.
const optionalPeerStub = /__vite-optional-peer-dep:([^:]+):(.+)$/;

/**
 * Fails a build that bundles a missing optional peer dependency.
 *
 * Vite builds such an import into a stub that throws `Could not resolve` when
 * it runs. wagmi's `walletConnect` connector, which the widget used before its
 * own, loaded `@walletconnect/ethereum-provider` this way, so while it was not
 * installed every EVM WalletConnect connection failed in production and no
 * test noticed.
 */
export const optionalPeerDependenciesPlugin = (): Plugin => ({
  name: "optional-peer-dependencies",
  apply: "build",
  generateBundle(_, bundle) {
    const missing = Object.values(bundle).flatMap((output) =>
      output.type === "chunk"
        ? Object.keys(output.modules).flatMap((id) => {
            const [, peer, importer] = optionalPeerStub.exec(id) ?? [];
            return peer && importer
              ? [`${output.fileName}: ${importer} imports ${peer}`]
              : [];
          })
        : []
    );
    if (missing.length > 0) {
      this.error(
        `Optional peer dependencies are not installed:\n${missing.join("\n")}`
      );
    }
  },
});
