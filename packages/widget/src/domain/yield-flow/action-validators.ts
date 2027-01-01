import type { ActionCommand } from "../earn/action-models.ts";
import {
  addressOnlyValidator,
  type EarnValidator,
  validatorAddressIdentity,
} from "../earn/validator.ts";
import type { ValidatorAddress } from "../identity/identifiers.ts";

/**
 * The validators that run an action: each once, by address, and the subnet
 * they run it in where the action names one. The directory lists a validator
 * once per subnet, all at one address.
 */
export type ActionValidators = Readonly<{
  addresses: ReadonlyArray<ValidatorAddress>;
  subnetId?: number | undefined;
}>;

/** The validators a command names. */
export const commandValidators = ({
  arguments: args,
}: ActionCommand): ActionValidators => ({
  addresses: [
    ...new Map(
      [
        ...(args?.validatorAddress ? [args.validatorAddress] : []),
        ...(args?.validatorAddresses ?? []),
      ].map((address) => [validatorAddressIdentity(address), address])
    ).values(),
  ],
  subnetId: args?.subnetId,
});

/**
 * Each of an action's validators as `listed` describes it, or by its address
 * alone when it isn't there: delisted, or its read failed.
 */
export const resolveActionValidators = (
  { addresses, subnetId }: ActionValidators,
  listed: ReadonlyArray<EarnValidator>
): ReadonlyArray<EarnValidator> =>
  addresses.map(
    (address) =>
      listed.find(
        (validator) =>
          validatorAddressIdentity(validator.address) ===
            validatorAddressIdentity(address) &&
          (subnetId === undefined || validator.subnet?.id === subnetId)
      ) ?? addressOnlyValidator(address)
  );
