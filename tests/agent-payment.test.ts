import assert from "node:assert/strict";
import test from "node:test";
import { parseAgentPayment } from "../examples/vanilla/src/agent-payment";

const tx = { TransactionType: "Payment", Destination: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh", Amount: "1250000", DestinationTag: 0 };
const encode = (value: unknown, chain = "xrpl:1") => JSON.stringify({ version: 1, chain, tx: value });

test("agent Payment keeps the exact drops and destination tag", () => {
  assert.deepEqual(parseAgentPayment(encode(tx)), tx);
});

test("agent Payment rejects other networks, invalid amounts and wallet-owned fields", () => {
  assert.throws(() => parseAgentPayment(encode(tx, "xrpl:0")), /Testnet/);
  for (const value of [{ ...tx, Fee: "12" }, { ...tx, Account: tx.Destination }, { ...tx, Paths: [] }]) {
    assert.throws(() => parseAgentPayment(encode(value)), /direct XRP/);
  }
  assert.throws(() => parseAgentPayment(encode({ ...tx, Amount: "0" })), /positive/);
  assert.throws(() => parseAgentPayment(encode({ ...tx, DestinationTag: 0x100000000 })), /unsigned/);
});
