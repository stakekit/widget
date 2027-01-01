/** The error a browser throws where a document may not use storage. */
const refuse = () => {
  throw new DOMException(
    "Access is denied for this document.",
    "SecurityError"
  );
};

/**
 * Refuses the page's storage as a sandboxed iframe without
 * `allow-same-origin` does: reading `localStorage` or `sessionStorage` throws,
 * and so does opening an IndexedDB database. Returns how to allow it again.
 */
export const blockPageStorage = () => {
  const replaced = [
    [window, "localStorage", { get: refuse }],
    [window, "sessionStorage", { get: refuse }],
    [IDBFactory.prototype, "open", { value: refuse }],
  ] as const;
  const originals = replaced.map(([owner, name, replacement]) => {
    const original = Object.getOwnPropertyDescriptor(owner, name);
    if (original === undefined) throw new Error(`The page has no ${name}`);
    Object.defineProperty(owner, name, { configurable: true, ...replacement });
    return () => Object.defineProperty(owner, name, original);
  });
  return () => {
    for (const restore of originals) restore();
  };
};

/**
 * Refuses IndexedDB as a browser set to block site data does: `open` returns
 * a request, which fails later. Returns how to allow it again.
 */
export const failPageDatabases = () => {
  const original = Object.getOwnPropertyDescriptor(
    IDBFactory.prototype,
    "open"
  );
  if (original === undefined) throw new Error("The page has no IndexedDB");
  const open = indexedDB.open.bind(indexedDB);
  Object.defineProperty(IDBFactory.prototype, "open", {
    configurable: true,
    value: () => {
      // Aborting the creation of a database fails its request.
      const request = open(crypto.randomUUID());
      request.addEventListener("upgradeneeded", (event) => {
        event.stopImmediatePropagation();
        request.transaction?.abort();
      });
      return request;
    },
  });
  return () => {
    Object.defineProperty(IDBFactory.prototype, "open", original);
  };
};
