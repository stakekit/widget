/**
 * Installs the packed widget where the example hosts link it
 * (`packages/examples-next/.packed/widget`), for running an example by hand.
 * Run after `build`; `test:smoke` does this itself.
 */
import { installPackedPackage } from "../pack.ts";
import { packedWidgetDirectory } from "./example-hosts.ts";

await installPackedPackage(packedWidgetDirectory);
console.log(`Installed the packed widget in ${packedWidgetDirectory}`);
