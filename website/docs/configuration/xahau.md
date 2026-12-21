# Xahau

Use the same wallet connection and transaction API for Xahau mainnet and testnet.
The all-in-one client registers the network presets, wallet configuration and
Xahau signing runtime; no separate protocol import is needed.

Use matching versions of Wallet Kit packages. For a browser-only integration,
see [Load the IIFE Bundle](#load-the-iife-bundle).

## Networks

| Network option | NetworkID | Native asset | Explorer |
|---|---:|---|---|
| `xahau-mainnet` | 21337 | XAH | [Mainnet explorer](https://xahau.xrpl.org/) |
| `xahau-testnet` | 21338 | XAH | [Testnet explorer](https://xahau-testnet.xrpl.org/) |

XAH uses six decimal places: `"1000000"` drops is 1 XAH. The modal footer shows
the selected chain and network, including Testnet; no duplicate badge appears
above the wallet list.

## Quick Start

Install the all-in-one client:

```sh
npm install @xrpl-wallet-kit/client
```

```ts
import { createWalletKit } from "@xrpl-wallet-kit/client";

const kit = createWalletKit({
  network: "xahau-mainnet", // or "xahau-testnet"
  xamanClientId: "YOUR_XAMAN_CLIENT_ID",
  preflight: { maxFeeDrops: "50000" },
  connectButton: "#connect-wallet",
});
```

Mount an element with `id="connect-wallet"` for the wallet picker, or call
`await kit.connect("xaman")` from your own button handler. Xaman requires a
client ID; GemWallet and Xyra do not. The modal filters wallets by the configured
network. Creating the kit does not automatically connect or sign.

The fee cap above is an application-selected ceiling, not an expected fee or a
recommended default. Non-XRPL signing requires a positive fee ceiling. Global
and request-level ceilings combine using the lowest limit; disabling application
preflight does not bypass the protocol fee cap.

## Fee strategy

Starting in **0.3.7**, the client and IIFE accept `xahau.feeStrategy`.
With direct protocol registration, pass `feeStrategy` to
`createXahauProtocol()` instead.

| Strategy | Transaction fee minimum |
|---|---|
| `"open-ledger"` (default) | The higher of the transaction's `base_fee` and `open_ledger_fee`. |
| `"base"` | The transaction's `base_fee` from the RPC `fee` quote with `tx_blob`, including applicable Hook costs. |

For example, a dApp such as XahauName can opt into the base fee and set a
1 XAH ceiling:

```ts
const kit = createWalletKit({
  network: "xahau-testnet",
  preflight: { maxFeeDrops: "1000000" },
  xahau: { feeStrategy: "base" },
});
```

Omit `txJson.Fee` to let the Kit fill the fee. Set it to a string in drops to
propose an exact fee. For a base quote of `331181` drops (0.331181 XAH), a
caller-supplied `Fee: "400000"` is preserved under the 1 XAH ceiling. A fee
below the selected minimum or above the ceiling is rejected. The Kit uses
the same strategy to recheck the signed fee and ledger deadline before
submission. If the open-ledger quote is `166906169` drops, the default
strategy rejects that same transaction before signing.

Starting in **0.3.8**, to override the app strategy for one transaction, pass `feeStrategy` to
`signTransaction()` or `signAndSubmit()`:

```ts
await kit.signAndSubmit({
  txJson: { TransactionType: "Payment", Destination: "<recipient_address>", Amount: "1" },
  feeStrategy: "open-ledger",
  maxFeeDrops: "500000",
});
```

The override applies through preparation and signed-transaction verification.

The request can lower the app's fee ceiling. If the quote exceeds the effective
ceiling, the error reports the minimum and the ceiling in drops. To change
strategy or fee after signing, check the original hash if it was submitted,
then ask the user to approve a new request.

For Xahau submissions, show the RPC response from `result.raw.engine_result`
and track the transaction using `result.hash`. Both `tesSUCCESS` at submission
and `terQUEUED` require a lookup by hash to learn the validated result.
If submission throws with `details.outcomeUnknown`, keep `details.hash` and
check the ledger before retrying. The submit response includes
`result.raw.lastLedgerSequence` for tracking the expiry window.
Under congestion a base-fee transaction can wait or expire. Keep the hash,
distinguish an unknown outcome from a proven expiry, and check the ledger
before asking the user to sign again.

## Wallets

| Adapter | Client setup on Xahau | Notes |
|---|---|---|
| [Xaman](/docs/adapters/xaman) | Enabled with `xamanClientId` | Approve the selected Xahau network in the wallet |
| [GemWallet](/docs/adapters/gemwallet) | Enabled | Select the matching chain and network in the extension |
| [Xyra](/docs/adapters/xyra) | Enabled | Hosted popup; connect and sign from user actions |
| [Ledger](/docs/adapters/ledger) | Explicit opt-in | Uses the XAH app on the device; support varies by app/version/transaction |

To include Ledger explicitly while keeping the other three wallets:

```ts
const kit = createWalletKit({
  network: "xahau-testnet",
  wallets: ["xaman", "gemwallet", "xyra", "ledger"],
  xamanClientId: "YOUR_XAMAN_CLIENT_ID",
  preflight: { maxFeeDrops: "50000" },
});
```

Ledger connection can request the XAH app directly on the hardware, not Ledger
Live. Do not enable blind signing to bypass unsupported transaction fields.
Use a browser with WebHID or WebUSB for Ledger. For Xyra, allow popups and start
connection and signing from user actions.

## Payment

After connecting, use one of these requests from a transaction button handler.
Replace `<recipient_address>` with the recipient's classic address. Include
`DestinationTag` when required by the recipient.

::: code-group

```ts [Sign Only]
const result = await kit.signTransaction({
  txJson: {
    TransactionType: "Payment",
    Destination: "<recipient_address>",
    Amount: "1000000", // 1 XAH
  },
});
console.log(result.txBlob); // Not broadcast
```

```ts [Sign and Submit]
const result = await kit.signAndSubmit({
  txJson: {
    TransactionType: "Payment",
    Destination: "<recipient_address>",
    Amount: "1000000", // 1 XAH
  },
});
console.log(result.hash, result.status);
```

:::

The runtime prepares Account, NetworkID, Sequence, Fee and expiry, then verifies
the signed blob before any requested RPC submission. A `submitted` result is not
final ledger confirmation. Wait for `tx_confirmed` or look up the transaction
hash. Never automatically retry an uncertain submission.

## Transaction Scope

The runtime supports master-key single-sign for:

- `Payment`, `TrustSet`, `OfferCreate`, `OfferCancel`, `AccountSet`.
- `Invoke`, including `HookParameters` on supported transaction types.
- `URITokenMint`, `URITokenCreateSellOffer`, `URITokenCancelSellOffer`,
  `URITokenBuy`, `URITokenBurn`.

Each wallet must support the transaction type and fields it is asked to approve.
The kit rejects unsupported types and fields rather than dropping them.

### Invoke and Hooks

Use `Invoke` to call an existing Hook. The destination and parameter schema must
match that Hook's contract. Replace the destination and parameters below with
the values required by your application. Parameter names and values use
uppercase, even-length hexadecimal strings.

::: code-group

```ts [Sign Only]
const signed = await kit.signTransaction({
  txJson: {
    TransactionType: "Invoke",
    Destination: "<hook_account_address>",
    HookParameters: [{
      HookParameter: {
        HookParameterName: "617070", // Hex-encoded parameter name
        HookParameterValue: "70696E67", // Hex-encoded value
      },
    }],
  },
});
console.log(signed.txBlob); // Not broadcast; the Hook has not executed
```

```ts [Sign and Submit]
const result = await kit.signAndSubmit({
  txJson: {
    TransactionType: "Invoke",
    Destination: "<hook_account_address>",
    HookParameters: [{
      HookParameter: {
        HookParameterName: "617070", // "app"
        HookParameterValue: "70696E67", // "ping"
      },
    }],
  },
});
console.log(result.hash, result.status);
```

:::

An Invoke does not require a Payment amount. Hook logic determines whether it
updates state, emits transactions or rejects the request; submitting an Invoke
is not a read-only operation. Inspect the validated transaction metadata for
`HookExecutions` and the Hook's return code and return string.

### Payment with Hook Parameters

Attach `HookParameters` to a Payment when a receiving Hook expects payment and
application data together. The account's Hook configuration determines whether
the Payment triggers execution.

```ts
const result = await kit.signAndSubmit({
  txJson: {
    TransactionType: "Payment",
    Destination: "<hook_account_address>",
    Amount: "1000000", // 1 XAH
    HookParameters: [{
      HookParameter: {
        HookParameterName: "617070",
        HookParameterValue: "70696E67",
      },
    }],
  },
});
console.log(result.hash);
```

Installing or changing Hooks through `SetHook` is not supported by the runtime.

### NFTs / URITokens

Xahau NFT integration here uses URITokens, not XRPL's `NFToken*` offer forms.
For example, buy an existing sell offer using the token's **URITokenID**, not
the transaction hash that created the offer:

```ts
const result = await kit.signAndSubmit({
  txJson: {
    TransactionType: "URITokenBuy",
    URITokenID: "<64_character_hex_token_id>",
    Amount: "1000000", // Offered purchase amount in drops
  },
});
```

Check the token's current offer amount and any designated buyer before signing.
Use `Amount: "0"` only for a matching free offer.

The other URIToken operations use the same signing API:

::: code-group

```ts [Mint]
await kit.signAndSubmit({
  txJson: {
    TransactionType: "URITokenMint",
    URI: "697066733A2F2F6578616D706C65", // "ipfs://example"; replace with your URI
  },
});
```

```ts [Create Sell Offer]
await kit.signAndSubmit({
  txJson: {
    TransactionType: "URITokenCreateSellOffer",
    URITokenID: "<64_character_hex_token_id>",
    Amount: "1000000", // Sell for 1 XAH
  },
});
```

```ts [Cancel Sell Offer]
await kit.signAndSubmit({
  txJson: {
    TransactionType: "URITokenCancelSellOffer",
    URITokenID: "<64_character_hex_token_id>",
  },
});
```

```ts [Burn]
await kit.signAndSubmit({
  txJson: {
    TransactionType: "URITokenBurn",
    URITokenID: "<64_character_hex_token_id>",
  },
});
```

:::

Use uppercase hexadecimal for the URI and token IDs. Burning permanently
destroys the token. To sign without broadcasting, replace `signAndSubmit`
with `signTransaction`.

## Read Hook State

Reading existing Hook state does not require a wallet connection or signature.
Call `account_namespace` on the selected network's HTTP RPC endpoint:

```ts
const response = await fetch("https://xahau.network", { // Mainnet
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    method: "account_namespace",
    params: [{
      account: "<hook_account_address>",
      namespace_id: "<64_character_hex_namespace_id>",
      ledger_index: "validated",
      limit: 10,
    }],
  }),
});
if (!response.ok) throw new Error(`RPC HTTP ${response.status}`);
const { result } = await response.json();
if (result.error) throw new Error(result.error_message ?? result.error);
console.log(result.namespace_entries, result.marker);
```

Pass a returned `marker` in the next request to continue pagination. Interpret
`HookStateKey` and `HookStateData` using the Hook's schema. This reads stored data;
it does not execute the Hook or incur transaction fees. Use an endpoint that
allows your website's origin, or route reads through your backend.

## Connection and Message Signing

The default connect button/account panel can display the verified XahauName
Primary on Testnet. Mainnet requires an explicit trusted name-service deployment;
see [Identity & Avatar](/docs/configuration/identity#xahauname-primary).
Name lookup does not require a wallet signature or enable backend authentication.

GemWallet can restore after reload when its current account matches and the
Xahau protocol is registered. Reported networks must match; the documented
[GemWallet preset fallback](/docs/adapters/gemwallet#sessions-and-disconnect)
also applies when its API explicitly returns no network metadata.
Other wallets require explicit reconnect.
For a wallet without network switching, disconnect and connect again
with a kit configured for the intended network. Do not relabel an active session.

Raw message signing is exposed by Xaman and GemWallet, not Xyra or Ledger.
Raw signing is not chain-bound authentication. The XRPL auth verifier does not
establish a Xahau login proof; do not use it to authenticate a Xahau session.
Batch, multisign, delegated-key signing and XLS-20 parity are not supported here.

## Browser / CDN

### Load the IIFE Bundle

Use the latest browser bundle directly in an HTML page. No npm installation,
bundler or separate Xahau package import is required.

```html
<div id="connect-wallet"></div>

<script src="https://cdn.jsdelivr.net/npm/@xrpl-wallet-kit/browser@latest/dist/xrpl-wallet-kit.iife.min.js"></script>
<script>
  const kit = XRPLWalletKit.createWalletKit({
    network: "xahau-mainnet", // or "xahau-testnet"
    xamanClientId: "YOUR_XAMAN_CLIENT_ID",
    preflight: { maxFeeDrops: "50000" },
    connectButton: "#connect-wallet",
  });
</script>
```

After connecting, use the same `kit.signTransaction()` and `kit.signAndSubmit()`
calls shown in the Payment, Invoke and URIToken examples above. Run signing
requests from your application's transaction buttons.

### Dynamic Xahau Runtime

The browser bundle uses the same configuration through
`XRPLWalletKit.createWalletKit()`. On first Xahau transaction preparation or
lookup it automatically imports `xrpl-wallet-kit-xahau.runtime.js` from the
original IIFE script directory. It does not load the runtime just to connect,
and XRPL-only pages do not download it. With the `@latest` script above, the
runtime is dynamically loaded from:

```text
https://cdn.jsdelivr.net/npm/@xrpl-wallet-kit/browser@latest/dist/xrpl-wallet-kit-xahau.runtime.js
```

Do not add a second script tag for this runtime; the bundle loads it on demand.

- The runtime is already minified, despite having no `.min.js` suffix.
- When self-hosting, keep the runtime beside `xrpl-wallet-kit.iife.min.js`.
  Both files must be the same release. If `@latest` assets update at different
  times and a version mismatch occurs, reload after the CDN has updated or
  pin both assets to the same release.
- Load the IIFE through an external script tag. Allow its hosting origin in
  CSP `script-src`; cross-origin module hosting must allow CORS. No `unsafe-eval`
  is required by the Xahau loader.
- Missing or mismatched runtime assets stop the request before wallet signing.

See the [HTML/CDN guide](/docs/frameworks/legacy-cdn) for the base integration.
ESM clients load their own Xahau chunk without a separate script tag.

## Core / Selective Integration

`@xrpl-wallet-kit/core` and `client/selective` do not automatically register
Xahau. With matching package versions, configure the runtime explicitly:

```ts
import { WalletManager } from "@xrpl-wallet-kit/core";
import { createXahauProtocol, XAHAU_NETWORKS } from "@xrpl-wallet-kit/xahau";
import { createGemWalletAdapter } from "@xrpl-wallet-kit/adapter-gemwallet";

const manager = new WalletManager({
  network: "xahau-testnet",
  networks: [...XAHAU_NETWORKS],
  protocols: [createXahauProtocol()],
  adapters: [createGemWalletAdapter({
    supportedChains: { families: ["xrpl", "xahau"] },
  })],
  preflight: { maxFeeDrops: "50000" },
});
```

Browser RPC endpoints must permit the dApp's origin. If a proxy is required,
the all-in-one client accepts `xahau: { request }`, returning the unwrapped RPC
result from a trusted transport. Allow only configured endpoints; never forward
arbitrary wallet-provided URLs. See [Networks](/docs/configuration/networks)
for the general network configuration API.

The `xahau.request` transport handles protocol signing/submission RPCs, not the
button's balance reads. Configure a CORS-enabled `httpRpcUrl` or a
[`balanceResolver`](/docs/configuration/connect-button#balance-display) for those reads.
See [Bundle & Performance](/docs/advanced/bundle-performance#signing-and-rpc)
for post-sign freshness checks and confirmation ownership.
