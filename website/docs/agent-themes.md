# Create a Wallet Kit theme with an agent

Describe the brand, preferred layout and contrast goals. Ask the agent to produce a version 1 theme file for the Theme Builder. Start with a small set of overrides:

```json
{
  "version": 1,
  "theme": {
    "themeName": "midnight",
    "mode": "dark",
    "layout": "list",
    "accent": "#60a5fa",
    "accentText": "#101827",
    "radius": "16px",
    "walletRadius": "12px"
  }
}
```

Run the validator from the repository root, then import the file in **Theme Builder → Generated Config**.

```sh
node --import tsx scripts/theme-tool.ts validate wallet-kit.theme.json
```

Choose **Export Theme JSON** to save the edited theme, or **Copy Code** for the Kit integration. The JSON includes visual settings only.

For automated previews, run the website locally and pass its Theme Builder page URL to the tool. Install Playwright and Chromium in your tooling environment, or point `PLAYWRIGHT_MODULE_PATH` to the Playwright JS entry and `PLAYWRIGHT_EXECUTABLE_PATH` to an installed Chromium browser.

```sh
node --import tsx scripts/theme-tool.ts preview wallet-kit.theme.json http://localhost:5176/xrpl-wallet-kit/docs/theme-builder output/theme-previews
```

Review the wallet picker, OTP input, payment approval and connection error at both device sizes in light and dark mode. The OTP and payment previews use sample data. Check borders, text contrast and clipping, adjust the tokens, then capture again.
