import { Brand, Schema } from "effect";

import { exactZero } from "../finance/exact.ts";
import { ValidatorAddress } from "../identity/identifiers.ts";
import type { Network } from "../network/network.ts";
import {
  type EarnValidator,
  validatorAddressIdentities,
  validatorAddressIdentity,
} from "./validator.ts";
import type { EarnYieldWithProvider } from "./yield-schema.ts";
import { isBittensorStaking } from "./yield.ts";

export type ValidatorsConfig = ReadonlyMap<
  Network | "*",
  Readonly<{
    allowed?: ReadonlySet<string>;
    blocked?: ReadonlySet<string>;
    /** In rank order when `preferredOrder` is `"listed"`. */
    preferred?: ReadonlyArray<string>;
    mergePreferredWithDefault: boolean;
    preferredOnly: boolean;
    preferredOrder: "rewardRate" | "listed";
  }>
>;

type NetworkPolicy = Parameters<Parameters<ValidatorsConfig["forEach"]>[0]>[0];

/** An Eligible Validator; only a yield's Validator Policy makes one. */
export type EligibleValidator = EarnValidator &
  Brand.Brand<"EligibleValidator">;
const eligibleValidator = Brand.nominal<EligibleValidator>();

/**
 * How a validator list meets a network's Validator Policy. `named` holds the
 * addresses the policy names, which the directory's pages may never reach;
 * `fromDirectory` says which directory validators join them: every one, only
 * the API's Preferred Validators, or none when the named ones are the whole
 * list.
 */
type ValidatorPolicyListing = Readonly<{
  fromDirectory: "all" | "preferred" | "none";
  named: ReadonlyArray<ValidatorAddress>;
}>;

/**
 * How Eligible Validators are ordered; the ones the policy ranks lead both
 * rankings. `preferredFirst`: the other Preferred Validators next, each group
 * otherwise as given. `rewardRate`: the rest by Validator Reward Rate, highest
 * first. `given`: as given, for validators the user chose.
 */
type EligibleOrder = "preferredFirst" | "rewardRate" | "given";

/** The Validator Policy as it applies to one yield. */
export type ValidatorPolicy = Readonly<{
  yieldId: EarnYieldWithProvider["id"];
  listing: ValidatorPolicyListing;
  /** The Eligible Validators among these, each once. */
  eligible: (
    validators: ReadonlyArray<EarnValidator>,
    order: EligibleOrder
  ) => ReadonlyArray<EligibleValidator>;
}>;

const isValidatorAddress = Schema.is(ValidatorAddress);

const listingOf = (policy: NetworkPolicy | null): ValidatorPolicyListing => {
  if (!policy) return { fromDirectory: "all", named: [] };

  // Allowed addresses hold every preferred one that is eligible.
  const named = [...(policy.allowed ?? policy.preferred ?? [])]
    .filter((address) => !policy.blocked?.has(address))
    .filter(isValidatorAddress);
  if (policy.allowed) return { fromDirectory: "none", named };
  if (!policy.preferredOnly) return { fromDirectory: "all", named };
  return {
    fromDirectory: policy.mergePreferredWithDefault ? "preferred" : "none",
    named,
  };
};

/** Each validator once, where it first appears. */
const uniqueValidators = (validators: ReadonlyArray<EarnValidator>) => {
  const seen = new Set<string>();
  return validators.filter(({ key }) => {
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** The validators the policy leaves, marked preferred as it says. */
const allowedBy = (
  policy: NetworkPolicy | null,
  validators: ReadonlyArray<EarnValidator>
): ReadonlyArray<EarnValidator> => {
  if (!policy) return validators;
  // A wildcard policy must be normalized against the concrete network.
  const identities = (addresses: Iterable<string> | undefined) =>
    addresses && new Set(validatorAddressIdentities(addresses));
  const allowed = identities(policy.allowed);
  const blocked = identities(policy.blocked);
  const named = identities(policy.preferred);

  return validators.flatMap((validator) => {
    const identity = validatorAddressIdentity(validator.address);
    if (allowed && !allowed.has(identity)) return [];
    if (blocked?.has(identity)) return [];
    const preferred =
      !!named?.has(identity) ||
      (policy.mergePreferredWithDefault && !!validator.preferred);
    return policy.preferredOnly && !preferred
      ? []
      : [{ ...validator, preferred }];
  });
};

/**
 * Compares validators by where the policy ranks them: ranked ones first, in
 * its order; unranked ones tie. A policy ranks only the Preferred Validators
 * it names, and only when it lists them in rank order.
 */
const comparePolicyRank = (
  policy: NetworkPolicy | null
): ((first: EarnValidator, second: EarnValidator) => number) => {
  if (policy?.preferredOrder !== "listed") return () => 0;
  const ranks = new Map(
    validatorAddressIdentities(policy.preferred ?? []).map((identity, rank) => [
      identity,
      rank,
    ])
  );
  const rankOf = ({ address, preferred }: EarnValidator) =>
    preferred ? ranks.get(validatorAddressIdentity(address)) : undefined;

  return (first, second) => {
    const firstRank = rankOf(first);
    const secondRank = rankOf(second);
    if (firstRank === undefined) return secondRank === undefined ? 0 : 1;
    if (secondRank === undefined) return -1;
    return firstRank - secondRank;
  };
};

const byPreferred = (first: EarnValidator, second: EarnValidator) =>
  Number(!!second.preferred) - Number(!!first.preferred);

const byRewardRate = (first: EarnValidator, second: EarnValidator) =>
  (second.rewardRate?.total ?? exactZero()).comparedTo(
    first.rewardRate?.total ?? exactZero()
  ) ?? 0;

const ordered = (
  policy: NetworkPolicy | null,
  validators: ReadonlyArray<EarnValidator>,
  order: EligibleOrder
): ReadonlyArray<EarnValidator> => {
  if (order === "given") return validators;
  const byPolicyRank = comparePolicyRank(policy);
  return validators.toSorted(
    order === "preferredFirst"
      ? (first, second) =>
          byPreferred(first, second) || byPolicyRank(first, second)
      : (first, second) =>
          byPolicyRank(first, second) || byRewardRate(first, second)
  );
};

/** What the host's configuration makes of a yield's validators. */
export const policyFor = (
  validatorsConfig: ValidatorsConfig,
  { id: yieldId, token: { network } }: EarnYieldWithProvider
): ValidatorPolicy => {
  // A network's own policy, else the wildcard one.
  const policy =
    validatorsConfig.get(network) ?? validatorsConfig.get("*") ?? null;
  return {
    yieldId,
    listing: listingOf(policy),
    eligible: (validators, order) => {
      const allowed = allowedBy(policy, uniqueValidators(validators));
      const offered = isBittensorStaking(yieldId)
        ? allowed.filter(({ name }) => name?.match(/yuma/i))
        : allowed;
      return ordered(policy, offered, order).map((validator) =>
        eligibleValidator(validator)
      );
    },
  };
};
