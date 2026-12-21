import assert from "node:assert/strict";
import { test } from "node:test";
import { PrivyAdapter, createPrivyAdapter, displayPrivyMemos } from "../packages/adapters/privy/src/index";
import { XRPL_MAINNET, XRPL_TESTNET, XRPL_DEVNET, WalletKitErrorCode } from "../packages/core/src/index";

const address = "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh";
const hash = "A".repeat(64);
const configuration = { appId: "test-app", redirectUri: "https://wallet.example/wallet/privy" };

function setup(emailOnly = false) {
  const connections: Array<{ network: { id: string; wss: string }; loginMethod?: string; privyWalletId?: string; privyUserId?: string }> = [];
  let loads = 0;
  let signs = 0;
  let submissions = 0;
  const adapter = new PrivyAdapter(emailOnly ? { ...configuration, emailOnly: true } : configuration, async () => {
    loads += 1;
    return {
      on: () => undefined,
      onAuthPrompt: () => () => undefined,
      getLoginMethods: async () => emailOnly ? [{ id: "google", label: "Google" }, { id: "email", label: "Email" }] : [{ id: "email", label: "Email" }],
      connect: async options => {
        const network = options?.network;
        assert.ok(network && typeof network === "object");
        connections.push({ ...options, network });
        return { address, publicKey: "test-key", network };
      },
      disconnect: async () => undefined,
      serializeReconnectOptions: () => ({ privyWalletId: "wallet", privyUserId: "user" }),
      hasPendingConnection: () => false,
      sign: async () => { signs += 1; return { tx_blob: "DEADBEEF", hash }; },
      signAndSubmit: async () => { submissions += 1; return { hash }; }
    };
  });
  return { adapter, connections, counts: () => ({ loads, signs, submissions }) };
}

test("Privy is passive in Node and rejects invalid callback URLs", () => {
  assert.equal(createPrivyAdapter(configuration).isAvailable(), false);
  assert.throws(() => createPrivyAdapter({ ...configuration, redirectUri: "/wallet/privy" }), {
    code: WalletKitErrorCode.INVALID_REQUEST
  });
});

test("Privy email-only mode skips OAuth choices and callback recovery", async () => {
  assert.equal(createPrivyAdapter({ appId: "fixture", emailOnly: true }).isAvailable(), false);
  const { adapter, connections, counts } = setup(true);
  assert.equal(await adapter.canRecoverSession(), false);
  assert.equal(counts().loads, 0);
  await adapter.connect({ network: XRPL_MAINNET });
  assert.equal(connections[0].loginMethod, "email");
});

test("Privy uses Kit network settings and skips the picker for email-only apps", async () => {
  const { adapter, counts, connections } = setup();
  await assert.rejects(adapter.connect({ network: XRPL_DEVNET }), { code: WalletKitErrorCode.NETWORK_NOT_SUPPORTED });
  assert.equal(counts().loads, 0);
  const connected = await adapter.connect({ network: XRPL_TESTNET });
  assert.equal(connected.account.network?.id, "testnet");
  assert.equal(connections[0].loginMethod, "email");
  assert.equal(connections[0].network.wss, XRPL_TESTNET.rpcUrl);
  const mainnet = await adapter.connect({ network: XRPL_MAINNET });
  assert.equal(mainnet.account.network?.id, "mainnet");
  assert.equal(connections[1].network.wss, XRPL_MAINNET.rpcUrl);
  const restored = await adapter.restoreSession(connected.session, { network: XRPL_TESTNET });
  assert.equal(restored?.account.address, address);
  assert.equal(connections[2].privyWalletId, "wallet");
  assert.equal(connections[2].privyUserId, "user");
});

test("Privy preserves confirmation status and separates sign-only from submission", async () => {
  const { adapter, counts } = setup();
  const txJson = { TransactionType: "Payment" as const, Account: address, Destination: address, Amount: "1" };
  assert.deepEqual(await adapter.signAndSubmit({ txJson, submit: false }), { signed: true, raw: { txBlob: "DEADBEEF" } });
  assert.equal(counts().signs, 1);
  assert.equal(counts().submissions, 0);
  assert.equal((await adapter.signAndSubmit({ txJson })).status, "submitted");
});

test("Privy rejects malformed request fee limits", async () => {
  const { adapter } = setup();
  const txJson = { TransactionType: "Payment" as const, Account: address, Destination: address, Amount: "1" };
  await assert.rejects(adapter.signTransaction({ txJson, maxFeeDrops: "0" }), { code: WalletKitErrorCode.INVALID_REQUEST });
});

test("aborting a Privy restore releases an unresolved connection for interactive retry", async () => {
  let started!: () => void;
  const restoring = new Promise<void>(resolve => { started = resolve; });
  let finishRestore!: () => void;
  const lateRestore = new Promise<void>(resolve => { finishRestore = resolve; });
  let connections = 0;
  const adapter = new PrivyAdapter(configuration, async () => ({
    on: () => undefined,
    onAuthPrompt: () => () => undefined,
    getLoginMethods: async () => [{ id: "email", label: "Email" }],
    connect: async options => {
      const network = options?.network;
      assert.ok(network && typeof network === "object");
      connections++;
      if (options?.privyWalletId) {
        started();
        await lateRestore;
      }
      return { address, publicKey: "test-key", network };
    },
    disconnect: async () => undefined,
    serializeReconnectOptions: () => ({ privyWalletId: "wallet", privyUserId: "user" }),
    hasPendingConnection: () => false,
    sign: async () => ({ tx_blob: "DEADBEEF", hash }),
    signAndSubmit: async () => ({ hash })
  }));
  const first = await adapter.connect({ network: XRPL_MAINNET });
  const controller = new AbortController();
  const restore = adapter.restoreSession(first.session, { network: XRPL_MAINNET, signal: controller.signal });
  await restoring;
  controller.abort();
  const retry = adapter.connect({ network: XRPL_MAINNET });
  await assert.rejects(restore, { code: WalletKitErrorCode.REQUEST_CANCELLED });
  assert.equal((await retry).account.address, address);
  finishRestore();
  assert.equal(connections, 3);
});

test("Privy review renders readable memo data and preserves binary or unfamiliar fields", () => {
  const memos = JSON.stringify([
    { Memo: { MemoType: "74657874", MemoData: "68656C6C6F" } },
    { Memo: { MemoData: "FF00" } }
  ]);
  assert.equal(displayPrivyMemos(memos), "1. Type · text\nData · hello\n\n2. Data · 0xFF00");
  const unfamiliar = JSON.stringify([{ Memo: { Other: "AB" } }]);
  assert.equal(displayPrivyMemos(unfamiliar), unfamiliar);
});
