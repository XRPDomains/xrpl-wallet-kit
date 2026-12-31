import { defineConfig } from "vitepress";

export default defineConfig({
  base: "/xrpl-wallet-kit/",

  title: "XRPL Wallet Kit",
  description:
    "Framework-agnostic wallet adapter toolkit for XRPL and Xahau browser dApps. Headless TypeScript core with optional prebuilt UI.",
  ignoreDeadLinks: true,

  head: [
    ["link", { rel: "icon", type: "image/svg+xml", href: "/logo.svg" }],
    ["meta", { name: "theme-color", content: "#0f172a" }],
    // Upgrade any http:// prefetch/preflight requests to https:// automatically.
    // Prevents Mixed Content errors when the reverse proxy terminates TLS.
    ["meta", { "http-equiv": "Content-Security-Policy", content: "upgrade-insecure-requests" }],
    ["meta", { property: "og:type", content: "website" }],
    ["meta", { property: "og:title", content: "XRPL Wallet Kit" }],
    [
      "meta",
      {
        property: "og:description",
        content: "Wallet adapter toolkit for XRPL and Xahau browser dApps",
      },
    ],
    // XRPDomains theme fonts — Plus Jakarta Sans (body) + JetBrains Mono (headings/code)
    ["link", { rel: "preconnect", href: "https://fonts.googleapis.com" }],
    ["link", { rel: "preconnect", href: "https://fonts.gstatic.com", crossorigin: "" }],
    [
      "link",
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400&family=JetBrains+Mono:wght@400;500;700&display=swap",
      },
    ],
  ],

  markdown: {
    theme: {
      dark:  "tokyo-night",
      light: "github-light",
    },
  },

  themeConfig: {
    logo: "/logo.svg",
    siteTitle: "XRPL Wallet Kit",

    nav: [
      { text: "Docs", link: "/docs/introduction" },
      { text: "Xahau", link: "/xahau" },
      { text: "Playground", link: "/docs/playground" },
      { text: "Theme Builder", link: "/docs/theme-builder" },
      { text: "API Reference", link: "/docs/api/wallet-manager" },
        {
          text: "v0.3.8",
        items: [
          {
            text: "Changelog",
            link: "https://github.com/XRPDomains/xrpl-wallet-kit/releases",
          },
          {
            text: "Contributing",
            link: "https://github.com/XRPDomains/xrpl-wallet-kit/blob/main/CONTRIBUTING.md",
          },
        ],
      },
    ],

    sidebar: [
      {
        text: "Getting Started",
        items: [
          { text: "Introduction", link: "/docs/introduction" },
          { text: "Installation", link: "/docs/installation" },
          { text: "Quick Start", link: "/docs/quick-start" },
          { text: "Playground", link: "/docs/playground" },
          { text: "Theme Builder", link: "/docs/theme-builder" },
        ],
      },
      {
        text: "Frameworks",
        items: [
          { text: "React", link: "/docs/frameworks/react" },
          { text: "Next.js", link: "/docs/frameworks/next" },
          { text: "Vue 3", link: "/docs/frameworks/vue" },
          { text: "Nuxt 3", link: "/docs/frameworks/nuxt" },
          { text: "Vanilla TypeScript", link: "/docs/frameworks/vanilla" },
          { text: "HTML (Legacy / CDN)", link: "/docs/frameworks/legacy-cdn" },
        ],
      },
      {
        text: "Configuration",
        items: [
          { text: "Theming", link: "/docs/configuration/theming" },
          { text: "App Metadata", link: "/docs/configuration/metadata" },
          { text: "Networks", link: "/docs/configuration/networks" },
          { text: "Xahau", link: "/docs/configuration/xahau" },
          { text: "Localization (i18n)", link: "/docs/configuration/i18n" },
          { text: "Connect Button", link: "/docs/configuration/connect-button" },
          { text: "Recent Transactions", link: "/docs/configuration/recent-transactions" },
          { text: "Multisign", link: "/docs/configuration/multisign" },
          { text: "Batch (Preview)", link: "/docs/configuration/batch" },
          { text: "Identity & Avatar", link: "/docs/configuration/identity" },
        ],
      },
      {
        text: "Authentication",
        collapsed: true,
        items: [
          { text: "Sign In with XRPL", link: "/docs/auth/introduction" },
          { text: "Wallet-Native Sign In", link: "/docs/auth/native-sign-in" },
          { text: "Next.js Integration", link: "/docs/auth/nextjs" },
          { text: "Custom Backend (Express)", link: "/docs/auth/custom-backend" },
        ],
      },
      {
        text: "Adapters",
        items: [
          { text: "Overview", link: "/docs/adapters/overview" },
          { text: "Xaman", link: "/docs/adapters/xaman" },
          { text: "GemWallet", link: "/docs/adapters/gemwallet" },
          { text: "WalletConnect", link: "/docs/adapters/walletconnect" },
          { text: "Crossmark", link: "/docs/adapters/crossmark" },
          { text: "Ledger (Hardware)", link: "/docs/adapters/ledger" },
          { text: "DropFi", link: "/docs/adapters/dropfi" },
          { text: "XRPL Snap (MetaMask)", link: "/docs/adapters/xrpl-snap" },
          { text: "Joey Wallet", link: "/docs/adapters/joey-wallet" },
          { text: "GhostSig", link: "/docs/adapters/ghostsig" },
          { text: "Xyra", link: "/docs/adapters/xyra" },
          { text: "Clasp", link: "/docs/adapters/clasp" },
          { text: "Privy", link: "/docs/adapters/privy" },
        ],
      },
      {
        text: "Advanced",
        items: [
          { text: "Events & Hooks", link: "/docs/advanced/events-hooks" },
          { text: "Bundle & Performance", link: "/docs/advanced/bundle-performance" },
          { text: "Headless Core", link: "/docs/advanced/headless" },
          { text: "Custom Adapter", link: "/docs/advanced/custom-adapter" },
          { text: "Building with AI", link: "/docs/advanced/ai-development" },
        ],
      },
      {
        text: "API Reference",
        items: [
          { text: "WalletManager", link: "/docs/api/wallet-manager" },
          { text: "WalletModal & WalletButton", link: "/docs/api/wallet-modal" },
          { text: "WalletInline", link: "/docs/api/wallet-inline" },
          { text: "WalletToast", link: "/docs/api/wallet-toast" },
          { text: "createWalletKit", link: "/docs/api/create-wallet-kit" },
          { text: "Errors", link: "/docs/api/errors" },
        ],
      },
      {
        text: "Guides",
        items: [
          { text: "Going Live", link: "/docs/guides/going-live" },
          { text: "Migration Guide", link: "/docs/guides/migration" },
        ],
      },
      {
        text: "Use Cases",
        collapsed: true,
        items: [
          { text: "Overview",            link: "/docs/use-cases/overview" },
          { text: "NFT Marketplace",     link: "/docs/use-cases/nft-marketplace" },
          { text: "DEX & AMM",           link: "/docs/use-cases/dex-amm" },
          { text: "Payments & Commerce", link: "/docs/use-cases/payments" },
          { text: "Optional Destination Check", link: "/docs/use-cases/destination-check" },
          { text: "Cross-chain Bridge",  link: "/docs/use-cases/bridge" },
        ],
      },
    ],

    socialLinks: [
      {
        icon: "github",
        link: "https://github.com/XRPDomains/xrpl-wallet-kit",
      },
    ],

    footer: {
      message: "Released under the MIT License.",
      copyright: `Copyright © ${new Date().getFullYear()} XRPL Wallet Kit Contributors`,
    },

    editLink: {
      pattern:
        "https://github.com/XRPDomains/xrpl-wallet-kit/edit/main/website/:path",
      text: "Edit this page on GitHub",
    },

    search: {
      provider: "local",
    },
  },
});
