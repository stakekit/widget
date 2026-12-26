/**
 * One transaction per wallet family as the Yield API sends it in
 * `unsignedTransaction`. Tron's is a mainnet stake and Cardano's a signed
 * payment from the API's own tests, both without their signatures; the others
 * are encoded with the libraries the API uses. Polkadot's carries Asset Hub's
 * genesis hash and runtime version, asked from the network.
 */

/** Stakes 1 ETH with Lido. */
export const evmPayload =
  '{"from":"0x1111111111111111111111111111111111111111","gasLimit":"98765","value":"1000000000000000000","to":"0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84","data":"0xa1903eab0000000000000000000000000000000000000000000000000000000000000000","nonce":7,"type":2,"maxFeePerGas":"24000000000","maxPriorityFeePerGas":"1000000000","chainId":1}';

/** `SignDoc` hex: delegates 1 ATOM. */
export const cosmosPayload =
  "0aa1010a9e010a232f636f736d6f732e7374616b696e672e763162657461312e4d736744656c656761746512770a2d636f736d6f7331327a30687071786a337478616638357a6c6c61377a71666670376e39736c3877343236636d641234636f736d6f7376616c6f70657231736a6c6c736e72616d74673365777871777772776a78666763346e3465663975326c636e6a301a100a057561746f6d12073130303030303012670a500a460a1f2f636f736d6f732e63727970746f2e736563703235366b312e5075624b657912230a2102341a703cefaeda43a3244b6743b042d4f29be7448812f5461e369b651ae61bed12040a020801180a12130a0d0a057561746f6d12043735303010e0a7121a0b636f736d6f736875622d342087ad4b";

/** Hex of a legacy transaction delegating a stake account, before signing. */
export const solanaPayload =
  "0100000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000010006088a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5ced4928c628d1c2c6eae90338905995612959273a5c63f93636c14614ac8737d15dcabc16a5a668d0e27d47f5adbbc71e231446b03b204ea4a09175971d1f4b520306466fe5211732ffecadba72c39be7bc8ce5bbc5f7126b2c439b3a4000000006a1d8179137542a983437bdfe2a7ab2557f535c8a78722b68a49dc00000000006a1d817a502050b680791e6ce6db88e1e5b7150f61fc6790a4eb4d10000000006a7d51718c774c928566398691d5eb68b5eb8a39b4b6d5c73555b210000000006a7d517193584d0feed9bb3431d13206be544281b57b8566cc5375ff4000000c49ae77603782054f17a9decea43b444eba0edb12c6f1d31c6e0e4a84bf052eb0203000903204e00000000000004060102060705000402000000";

/** The account that pays for and signs `solanaPayload`, by its test seed. */
export const solanaPayerSeed = new Uint8Array(32).fill(1);

/** Mainnet `FreezeBalanceV2Contract` of 2 TRX for energy. */
export const tronPayload =
  '{"visible":false,"txID":"431a4257bedf3a45c215428a7544f2fcb90edbb4cdb1b752fc62dd4a317d83dd","raw_data":{"contract":[{"parameter":{"value":{"resource":"ENERGY","frozen_balance":2000000,"owner_address":"41d4aa52d964a2155ad8cebca6ddddf6a22b4cc442"},"type_url":"type.googleapis.com/protocol.FreezeBalanceV2Contract"},"type":"FreezeBalanceV2Contract"}],"ref_block_bytes":"2f66","ref_block_hash":"a024594a1e8b5491","expiration":1784724489000,"timestamp":1784724429000},"raw_data_hex":"0a022f662208a024594a1e8b549140a886facef8335a59083612550a34747970652e676f6f676c65617069732e636f6d2f70726f746f636f6c2e467265657a6542616c616e63655632436f6e7472616374121d0a1541d4aa52d964a2155ad8cebca6ddddf6a22b4cc4421080897a180170c8b1f6cef833"}';

/** Deposits 10,001 TON into a nominator pool, with its `d` comment. */
export const tonPayload =
  '{"seqno":"12","message":"te6cckEBAQEAPQAAdmJ/kSzKyLpBQjqA0JLCoKw/ye1AyTZnFEXDpKeQmp0xemmwSMRQa1AAAAAAAAAAAAAAAAAAAAAAAABkFRE+Uw=="}';

/** Transaction XDR calling a Soroban vault's `deposit`. */
export const stellarPayload =
  "AAAAAgAAAADjcmgwoLYMtfUshEz/zU7tZeulwVXomyZBFWJyTnHlRAAAAGQAAL3e/WwbNQAAAAEAAAAAAAAAAAAAAABrK02AAAAAAAAAAAEAAAAAAAAAGAAAAAAAAAABJbT82FmuwvpjSEOMSJs8PBDJi20hvk/TyzDLaJU++XcAAAAHZGVwb3NpdAAAAAACAAAACgAAAAAAAAAAAAAAAACYloAAAAASAAAAAAAAAADjcmgwoLYMtfUshEz/zU7tZeulwVXomyZBFWJyTnHlRAAAAAAAAAAAAAAAAA==";

/** CBOR hex with an empty witness set and auxiliary data. */
export const cardanoPayload =
  "84a400d901028182582032390414550e061d0506a69b7e7354ccaf53757288fec6d47e780712e68c3d2300018282583901dfc8eaebbc0e5f858cc85cafe91dfc19b13b435812cc4b8ba20ee1af0a8d2f8719f00bac439543c1b45570a7957fc42bfd9417583c59898c1a001e848082583901dfc8eaebbc0e5f858cc85cafe91dfc19b13b435812cc4b8ba20ee1af0a8d2f8719f00bac439543c1b45570a7957fc42bfd9417583c59898c1a00777aab021a00029755075820bdaa99eb158414dea0a91d6c727e2268574b23efe6e08ab3b841abe8059a030ca0f5d90103a0";

/** The genesis hash of Polkadot's Asset Hub, whose runtime is `statemint`. */
export const assetHubGenesisHash =
  "0x68d56f15f85d3136970ec16946040bc1752654e906147f7e43e9d539d7c3de2f";

/** `nominationPools.bondExtra` on Asset Hub; its metadata is cut to the magic number. */
export const polkadotPayload = JSON.stringify({
  tx: {
    address: "15oF4uVJwmo4TdGW7VfQxNLavjCXviqxT9S1MgbjMNHr6Sp5",
    blockHash:
      "0x4e0a4cd6d1b1c1f0a0dd3b9ccf0b4ed0a0bdc8c2d1a0f5a2b3e7a68e05f0a9d1",
    blockNumber: "0x00b2d05e",
    era: "0xe500",
    genesisHash: assetHubGenesisHash,
    metadataRpc: "0x6d657461",
    method: "0x50010000e40b54020000000000000000000000",
    nonce: "0x00000003",
    signedExtensions: [
      "CheckNonZeroSender",
      "CheckSpecVersion",
      "CheckTxVersion",
      "CheckGenesis",
      "CheckMortality",
      "CheckNonce",
      "CheckWeight",
      "ChargeAssetTxPayment",
      "CheckMetadataHash",
    ],
    specVersion: "0x001e9fda",
    tip: "0x00000000000000000000000000000000",
    transactionVersion: "0x0000000f",
    version: 4,
  },
  specName: "statemint",
  specVersion: 2007002,
  metadataRpc: "0x6d657461",
});
