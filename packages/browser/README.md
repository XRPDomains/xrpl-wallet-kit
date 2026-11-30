# @xrpl-wallet-kit/browser

Browser-ready XRPL Wallet Kit bundle for vanilla JavaScript and legacy HTML sites.

## Install

```bash
npm install @xrpl-wallet-kit/browser
```

The package publishes:

- `dist/xrpl-wallet-kit.iife.js`
- `dist/xrpl-wallet-kit.iife.min.js`
- `dist/xrpl-wallet-kit-xahau.runtime.js` automatically loaded for Xahau operations
- `dist/xrpl-wallet-kit-privy.runtime.js` automatically loaded when Privy needs its provider
- `dist/xrpl-wallet-kit-legacy-bridge.js` optional compatibility helper

## Basic HTML

```html
<div id="connect-wallet"></div>
<script src="./xrpl-wallet-kit.iife.min.js"></script>
<script>
  const kit = window.XRPLWalletKit.createWalletKit({
    metadata: {
      name: "My XRPL App",
      description: "Wallet connection for My XRPL App",
      url: window.location.origin,
      icons: [window.location.origin + "/icon.png"]
    },
    network: "mainnet",
    autoReconnect: true,
    walletConnectProjectId: "YOUR_WALLETCONNECT_PROJECT_ID",
    ui: {
      layout: "list",
      themeMode: "light",
      walletConnect: { mode: "default" },
      showWeb3Name: true,
      showBalance: true
    }
  });

  kit.button.mount("#connect-wallet");
</script>
```

## Clasp and Privy

For email-only Privy, use `privy: { appId: "YOUR_PUBLIC_PRIVY_APP_ID", emailOnly: true }` and include
`"privy"` in `wallets`. Enable email in the Privy dashboard. The code is entered in the Kit modal,
and you can omit the callback route and `redirectUri`.

Add the wallet IDs to your existing `wallets` list. Clasp works with its defaults.
For OAuth, Privy requires a public App ID and a same-origin callback URL.

```js
const kit = window.XRPLWalletKit.create({
  network: "mainnet",
  storage: "localStorage",
  autoReconnect: true,
  wallets: ["gemwallet", "crossmark", "clasp", "privy"],
  privy: {
    appId: "YOUR_PUBLIC_PRIVY_APP_ID",
    // clientId: "YOUR_OPTIONAL_PRIVY_CLIENT_ID",
    redirectUri: new URL("/wallet/privy", window.location.origin).href
  }
});
```

Configure the callback in Privy and serve the same app at that path. On a static
host, rewrite the path to your app's HTML, preserving the URL and query string.
Initialize the Kit there with the same configuration so auto-reconnect can
complete the OAuth return. Clasp opens a popup from the Connect action, so the
host page must preserve the popup's opener.

For self-hosting, place the matching Privy runtime beside the IIFE. On a CDN,
use a version-pinned URL and allow its script origin in your CSP.

## Xahau Runtime

XRPL-only pages do not download the Xahau codec. On first Xahau transaction
preparation or lookup, the IIFE imports `xrpl-wallet-kit-xahau.runtime.js` from
the directory of its original script URL, not from the page directory.
This standalone ESM asset is fully minified, including whitespace, despite
having no `.min.js` suffix.
Self-host both assets together or use a version-pinned CDN script URL. A mixed
bundle/runtime version is rejected before wallet signing. Loading failures do
not trigger automatic transaction retries.

Allow the script directory in CSP `script-src`; `unsafe-eval` is not required.
The runtime is an ES module, so cross-origin hosting must allow CORS. Load the
IIFE with a regular external script tag so its URL can be captured; inline or
eval-based embedding cannot resolve the Xahau asset. ESM applications should
use the client package instead.

XahauName identity reads load a second minified ESM asset,
`xrpl-wallet-kit-xahauname.runtime.js`, only when needed. Keep this file beside
the IIFE from the same release when self-hosting. Xahau Testnet displays verified
Primary names automatically; Mainnet requires a trusted name-service deployment.
Identity lookup is read-only and never opens a wallet approval.

After `build:browser`, run `npm run smoke:browser:xahau` with Playwright available
(`PLAYWRIGHT_MODULE_PATH` and `PLAYWRIGHT_EXECUTABLE_PATH` can select an external
installation). This checks lazy loading, signed Invoke, shared error types, CSP,
missing assets and mismatched versions without contacting a ledger or wallet.

## Legacy Bridge

Most HTML integrations only need `xrpl-wallet-kit.iife.min.js`. Use `xrpl-wallet-kit-legacy-bridge.js` only when an older page needs compatibility helpers around the browser bundle. The bridge is intended for Legacy HTML apps that want to mount beside an existing connect button, map older adapter ids, sync session state into legacy callbacks, or patch an existing wallet facade without migrating the whole app at once.

## Notes

- Always inject `walletConnectProjectId` from the host app.
- Do not put private keys, seeds, or secrets in browser code.
- Use HTTPS in production for wallet browser APIs and mobile deep links.
