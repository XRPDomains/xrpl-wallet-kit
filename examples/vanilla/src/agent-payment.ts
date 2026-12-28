import { isValidClassicAddress } from "ripple-address-codec";

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Enter a JSON object.");
  return value as Record<string, unknown>;
}

export function parseAgentPayment(json: string) {
  if (json.length > 4096) throw new Error("Payment intent is too long.");
  const intent = record(JSON.parse(json));
  if (intent.version !== 1 || intent.chain !== "xrpl:1" ||
      Object.keys(intent).some(key => !["version", "chain", "tx"].includes(key))) {
    throw new Error("Expected version 1 of the XRPL Testnet payment intent.");
  }
  const tx = record(intent.tx);
  const { Destination, Amount, DestinationTag } = tx;
  if (tx.TransactionType !== "Payment" || Object.keys(tx).some(key =>
    !["TransactionType", "Destination", "Amount", "DestinationTag"].includes(key))) {
    throw new Error("Only a direct XRP Payment is supported.");
  }
  if (typeof Destination !== "string" || !isValidClassicAddress(Destination)) throw new Error("Enter a classic XRPL destination address.");
  if (typeof Amount !== "string" || !/^[1-9]\d{0,17}$/.test(Amount) || BigInt(Amount) > 100_000_000_000_000_000n) {
    throw new Error("Amount must be a positive XRP amount in drops.");
  }
  if (DestinationTag !== undefined && (typeof DestinationTag !== "number" ||
    !Number.isInteger(DestinationTag) || DestinationTag < 0 || DestinationTag > 0xffffffff)) {
    throw new Error("Destination tag must be an unsigned 32-bit integer.");
  }
  return { TransactionType: "Payment" as const, Destination, Amount, ...(DestinationTag === undefined ? {} : { DestinationTag }) };
}
