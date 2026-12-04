/**
 * The oldest Ledger Live that signs the Ledger Live Transactions the widget
 * derives. A release, never a prerelease.
 */
export const minimumLedgerLiveVersion = "4.24.0";

const parseVersion = (version: string) => {
  const match =
    /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(
      version.trim()
    );
  return match
    ? {
        core: [Number(match[1]), Number(match[2]), Number(match[3])],
        prerelease: match[4] !== undefined,
      }
    : null;
};

const minimum = parseVersion(minimumLedgerLiveVersion)?.core ?? [];

/**
 * Whether the Ledger Live version that `wallet.info` reports is at least
 * `minimumLedgerLiveVersion`, by semantic versioning: a prerelease of the
 * minimum comes before it, and build metadata is ignored. A version that
 * does not parse is not.
 */
export const isSupportedLedgerLiveVersion = (version: string): boolean => {
  const parsed = parseVersion(version);
  if (!parsed) return false;

  for (const [index, part] of parsed.core.entries()) {
    const required = minimum[index] ?? 0;
    if (part !== required) return part > required;
  }
  return !parsed.prerelease;
};
