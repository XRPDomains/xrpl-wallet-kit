import type { PrivyAdapterOptions } from "@xrpl-commons/xrpl-connect-privy";

export async function loadPrivyProvider(options: PrivyAdapterOptions) {
  const { PrivyAdapter } = await import("@xrpl-commons/xrpl-connect-privy");
  return new PrivyAdapter(options);
}
