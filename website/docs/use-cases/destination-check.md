# Optional Destination Check

A dApp can optionally check the destination of a direct XRP or RLUSD payment
on **XRPL Mainnet** before asking the user to approve it. This standalone example uses
[Dioptra](https://dioptraxrpl.com), a third-party service that reads XRPL Mainnet.
XRPL Wallet Kit does not call Dioptra.

## Supported Network and Assets

Use this check only for direct payments on the built-in XRPL
[Mainnet network](/docs/configuration/networks) (`mainnet`). Do not use it on
XRPL Testnet or Devnet, on Xahau, or on custom networks.

The prepayment endpoint supports only:

- **XRP**
- **RLUSD** issued on XRPL Mainnet by `rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De`, with
  currency code `524C555344000000000000000000000000000000`

For any other network, token, or issuer, do not call the prepayment endpoint or
reuse a Dioptra result. Cross-currency and partial payments are also outside this
example.

## Where the Check Fits

1. Build the [payment](/docs/use-cases/payments) for the connected account.
2. If the check is enabled, save a snapshot of the payment and call the dApp's
   backend to check it.
3. Show the ledger findings and the sanctions screening result separately.
4. If the user chooses to continue, verify that the payment still matches the
   snapshot, then call `manager.signAndSubmit()` to open wallet approval.

The dApp decides whether the check is **advisory** or **required**.

## Cost and Payment Options

`GET https://api.dioptraxrpl.com/v1/screen/prepayment` costs **$0.03 (0.03 RLUSD)
per successful call** with either option:

- **x402:** A request without an API key returns HTTP 402. An x402 v2 client signs
  an RLUSD payment and repeats the request with it in `PAYMENT-SIGNATURE`.
- **Prepaid API key:** Send the key in the `X-API-Key` header. See
  [prepaid RLUSD API keys](https://dioptraxrpl.com/keys/)
  for setup.

## Example

Run this on the dApp's backend through an authenticated, rate-limited route.
Validate the payment there, reject unsupported networks and assets, and keep
credentials out of the browser. This example checks a direct 5 XRP payment.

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

Always pass `asset` explicitly; it defaults to `RLUSD` if omitted. For RLUSD,
first verify both the currency code and the issuer in the payment's `Amount`,
then set `asset` to `RLUSD`. The endpoint has no issuer parameter: it always
checks RLUSD issued by `rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De`. The required
`destination` accepts a classic r-address or a mainnet X-address. The optional
`source` is the paying address, used to check Deposit Authorization; pass the
connected account. If the payment has a destination tag, also pass it as
`destination_tag`, including when the tag is `0`.

## Ledger Findings and Sanctions Screening

**Ledger findings** show whether the destination can receive the payment at the
validated ledger `proof.ledger_index`. The `can_receive.checks` entries, each with
a `result` and `detail`, cover account existence, destination tags, Deposit
Authorization, RLUSD trust lines and their limits, and freezes. `can_receive.status`
is `yes`, `no`, or `conditional`. Show advisory findings too: `rlusd_freeze` gives
RLUSD freeze details. For example, an individual issuer freeze still allows the
holder to receive RLUSD, but the holder can then send it only back to the issuer
while that freeze remains.

**Sanctions screening** is separate. It is included in the prepayment check and
is also available on its own as `GET https://api.dioptraxrpl.com/v1/screen/sanctions`
(`$0.01 per successful call`, with an `address` parameter). `sanctions.match` is
`exact` or `none`, based only on the destination address and the OFAC SDN list
version in `sanctions.lists_checked`. It does not cover other sanctions lists,
names, or indirect exposure. Display both results independently; Dioptra returns
facts and does not decide whether to make the payment.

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

Never show an unavailable or inconclusive check as a pass. The dApp's policy
determines what happens next:

- **Advisory check:** Tell the user whether the check was unavailable or
  inconclusive, and show two separate options: **Cancel** and **Continue without
  a conclusive check**. Do not continue automatically. Open wallet approval only
  if the user explicitly selects the continue option.
- **Required check:** Stop before wallet approval. Show **Cancel** and an option to
  run the check again. Let the user proceed only after a usable result is
  available for the current payment, and then only if the user chooses to
  continue.

A usable result is a current, conclusive response in which `can_receive.status`
is `yes` or `no`. It is not necessarily a favorable one: if the destination
cannot receive the payment (for example, because a required destination tag is
missing) or the destination matches the sanctions list, show that finding and
apply your dApp's policy before opening wallet approval.

## Bind the Check to the Exact Payment

Save a separate snapshot before starting the check. The following helpers read
the snapshot from the transaction you will pass to the wallet and from the
current wallet session. Add them to the dApp:

```ts
import type { WalletManager } from "@xrpl-wallet-kit/core";

type DirectPayment = {
  TransactionType: "Payment";
  Account: string;
  Destination: string;
  DestinationTag?: number;
  Amount:
    | string
    | { currency: string; issuer: string; value: string }
    | { mpt_issuance_id: string; value: string };
  Paths?: unknown;
  SendMax?: unknown;
  DeliverMax?: unknown;
  Flags?: number | { tfPartialPayment?: boolean };
};

type PaymentSnapshot = {
  network: string;
  source: string;
  destination: string;
  destinationTag: number | null; // null means no tag; 0 is a valid tag
  currency: string;
  issuer: string | null; // null for XRP
  amount: string; // XRP in drops, or RLUSD units, as in the transaction
};

const RLUSD_ISSUER = "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De";
const RLUSD_CURRENCY = "524C555344000000000000000000000000000000";

type CheckStatus = "allowed" | "blocked" | "unavailable" | "inconclusive";

const CHECK_MAX_AGE_MS = 30_000; // Example dApp policy

type Check = {
  payment: PaymentSnapshot;
  startedAt: number;
  status: "pending" | CheckStatus;
};

function createPaymentCheck(policy: "advisory" | "required") {
  let check: Check | null = null;
  let continuedWithoutCheck: Check | null = null;

  function invalidate() {
    check = null;
    continuedWithoutCheck = null;
  }

  function snapshot(
    tx: DirectPayment,
    manager: WalletManager,
  ): PaymentSnapshot | null {
    const session = manager.getSession();
    if (!session) return null;
    const active = manager.getNetwork();
    const wallet = session.account.network ?? active;
    const isMainnet = (n: typeof active) =>
      n.id === "mainnet" &&
      (n.family ?? "xrpl") === "xrpl" &&
      n.networkType === "MAINNET";
    if (!isMainnet(active) || !isMainnet(wallet)) return null;
    if (tx.TransactionType !== "Payment") return null;
    if (tx.Account !== session.account.address) return null;

    // Direct payments delivered in full only.
    const partial =
      typeof tx.Flags === "number"
        ? (tx.Flags & 131072) !== 0 // tfPartialPayment
        : tx.Flags?.tfPartialPayment === true;
    if (
      tx.Paths !== undefined ||
      tx.SendMax !== undefined ||
      tx.DeliverMax !== undefined ||
      partial
    ) {
      return null;
    }

    let currency = "XRP";
    let issuer: string | null = null;
    if (typeof tx.Amount !== "string") {
      if (
        !("currency" in tx.Amount) ||
        tx.Amount.currency !== RLUSD_CURRENCY ||
        tx.Amount.issuer !== RLUSD_ISSUER
      ) {
        return null;
      }
      currency = tx.Amount.currency;
      issuer = tx.Amount.issuer;
    }

    return {
      network: active.id,
      source: tx.Account,
      destination: tx.Destination,
      destinationTag: tx.DestinationTag ?? null,
      currency,
      issuer,
      amount: typeof tx.Amount === "string" ? tx.Amount : tx.Amount.value,
    };
  }

  function matches(a: PaymentSnapshot, b: PaymentSnapshot): boolean {
    return (
      a.network === b.network &&
      a.source === b.source &&
      a.destination === b.destination &&
      a.destinationTag === b.destinationTag &&
      a.currency === b.currency &&
      a.issuer === b.issuer &&
      a.amount === b.amount
    );
  }

  // Start a check. Returns a token to pass to finish() when the backend responds.
  function start(tx: DirectPayment, manager: WalletManager): Check | null {
    invalidate();
    const payment = snapshot(tx, manager);
    if (!payment) return null;
    check = { payment, startedAt: Date.now(), status: "pending" };
    return check;
  }

  // Ignore responses from checks that were invalidated or replaced.
  function finish(
    started: Check,
    status: CheckStatus,
  ): boolean {
    if (check !== started || started.status !== "pending") return false;
    started.status = status;
    return true;
  }

  // Call only from the "Continue without a conclusive check" button.
  function continueWithoutCheck() {
    if (
      policy === "advisory" &&
      check &&
      (check.status === "unavailable" || check.status === "inconclusive")
    ) {
      continuedWithoutCheck = check;
    }
  }

  async function openWalletApproval(txJson: DirectPayment, manager: WalletManager) {
    const submitted = structuredClone(txJson);
    const current = snapshot(submitted, manager);
    if (
      !check ||
      !current ||
      !matches(check.payment, current) ||
      Date.now() - check.startedAt >= CHECK_MAX_AGE_MS
    ) {
      invalidate();
      return false; // Stop; run a new check if supported and needed
    }
    const allowed =
      check.status === "allowed" ||
      (policy === "advisory" &&
        (check.status === "unavailable" || check.status === "inconclusive") &&
        continuedWithoutCheck === check);
    if (!allowed) return false;
    await manager.signAndSubmit({ txJson: submitted });
    return true;
  }

  return { start, finish, invalidate, continueWithoutCheck, openWalletApproval };
}
```

Call `start()`, send a copy of its returned `payment` to your backend, and call
`finish()` only after classifying the response. For a usable result, apply the
dApp’s policy to the ledger and screening findings and pass `"allowed"` or
`"blocked"`. A blocked finding stops wallet approval in either mode. Reserve
`"unavailable"` and `"inconclusive"` for the cases described above. Ignore the response in your UI as
well if `finish()` returns `false`. In the backend, convert XRP drops to XRP units
with `dropsToXrp()` from `xrpl`, and pass the RLUSD value as is.

Call `invalidate()` as soon as the destination, amount, currency, issuer, or
destination tag changes, and listen for the wallet's `accountChanged`,
`networkChanged`, and `disconnected` events to invalidate on account or network
changes too. Also invalidate if a direct payment is changed into a cross-currency
or partial payment. Clear the displayed result and any decision to continue. If
the new payment is supported and the check is still needed, call `start()` to run
a new check. For example, if the recipient requires a destination tag and the user
adds one, check the corrected payment before opening the wallet.

```ts
const paymentCheck = createPaymentCheck("advisory"); // or "required"

manager.on("accountChanged", () => paymentCheck.invalidate());
manager.on("networkChanged", () => paymentCheck.invalidate());
manager.on("disconnected", () => paymentCheck.invalidate());
```

When the user chooses to continue, call `paymentCheck.openWalletApproval()` with
the transaction they reviewed. It compares the payment again immediately before
`manager.signAndSubmit()`. If it returns `false`, keep the wallet closed; show the
payment for review and run a new check if needed.

If the dApp cannot use this check because the network or asset is unsupported,
a **required** check must stop before wallet approval. For an **advisory** check,
the dApp can use its normal wallet flow without showing a Dioptra result.

## Ledger Changes Before Submission

Ledger settings can change before submission, and responses may be cached for up
to 30 seconds. The example also expires its local result 30 seconds after the
request starts, even when the payment is unchanged. If that window passes, keep
wallet approval closed and let the user request a fresh check. If the result
indicates that the data is stale, treat it as inconclusive and apply the dApp's
policy above.

## Disclaimer

Information only, provided "as is." Checked against the named OFAC SDN list
version, which OFAC states is not likely to be exhaustive. Not legal or compliance
advice. No match means only that the address was not found on that list version;
it does not mean the address is free of sanctions or other legal restrictions.
See the [full screening disclaimer](https://api.dioptraxrpl.com/v1/methodology).
