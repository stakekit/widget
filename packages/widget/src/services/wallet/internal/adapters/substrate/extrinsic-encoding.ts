import { TypeRegistry } from "@polkadot/types";
import type { SignerPayloadJSON } from "@polkadot/types/types";
import { Hex } from "effect/encoding";

export const encodeSignedExtrinsic = ({
  metadataRpc,
  signature,
  tx,
}: {
  readonly metadataRpc: string;
  readonly signature: `0x${string}`;
  readonly tx: SignerPayloadJSON;
}): string => {
  const registry = new TypeRegistry();

  registry.setMetadata(registry.createType("Metadata", metadataRpc));

  const extrinsic = registry.createType(
    "Extrinsic",
    { method: tx.method },
    { version: tx.version }
  );

  extrinsic.addSignature(tx.address, signature, tx);

  return `0x${Hex.encode(extrinsic.toU8a())}`;
};
