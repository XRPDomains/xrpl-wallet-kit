import type { PrivyAdapterOptions } from "@xrpl-commons/xrpl-connect-privy";

declare const __XWK_BROWSER_VERSION__: string;
const scriptSource = typeof document !== "undefined" ? (document.currentScript as HTMLScriptElement | null)?.src : undefined;
const runtimeUrl = scriptSource ? new URL("xrpl-wallet-kit-privy.runtime.js", scriptSource) : undefined;

export async function loadPrivyProvider(options: PrivyAdapterOptions) {
  if (!runtimeUrl || !["http:", "https:"].includes(runtimeUrl.protocol)) {
    throw new Error("Load the browser bundle from a script URL to use Privy.");
  }
  const runtime = await import(/* @vite-ignore */ runtimeUrl.href) as typeof import("./privy-runtime");
  if (runtime.browserBundleVersion !== __XWK_BROWSER_VERSION__ || typeof runtime.PrivyAdapter !== "function") {
    throw new Error("Privy runtime version mismatch. Use matching bundle assets.");
  }
  return new runtime.PrivyAdapter(options);
}
