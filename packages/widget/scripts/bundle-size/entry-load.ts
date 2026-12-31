/**
 * The JavaScript a host downloads before an entry runs, read from the Vite
 * build manifest (`dist/.vite/manifest.json`).
 */

type ManifestChunk = Readonly<{
  file: string;
  imports?: ReadonlyArray<string>;
}>;

export type BuildManifest = Readonly<Record<string, ManifestChunk>>;

/**
 * The entry's file and every chunk it reaches through static imports. Chunks
 * behind `import()` load on demand, so they are left out.
 */
export const entryLoadFiles = (
  manifest: BuildManifest,
  entry: string
): ReadonlySet<string> => {
  if (manifest[entry] === undefined) {
    throw new Error(`The build manifest has no chunk for ${entry}.`);
  }
  const files = new Set<string>();
  const visited = new Set<string>();
  const pending = [entry];
  for (let key = pending.pop(); key !== undefined; key = pending.pop()) {
    const chunk = manifest[key];
    if (chunk === undefined || visited.has(key)) continue;
    visited.add(key);
    files.add(chunk.file);
    pending.push(...(chunk.imports ?? []));
  }
  return files;
};

/** The build manifest of `dist`, from `build:package`. */
export const readManifest = async (
  read: (file: string) => Promise<string>
): Promise<BuildManifest> => JSON.parse(await read(".vite/manifest.json"));
