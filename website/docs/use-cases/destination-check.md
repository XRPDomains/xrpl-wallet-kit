# Optional Destination Check

A dApp can optionally check the destination of a direct XRP or RLUSD payment
before asking the user to approve it. This standalone example uses
[Dioptra](https://dioptraxrpl.com?ref=xrpd), a third-party service that reads XRPL mainnet.
XRPL Wallet Kit does not call Dioptra.

## Where the Check Fits

1. Build the [payment](/docs/use-cases/payments) for the connected account.
2. If the check is enabled, call the dApp's backend to check the destination.
3. Show the ledger findings and the sanctions screening result separately.
4. If the user chooses to continue, call `manager.signAndSubmit()` to open wallet approval.

## Cost and Payment Options

`GET https://api.dioptraxrpl.com/v1/screen/prepayment` costs **$0.03 (0.03 RLUSD)
per successful call** with either option:

- **x402:** A request without an API key returns HTTP 402. An x402 v2 client signs
  an RLUSD payment and repeats the request with it in `PAYMENT-SIGNATURE`.
- **Prepaid API key:** Send the key in the `X-API-Key` header. See
  [prepaid RLUSD API keys](https://dioptraxrpl.com/keys/?ref=xrpd)
  for setup.

## Example

Run this on the dApp's backend through an authenticated, rate-limited route.
Validate the payment there and keep credentials out of the browser. This example
checks a direct 5 XRP payment.

```ts
const url = new URL("https://api.dioptraxrpl.com/v1/screen/prepayment");
url.search = new URLSearchParams({
  destination: "<RECIPIENT_ADDRESS>",
  source: "<PAYING_ADDRESS>",
  asset: "XRP",
  amount: "5", // XRP or RLUSD units, not drops
}).toString();

const response = await fetch(url, {
  headers: { "X-API-Key": process.env.DIOPTRA_API_KEY! },
  signal: AbortSignal.timeout(8000),
});
```

For RLUSD, set `asset` to `RLUSD`. The required `destination` accepts a classic
r-address or X-address. The optional `source` is the paying address, used to check
Deposit Authorization. If the payment has a destination tag, also pass it as
`destination_tag`.

## Ledger Findings and Sanctions Screening

**Ledger findings** show whether the destination can receive the payment at the
validated ledger `proof.ledger_index`. The `can_receive.checks` entries, each with
a `result` and `detail`, cover account existence, destination tags, Deposit
Authorization, RLUSD trust lines and their limits, and freezes. `can_receive.status`
is `yes`, `no`, or `conditional`. Show advisory findings too: `rlusd_freeze` gives
RLUSD freeze details. For example, an individual issuer freeze still allows the
holder to receive RLUSD, but the holder can then send it only back to the issuer
while that freeze remains.

**Sanctions screening** is separate. `sanctions.match` is `exact` or `none`, based
only on the destination address and the OFAC SDN list version in
`sanctions.lists_checked`. It does not cover other sanctions lists, names, or
indirect exposure. Display both results independently; Dioptra returns facts and
does not decide whether to make the payment.

## Unavailable or Inconclusive Responses

Treat timeouts, network errors, non-200 responses (including HTTP 401, 402, 503,
and 504), and malformed responses as unavailable. Do not automatically retry a
paid check after a timeout, because the earlier request may already have been
charged.

Treat the check as inconclusive if `can_receive.status` is `conditional`, the
ledger reading is stale (`meta.stale`), or an OFAC list copy is stale
(`sanctions.lists_checked[].stale`). For `conditional`, no check failed but the
outcome is uncertain: show the relevant checks and supply any missing payment
details before requesting a new check.

Never show an unavailable or inconclusive check as a pass. Let the user cancel or
explicitly continue to wallet approval, making clear that the check was
unavailable or inconclusive.

## Ledger Changes Before Submission

Ledger settings can change before submission, and responses may be cached for up
to 30 seconds. Run the check shortly before wallet approval, and run a new check
if the destination, amount, asset, destination tag, or sending account changes.
Stop and start over if the wallet account or network changed during review.

## Disclaimer

Information only, provided "as is." Checked against the named OFAC SDN list
version, which OFAC states is not likely to be exhaustive. Not legal or compliance
advice. No match means only that the address was not found on that list version;
it does not mean the address is free of sanctions or other legal restrictions.
See the [full screening disclaimer](https://api.dioptraxrpl.com/v1/methodology).
