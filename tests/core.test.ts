import assert from "node:assert/strict";
import test from "node:test";
import {
  BaseWalletAdapter,
  MemoryWalletStorage,
  WalletKitErrorCategory,
  WalletKitErrorCode,
  WalletManager,
  WALLET_STORAGE_VERSION,
  assertWalletAdapter,
  createNetworkRegistry,
  createWalletError,
  getExplorerAccountUrl,
  getExplorerTxUrl,
  getHttpRpcUrl,
  getNativeAsset,
  isMainnetNetwork,
  isWalletKitError,
  sanitizeWalletUrl,
  normalizeTxResult,
  validateWalletAdapter
} from "../packages/core/src/index";
import { WALLETCONNECT_ICON, XRPL_WALLETCONNECT_WALLETS, createWalletConnectAdapter, createWalletConnectAdapters } from "../packages/adapters/walletconnect/src/index";
import { normalizeWalletUiLocale, resolveWalletUiMessages } from "../packages/ui/src/index";

const network = {
  id: "mainnet",
  name: "XRPL Mainnet",
  networkType: "MAINNET",
  rpcUrl: "wss://xrplcluster.com",
  walletConnectChainId: "xrpl:0"
} as const;

class MockAdapter extends BaseWalletAdapter {
  metadata = { id: "mock", name: "Mock Wallet", type: "extension" } as const;
  capabilities = { connect: true, signMessage: true, signAndSubmit: true };
  restoreCalls = 0;

  async isAvailable() {
    return true;
  }

  async connect(options: { network?: typeof network }) {
    const account = { address: "rMockAddress", network: options.network ?? network };
    return {
      account,
      session: {
        adapterId: this.metadata.id,
        account,
        connectedAt: 1
      }
    };
  }

  async restoreSession(session: Awaited<ReturnType<WalletManager["connect"]>>) {
    this.restoreCalls += 1;
    return { account: session.account, session };
  }

  async signMessage() {
    return { signatureKind: "signature" as const, signature: "mock-signature" };
  }

  async signAndSubmit() {
    return { hash: "mock-hash", status: "success" };
  }
}

test("WalletEventEmitter once unsubscribes after the first event", () => {
  const manager = new WalletManager({
    appName: "Test",
    adapters: [new MockAdapter()],
    logger: { level: "silent" }
  });
  let calls = 0;

  manager.once("connected", () => {
    calls += 1;
  });
  manager.emit("connected", { adapterId: "mock", account: { address: "rOnce" } });
  manager.emit("connected", { adapterId: "mock", account: { address: "rOnce" } });

  assert.equal(calls, 1);
});

test("WalletManager returns available wallet adapters", async () => {
  class AvailabilityAdapter extends BaseWalletAdapter {
    capabilities = { connect: true };

    constructor(readonly id: string, private available: boolean) {
      super();
    }

    get metadata() {
      return { id: this.id, name: this.id, type: "extension" } as const;
    }

    async isAvailable() {
      return this.available;
    }

    async connect() {
      return { account: { address: `r${this.id}` } };
    }
  }

  const manager = new WalletManager({
    appName: "Test",
    adapters: [new AvailabilityAdapter("available", true), new AvailabilityAdapter("missing", false)],
    logger: { level: "silent" }
  });

  const wallets = await manager.getAvailableWallets();

  assert.deepEqual(wallets.map((wallet) => wallet.metadata.id), ["available"]);
});

test("WalletManager availability checks fail closed when an adapter hangs", async () => {
  class HangingAvailabilityAdapter extends BaseWalletAdapter {
    metadata = { id: "hanging", name: "Hanging Wallet", type: "extension" } as const;
    capabilities = { connect: true };

    async isAvailable() {
      await new Promise(() => undefined);
      return true;
    }

    async connect() {
      return { account: { address: "rHanging" } };
    }
  }

  const manager = new WalletManager({
    appName: "Test",
    adapters: [new HangingAvailabilityAdapter()],
    logger: { level: "silent" }
  });
  const startedAt = Date.now();

  assert.deepEqual(await manager.getWalletAvailability(), { hanging: false });
  assert.deepEqual(await manager.getAvailableWallets(), []);
  assert.ok(Date.now() - startedAt < 5500);
});

test("WalletManager stores sessions in a versioned envelope", async () => {
  const storage = new MemoryWalletStorage();
  const manager = new WalletManager({
    appName: "Test",
    adapters: [new MockAdapter()],
    storage,
    logger: { level: "silent" }
  });

  await manager.connect("mock", { network });
  const stored = JSON.parse(await storage.getItem("session") ?? "{}") as {
    version?: number;
    session?: { adapterId?: string; wallet?: { name?: string } };
    updatedAt?: number;
  };

  assert.equal(stored.version, WALLET_STORAGE_VERSION);
  assert.equal(stored.session?.adapterId, "mock");
  assert.equal(stored.session?.wallet?.name, "Mock Wallet");
  assert.equal(typeof stored.updatedAt, "number");
});

test("WalletManager can restore legacy unversioned sessions", async () => {
  const storage = new MemoryWalletStorage();
  const adapter = new MockAdapter();
  const legacySession = {
    adapterId: "mock",
    account: { address: "rLegacyAddress", network },
    connectedAt: 1
  };
  await storage.setItem("session", JSON.stringify(legacySession));

  const manager = new WalletManager({
    appName: "Test",
    adapters: [adapter],
    storage,
    autoReconnect: true,
    logger: { level: "silent" }
  });
  const connectedAddresses: string[] = [];
  const restoredAddresses: string[] = [];

  manager.on("connected", (event) => connectedAddresses.push(event.account.address));
  manager.on("session_restored", (event) => restoredAddresses.push(event.account.address));

  const restored = await manager.autoReconnect();

  assert.equal(adapter.restoreCalls, 1);
  assert.equal(restored?.account.address, "rLegacyAddress");
  assert.equal(manager.getSession()?.wallet?.name, "Mock Wallet");
  assert.deepEqual(restoredAddresses, ["rLegacyAddress"]);
  assert.deepEqual(connectedAddresses, ["rLegacyAddress"]);
});

test("WalletManager never promotes stored sessions without passive adapter restoration", async () => {
  class StoredOnlyAdapter extends BaseWalletAdapter {
    metadata = { id: "stored-only", name: "Stored Only", type: "extension" } as const;
    capabilities = { connect: true };

    async isAvailable() {
      return true;
    }

    async connect() {
      return { account: { address: "rStoredOnly", network } };
    }
  }

  const storage = new MemoryWalletStorage();
  const session = {
    adapterId: "stored-only",
    account: { address: "rStoredOnly", network },
    connectedAt: 1
  };
  await storage.setItem("session", JSON.stringify({
    version: WALLET_STORAGE_VERSION,
    session,
    updatedAt: Date.now()
  }));

  const manager = new WalletManager({
    appName: "Test",
    adapters: [new StoredOnlyAdapter()],
    storage,
    autoReconnect: true,
    logger: { level: "silent" }
  });
  const connectedAddresses: string[] = [];
  const restoredEvents: Array<{ address: string; stale?: boolean }> = [];

  manager.on("connected", (event) => connectedAddresses.push(event.account.address));
  manager.on("session_restored", (event) => restoredEvents.push({ address: event.account.address, stale: event.stale }));

  const restored = await manager.autoReconnect();

  assert.equal(restored, null);
  assert.equal(manager.getSession(), null);
  assert.equal(await storage.getItem("session"), null);
  assert.deepEqual(restoredEvents, []);
  assert.deepEqual(connectedAddresses, []);
});

test("WalletManager clears stored sessions when passive restore is unavailable", async () => {
  class UnavailableRestoreAdapter extends BaseWalletAdapter {
    metadata = { id: "unavailable", name: "Unavailable", type: "extension" } as const;
    capabilities = { connect: true };

    async connect() {
      return { account: { address: "rUnavailable", network } };
    }

    async restoreSession() {
      return null;
    }
  }

  const storage = new MemoryWalletStorage();
  const session = {
    adapterId: "unavailable",
    account: { address: "rUnavailable", network },
    connectedAt: 1
  };
  await storage.setItem("session", JSON.stringify({
    version: WALLET_STORAGE_VERSION,
    session,
    updatedAt: Date.now()
  }));

  const manager = new WalletManager({
    appName: "Test",
    adapters: [new UnavailableRestoreAdapter()],
    storage,
    autoReconnect: true,
    logger: { level: "silent" }
  });
  const staleReasons: string[] = [];

  manager.on("session_stale", (event) => staleReasons.push(event.reason ?? ""));

  const restored = await manager.autoReconnect();

  assert.equal(restored, null);
  assert.equal(await storage.getItem("session"), null);
  assert.deepEqual(staleReasons, ["restore_unavailable"]);
});

test("WalletManager times out passive restore and clears the stored session", async () => {
  class SlowRestoreAdapter extends BaseWalletAdapter {
    metadata = { id: "slow-restore", name: "Slow Restore", type: "extension" } as const;
    capabilities = { connect: true };

    async connect() {
      return { account: { address: "rSlowRestore", network } };
    }

    async restoreSession() {
      await new Promise(() => undefined);
      return null;
    }
  }

  const storage = new MemoryWalletStorage();
  const session = {
    adapterId: "slow-restore",
    account: { address: "rSlowRestore", network },
    connectedAt: 1
  };
  await storage.setItem("session", JSON.stringify({
    version: WALLET_STORAGE_VERSION,
    session,
    updatedAt: Date.now()
  }));

  const manager = new WalletManager({
    appName: "Test",
    adapters: [new SlowRestoreAdapter()],
    storage,
    autoReconnect: true,
    logger: { level: "silent" }
  });
  const staleReasons: string[] = [];

  manager.on("session_stale", (event) => staleReasons.push(event.reason ?? ""));

  const startedAt = Date.now();
  const restored = await manager.autoReconnect();

  assert.equal(restored, null);
  assert.equal(await storage.getItem("session"), null);
  assert.deepEqual(staleReasons, ["restore_timeout"]);
  assert.ok(Date.now() - startedAt < 5000);
});

test("WalletManager throws typed errors for missing adapters", async () => {
  const manager = new WalletManager({
    appName: "Test",
    adapters: [],
    logger: { level: "silent" }
  });

  await assert.rejects(
    () => manager.connect("missing"),
    (error) => isWalletKitError(error) && error.code === WalletKitErrorCode.WALLET_NOT_FOUND
  );
});

test("WalletKitError exposes a stable category for app-level handling", () => {
  const error = createWalletError.networkMismatch("Mock Wallet", "MAINNET", "TESTNET");

  assert.equal(error.code, WalletKitErrorCode.NETWORK_MISMATCH);
  assert.equal(error.category, WalletKitErrorCategory.NETWORK);
  assert.deepEqual(error.details, {
    walletName: "Mock Wallet",
    expected: "MAINNET",
    actual: "TESTNET"
  });
});

test("WalletManager rejects connected sessions that report a different network", async () => {
  class WrongNetworkAdapter extends BaseWalletAdapter {
    metadata = { id: "wrong-network", name: "Wrong Network", type: "extension" } as const;
    capabilities = { connect: true };

    async connect() {
      return {
        account: {
          address: "rWrongNetwork",
          networkType: "TESTNET"
        }
      };
    }
  }

  const manager = new WalletManager({
    appName: "Test",
    adapters: [new WrongNetworkAdapter()],
    logger: { level: "silent" }
  });

  await assert.rejects(
    () => manager.connect("wrong-network", { network }),
    (error) => isWalletKitError(error)
      && error.code === WalletKitErrorCode.NETWORK_MISMATCH
      && error.category === WalletKitErrorCategory.NETWORK
  );
  assert.equal(manager.getSession(), null);
});

test("WalletManager switches wallets by disconnecting the active adapter first", async () => {
  class SwitchAdapter extends BaseWalletAdapter {
    capabilities = { connect: true, disconnect: true };
    disconnectCalls = 0;

    constructor(readonly id: string) {
      super();
    }

    get metadata() {
      return { id: this.id, name: this.id, type: "extension" } as const;
    }

    async connect(options: { network?: typeof network }) {
      const account = { address: `r${this.id}`, network: options.network ?? network };
      return {
        account,
        session: { adapterId: this.id, account, connectedAt: 1 }
      };
    }

    async disconnect() {
      this.disconnectCalls += 1;
    }
  }

  const first = new SwitchAdapter("first");
  const second = new SwitchAdapter("second");
  const manager = new WalletManager({
    appName: "Test",
    adapters: [first, second],
    logger: { level: "silent" }
  });

  await manager.connect("first", { network });
  const switched = await manager.connect("second", { network });

  assert.equal(first.disconnectCalls, 1);
  assert.equal(switched.adapterId, "second");
  assert.equal(manager.getSession()?.adapterId, "second");
});

test("WalletManager clears invalid stored sessions instead of restoring poisoned storage", async () => {
  const storage = new MemoryWalletStorage();
  await storage.setItem("session", JSON.stringify({
    version: WALLET_STORAGE_VERSION,
    session: {
      adapterId: "mock",
      account: { address: null },
      connectedAt: 1
    }
  }));
  const manager = new WalletManager({
    appName: "Test",
    adapters: [new MockAdapter()],
    storage,
    autoReconnect: true,
    logger: { level: "silent" }
  });

  const restored = await manager.autoReconnect();

  assert.equal(restored, null);
  assert.equal(await storage.getItem("session"), null);
});

test("WalletManager destroy removes listeners and cancels pending connection", () => {
  let calls = 0;
  class PendingAdapter extends BaseWalletAdapter {
    metadata = { id: "pending", name: "Pending", type: "extension" } as const;
    capabilities = { connect: true };
    cancelCalls = 0;

    async connect() {
      return { account: { address: "rPending" } };
    }

    cancelPendingConnection() {
      this.cancelCalls += 1;
    }
  }

  const manager = new WalletManager({
    appName: "Test",
    adapters: [new PendingAdapter()],
    logger: { level: "silent" }
  });
  manager.on("connected", () => {
    calls += 1;
  });

  manager.destroy();
  manager.emit("connected", { adapterId: "pending", account: { address: "rPending" } });

  assert.equal(calls, 0);
});

test("WalletManager forces adapter cleanup after disconnect timeout", async () => {
  class SlowDisconnectAdapter extends BaseWalletAdapter {
    metadata = { id: "slow", name: "Slow", type: "extension" } as const;
    capabilities = { connect: true, disconnect: true };
    cancelCalls = 0;

    async connect() {
      return {
        account: { address: "rSlow", network },
        session: {
          adapterId: this.metadata.id,
          account: { address: "rSlow", network },
          connectedAt: 1
        }
      };
    }

    async disconnect() {
      await new Promise(() => undefined);
    }

    cancelPendingConnection() {
      this.cancelCalls += 1;
    }
  }

  const adapter = new SlowDisconnectAdapter();
  const manager = new WalletManager({
    appName: "Test",
    adapters: [adapter],
    logger: { level: "silent" }
  });

  await manager.connect("slow", { network });
  await manager.disconnect();

  assert.equal(adapter.cancelCalls, 1);
  assert.equal(manager.getSession(), null);
});

test("WalletManager recovers pending return sessions once and stores them", async () => {
  class RecoverAdapter extends BaseWalletAdapter {
    metadata = { id: "recover", name: "Recover Wallet", type: "mobile" } as const;
    capabilities = { connect: true };
    canRecoverCalls = 0;
    recoverCalls = 0;

    async connect() {
      return { account: { address: "rRecover" } };
    }

    canRecoverSession() {
      this.canRecoverCalls += 1;
      return true;
    }

    async recoverSession(options: { network?: typeof network }) {
      this.recoverCalls += 1;
      const account = { address: "rRecovered", network: options.network ?? network };
      return {
        account,
        session: {
          adapterId: this.metadata.id,
          account,
          connectedAt: 2
        }
      };
    }
  }

  const storage = new MemoryWalletStorage();
  const adapter = new RecoverAdapter();
  const manager = new WalletManager({
    appName: "Test",
    adapters: [adapter],
    storage,
    autoReconnect: true,
    logger: { level: "silent" }
  });
  const connectedAddresses: string[] = [];
  const restoredAddresses: string[] = [];

  manager.on("connected", (event) => connectedAddresses.push(event.account.address));
  manager.on("session_restored", (event) => restoredAddresses.push(event.account.address));

  const [first, second] = await Promise.all([manager.autoReconnect(), manager.autoReconnect()]);
  assert.equal(await manager.autoReconnect(), first);
  const stored = JSON.parse(await storage.getItem("session") ?? "{}") as {
    session?: { adapterId?: string; account?: { address?: string } };
  };

  assert.equal(adapter.canRecoverCalls, 1);
  assert.equal(adapter.recoverCalls, 1);
  assert.equal(first?.account.address, "rRecovered");
  assert.equal(second?.account.address, "rRecovered");
  assert.equal(stored.session?.adapterId, "recover");
  assert.equal(stored.session?.account?.address, "rRecovered");
  assert.deepEqual(restoredAddresses, ["rRecovered"]);
  assert.deepEqual(connectedAddresses, ["rRecovered"]);
});

test("WalletManager times out pending return recovery and clears pending connection state", async () => {
  class SlowRecoverAdapter extends BaseWalletAdapter {
    metadata = { id: "slow-recover", name: "Slow Recover", type: "walletconnect" } as const;
    capabilities = { connect: true };
    cancelCalls = 0;

    async connect() {
      return { account: { address: "rSlowRecover", network } };
    }

    async canRecoverSession() {
      return true;
    }

    async recoverSession() {
      await new Promise(() => undefined);
      return null;
    }

    cancelPendingConnection() {
      this.cancelCalls += 1;
    }
  }

  const adapter = new SlowRecoverAdapter();
  const manager = new WalletManager({
    appName: "Test",
    adapters: [adapter],
    storage: new MemoryWalletStorage(),
    autoReconnect: true,
    logger: { level: "silent" }
  });
  const staleReasons: string[] = [];
  const connectingEvents: Array<{ adapterId: string; recovering?: boolean }> = [];

  manager.on("connecting", (event) => connectingEvents.push(event));
  manager.on("session_stale", (event) => staleReasons.push(event.reason ?? ""));

  const startedAt = Date.now();
  const restored = await manager.autoReconnect();

  assert.equal(restored, null);
  assert.ok(Date.now() - startedAt < 12_000);
  assert.deepEqual(connectingEvents, [{ adapterId: "slow-recover", recovering: true }]);
  assert.deepEqual(staleReasons, ["recover_timeout"]);
  assert.equal(adapter.cancelCalls, 1);
});

test("WalletConnect detail adapters can use marker-gated pending return recovery", () => {
  const adapter = createWalletConnectAdapter({
    projectId: "test-project",
    id: "joey",
    name: "Joey",
    useModal: false,
    modalMode: "never"
  });

  assert.equal((adapter as unknown as { shouldRecoverWithoutStoredSession(): boolean }).shouldRecoverWithoutStoredSession(), true);
});

test("WalletConnect built-in detail wallets preserve wallet-specific icons", () => {
  assert.ok(XRPL_WALLETCONNECT_WALLETS.length > 0);
  for (const wallet of XRPL_WALLETCONNECT_WALLETS) {
    assert.match(wallet.icon ?? "", /^data:image\//, `${wallet.id} should ship a wallet-specific data URL icon`);
    assert.notEqual(wallet.icon, WALLETCONNECT_ICON, `${wallet.id} should not fall back to the generic WalletConnect icon`);
  }
});

test("WalletConnect detail adapters advertise signMessage only for verified profiles", () => {
  const adapters = createWalletConnectAdapters({
    projectId: "test-project",
    mode: "details",
    wallets: ["staticbit", "bitget", "joey", "girin", "bifrost"]
  });

  assert.deepEqual(adapters.map((adapter) => adapter.metadata.id), ["staticbit", "bitget", "joey", "girin", "bifrost"]);
  assert.deepEqual(adapters.map((adapter) => adapter.capabilities.signMessage), [false, false, true, false, true]);
});

test("WalletConnect singular factory defaults to AppKit modal mode", () => {
  const adapter = createWalletConnectAdapter({
    projectId: "test-project"
  });
  const options = (adapter as unknown as { options: Record<string, unknown> }).options;

  assert.equal(options.useModal, true);
  assert.equal(options.modalMode, "always");
  assert.equal(adapter.capabilities.qr, false);
});

test("WalletConnect singular factory allows custom QR override", () => {
  const adapter = createWalletConnectAdapter({
    projectId: "test-project",
    useModal: false,
    modalMode: "never"
  });
  const options = (adapter as unknown as { options: Record<string, unknown> }).options;

  assert.equal(options.useModal, false);
  assert.equal(options.modalMode, "never");
  assert.equal(adapter.capabilities.qr, true);
});

test("WalletConnect optional namespaces avoid xrpl_signMessage for legacy transaction-proof signing", () => {
  const adapter = createWalletConnectAdapter({
    projectId: "test-project",
    signMessage: true
  }) as unknown as {
    createOptionalNamespaces(network: typeof network): Record<string, { methods: string[] }>;
  };

  assert.deepEqual(adapter.createOptionalNamespaces(network).xrpl.methods, ["xrpl_signTransaction", "xrpl_signTransactionFor"]);
});

test("WalletConnect validates missing chain id only when WalletConnect paths need it", () => {
  const adapter = createWalletConnectAdapter({
    projectId: "test-project",
    useModal: false,
    modalMode: "never"
  });
  const customNetwork = {
    id: "custom",
    name: "Custom Network",
    networkType: "CUSTOM",
    rpcUrl: "wss://custom.example"
  };

  assert.deepEqual(
    (adapter as unknown as { createRequiredNamespaces(network: typeof customNetwork): unknown }).createRequiredNamespaces(customNetwork),
    {}
  );
  assert.throws(
    () => (adapter as unknown as { createOptionalNamespaces(network: typeof customNetwork): unknown }).createOptionalNamespaces(customNetwork),
    /walletConnectChainId/
  );
});

test("WalletManager authenticate signs a structured login message", async () => {
  const manager = new WalletManager({
    appName: "Test",
    adapters: [new MockAdapter()],
    logger: { level: "silent" }
  });

  await manager.connect("mock", { network });
  const result = await manager.authenticate({ statement: "Sign in to Test", expiresIn: 60 });

  assert.equal(result.address, "rMockAddress");
  assert.equal(result.statement, "Sign in to Test");
  assert.equal(result.signatureKind, "signature");
  assert.equal(result.proof, "mock-signature");
  assert.equal(result.signature, "mock-signature");
  assert.match(result.message, /Sign in to Test/);
  assert.match(result.message, /Address: rMockAddress/);
  assert.equal(typeof result.issuedAt, "string");
  assert.equal(typeof result.expiresAt, "string");
});

test("WalletManager infers legacy signMessage result kind with a warning", async () => {
  class LegacySignAdapter extends MockAdapter {
    async signMessage() {
      return { signature: "legacy-signature" } as unknown as Awaited<ReturnType<MockAdapter["signMessage"]>>;
    }
  }
  const warnings: string[] = [];
  const manager = new WalletManager({
    appName: "Test",
    adapters: [new LegacySignAdapter()],
    logger: {
      debug() {},
      info() {},
      warn(message) { warnings.push(message); },
      error() {}
    }
  });

  await manager.connect("mock", { network });
  const result = await manager.signMessage({ message: "hello" });

  assert.equal(result.signatureKind, "signature");
  assert.equal(result.proof, "legacy-signature");
  assert.equal(result.signature, "legacy-signature");
  assert.ok(warnings.some((message) => message.includes("without signatureKind")));
});

test("WalletManager rejects empty message signature proofs", async () => {
  class EmptySignatureAdapter extends MockAdapter {
    async signMessage() {
      return { signatureKind: "signature", signature: "" } as unknown as Awaited<ReturnType<MockAdapter["signMessage"]>>;
    }
  }
  const manager = new WalletManager({
    appName: "Test",
    adapters: [new EmptySignatureAdapter()],
    logger: { level: "silent" }
  });
  const rejected: WalletKitErrorCode[] = [];
  const signed: string[] = [];

  manager.on("rejected", (event) => rejected.push(event.error.code));
  manager.on("signed", () => signed.push("signed"));

  await manager.connect("mock", { network });
  await assert.rejects(
    () => manager.signMessage({ message: "hello" }),
    { code: WalletKitErrorCode.SIGN_REJECTED }
  );

  assert.deepEqual(rejected, [WalletKitErrorCode.SIGN_REJECTED]);
  assert.deepEqual(signed, []);
});

test("WalletManager rejects empty signed transaction proofs", async () => {
  class EmptySignedTxAdapter extends MockAdapter {
    async signMessage() {
      return { signatureKind: "signedTx", txBlob: "   " } as unknown as Awaited<ReturnType<MockAdapter["signMessage"]>>;
    }
  }
  const manager = new WalletManager({
    appName: "Test",
    adapters: [new EmptySignedTxAdapter()],
    logger: { level: "silent" }
  });

  await manager.connect("mock", { network });
  await assert.rejects(
    () => manager.signMessage({ message: "hello" }),
    { code: WalletKitErrorCode.SIGN_REJECTED }
  );
});

test("WalletManager emits transaction lifecycle events and stores submitted transactions", async () => {
  const manager = new WalletManager({
    appName: "Test",
    adapters: [new MockAdapter()],
    logger: { level: "silent" }
  });
  const submitted: string[] = [];
  const confirmed: string[] = [];
  const failed: string[] = [];

  manager.on("tx_submitted", (event) => submitted.push(event.hash));
  manager.on("tx_confirmed", (event) => confirmed.push(event.hash));
  manager.on("tx_failed", (event) => failed.push(event.hash ?? "missing"));

  await manager.connect("mock", { network });
  await manager.signAndSubmit({ txJson: { TransactionType: "Payment" } });
  manager.addTransaction({ hash: "manual-confirm", status: "confirmed", result: { engine_result: "tesSUCCESS" } });
  manager.addTransaction({ hash: "manual-fail", status: "failed", error: new Error("failed") });

  assert.deepEqual(submitted, ["mock-hash"]);
  assert.deepEqual(confirmed, ["manual-confirm"]);
  assert.deepEqual(failed, ["manual-fail"]);
  assert.deepEqual(manager.getTransactions().map((tx) => tx.hash), ["mock-hash", "manual-confirm", "manual-fail"]);
});

test("WalletManager persists and rehydrates recent transactions when enabled", async () => {
  const storage = new MemoryWalletStorage();
  const firstManager = new WalletManager({
    appName: "Test",
    adapters: [new MockAdapter()],
    storage,
    persistTransactions: true,
    accountStatus: { enabled: false },
    logger: { level: "silent" }
  });
  await firstManager.connect("mock", { network });
  firstManager.addTransaction({ hash: "persisted-hash", status: "confirmed", confirmedAt: 10 });

  const secondManager = new WalletManager({
    appName: "Test",
    adapters: [new MockAdapter()],
    storage,
    autoReconnect: true,
    persistTransactions: true,
    accountStatus: { enabled: false },
    logger: { level: "silent" }
  });
  await secondManager.autoReconnect();

  const [transaction] = secondManager.getTransactions();
  assert.equal(transaction.hash, "persisted-hash");
  assert.equal(transaction.status, "confirmed");
});

test("WalletManager confirms submitted transactions with best-effort polling", async () => {
  const originalFetch = globalThis.fetch;
  const confirmNetwork = { ...network, httpRpcUrl: "https://rpc.test" };
  globalThis.fetch = async () => ({
    json: async () => ({
      result: {
        validated: true,
        meta: {
          TransactionResult: "tesSUCCESS"
        }
      }
    })
  }) as Response;
  try {
    const manager = new WalletManager({
      appName: "Test",
      adapters: [new MockAdapter()],
      accountStatus: { enabled: false },
      transactionConfirmation: { attempts: 1, intervalMs: 0 },
      logger: { level: "silent" }
    });
    const confirmed = new Promise<string>((resolve) => {
      manager.on("tx_confirmed", (event) => resolve(event.hash));
    });

    await manager.connect("mock", { network: confirmNetwork });
    await manager.signAndSubmit({ txJson: { TransactionType: "Payment" } });

    assert.equal(await confirmed, "mock-hash");
    assert.equal(manager.getTransactions().find((tx) => tx.hash === "mock-hash")?.status, "confirmed");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("WalletManager keeps submitted transactions pending when confirmation is inconclusive", async () => {
  const originalFetch = globalThis.fetch;
  const confirmNetwork = { ...network, httpRpcUrl: "https://rpc.test" };
  globalThis.fetch = async () => ({
    json: async () => ({
      result: {
        error: "txnNotFound"
      }
    })
  }) as Response;
  try {
    const manager = new WalletManager({
      appName: "Test",
      adapters: [new MockAdapter()],
      accountStatus: { enabled: false },
      transactionConfirmation: { attempts: 1, intervalMs: 0 },
      logger: { level: "silent" }
    });
    const failed: string[] = [];
    manager.on("tx_failed", (event) => failed.push(event.hash ?? "missing"));

    await manager.connect("mock", { network: confirmNetwork });
    await manager.signAndSubmit({ txJson: { TransactionType: "Payment" } });
    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.deepEqual(failed, []);
    assert.equal(manager.getTransactions().find((tx) => tx.hash === "mock-hash")?.status, "submitted");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("WalletManager keeps the active session in sync with account and network changes", async () => {
  const storage = new MemoryWalletStorage();
  const manager = new WalletManager({
    appName: "Test",
    adapters: [new MockAdapter()],
    storage,
    logger: { level: "silent" }
  });
  const nextNetwork = { ...network, id: "testnet", name: "XRPL Testnet", networkType: "TESTNET" } as const;

  await manager.connect("mock", { network });
  manager.emitAccountChanged("mock", { address: "rNextAddress" });
  manager.emitNetworkChanged("mock", nextNetwork);

  assert.equal(manager.getSession()?.account.address, "rNextAddress");
  assert.equal(manager.getSession()?.account.network?.id, "testnet");
});

test("WalletManager switches network through the active adapter and persists the session", async () => {
  const storage = new MemoryWalletStorage();
  const testnet = { ...network, id: "testnet", name: "XRPL Testnet", networkType: "TESTNET" } as const;
  class NetworkAdapter extends MockAdapter {
    capabilities = {
      connect: true,
      signMessage: true,
      signAndSubmit: true,
      switchNetwork: true,
      details: { supportedNetworks: ["mainnet", "testnet"] }
    } as const;
    switchedTo?: string;

    async switchNetwork(nextNetwork: typeof network | typeof testnet) {
      this.switchedTo = nextNetwork.id;
      return { network: nextNetwork };
    }
  }
  const adapter = new NetworkAdapter();
  const manager = new WalletManager({
    appName: "Test",
    adapters: [adapter],
    networks: [testnet],
    storage,
    logger: { level: "silent" }
  });
  const changes: string[] = [];
  manager.on("networkChanged", ({ network: changed }) => changes.push(String(changed?.id)));

  await manager.connect("mock", { network });
  const selected = await manager.switchNetwork("testnet");

  assert.equal(selected.id, "testnet");
  assert.equal(adapter.switchedTo, "testnet");
  assert.equal(manager.getSession()?.account.network?.id, "testnet");
  assert.deepEqual(changes, ["testnet"]);
  const stored = JSON.parse(await storage.getItem("session") ?? "null");
  assert.equal(stored.session.account.network.id, "testnet");
});

test("WalletManager rejects network switches outside adapter capability metadata", async () => {
  class MainnetOnlyAdapter extends MockAdapter {
    capabilities = {
      connect: true,
      signMessage: true,
      signAndSubmit: true,
      switchNetwork: true,
      details: { supportedNetworks: ["mainnet"] }
    } as const;

    async switchNetwork(nextNetwork: typeof network) {
      return { network: nextNetwork };
    }
  }
  const testnet = { ...network, id: "testnet", name: "XRPL Testnet", networkType: "TESTNET" } as const;
  const manager = new WalletManager({
    appName: "Test",
    adapters: [new MainnetOnlyAdapter()],
    networks: [testnet],
    logger: { level: "silent" }
  });

  await manager.connect("mock", { network });
  await assert.rejects(() => manager.switchNetwork("testnet"), { code: WalletKitErrorCode.NETWORK_NOT_SUPPORTED });
  assert.equal(manager.getSession()?.account.network?.id, "mainnet");
});

test("WalletManager signs transactions without submitting when adapter supports signTransaction", async () => {
  class SignOnlyAdapter extends MockAdapter {
    capabilities = { connect: true, signTransaction: true };

    async signTransaction() {
      return { txBlob: "SIGNED_BLOB", signed: true };
    }
  }

  const manager = new WalletManager({
    appName: "Test",
    adapters: [new SignOnlyAdapter()],
    logger: { level: "silent" }
  });

  await manager.connect("mock", { network });
  const result = await manager.signTransaction({ txJson: { TransactionType: "Payment" } });

  assert.equal(result.txBlob, "SIGNED_BLOB");
  assert.equal(result.signed, true);
});

test("WalletManager falls back to signAndSubmit with submit false for signTransaction", async () => {
  class FallbackSignAdapter extends MockAdapter {
    capabilities = { connect: true, signMessage: true, signAndSubmit: true, details: { transactionModes: ["sign-only" as const] } };
    lastSubmitValue: boolean | undefined;

    async signAndSubmit(request: { submit?: boolean }) {
      this.lastSubmitValue = request.submit;
      return { txBlob: "FALLBACK_BLOB", signed: true, raw: { txBlob: "FALLBACK_BLOB" } };
    }
  }

  const adapter = new FallbackSignAdapter();
  const manager = new WalletManager({
    appName: "Test",
    adapters: [adapter],
    logger: { level: "silent" }
  });

  await manager.connect("mock", { network });
  const result = await manager.signTransaction({ txJson: { TransactionType: "Payment" } });

  assert.equal(adapter.lastSubmitValue, false);
  assert.equal(result.txBlob, "FALLBACK_BLOB");
  assert.equal(result.signed, true);
});

test("WalletManager recovers a signed blob from a nested adapter response", async () => {
  class NestedBlobAdapter extends MockAdapter {
    capabilities = { connect: true, signMessage: true, signAndSubmit: true, details: { transactionModes: ["sign-only" as const] } };
    async signAndSubmit() {
      return { signed: true, raw: { response: { hex: "NESTED_BLOB" } } };
    }
  }

  const manager = new WalletManager({
    appName: "Test",
    adapters: [new NestedBlobAdapter()],
    logger: { level: "silent" }
  });

  await manager.connect("mock", { network });
  const result = await manager.signTransaction({ txJson: { TransactionType: "Payment" } });

  assert.equal(result.txBlob, "NESTED_BLOB");
  assert.equal(result.signed, true);
});

test("WalletManager populates activationStatus from account_info", async () => {
  const statusNetwork = {
    ...network,
    httpRpcUrl: "https://rpc.test"
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    result: {
      account_data: {
        Account: "rMockAddress"
      }
    }
  }), { status: 200 });

  try {
    const manager = new WalletManager({
      appName: "Test",
      adapters: [new MockAdapter()],
      logger: { level: "silent" }
    });

    const session = await manager.connect("mock", { network: statusNetwork });

    assert.equal(session.account.activationStatus, "active");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("WalletManager marks actNotFound accounts as unfunded", async () => {
  const statusNetwork = {
    ...network,
    httpRpcUrl: "https://rpc.test"
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    result: {
      error: "actNotFound"
    }
  }), { status: 200 });

  try {
    const manager = new WalletManager({
      appName: "Test",
      adapters: [new MockAdapter()],
      logger: { level: "silent" }
    });

    const session = await manager.connect("mock", { network: statusNetwork });

    assert.equal(session.account.activationStatus, "unfunded");
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("NetworkRegistry resolves native asset, HTTP RPC, explorer, and mainnet identity guard", () => {
  const xahau = {
    id: "xahau-mainnet",
    name: "Xahau Mainnet",
    family: "xrpl",
    networkType: "CUSTOM",
    nativeAsset: "XAH",
    nativeAssetDecimals: 6,
    rpcUrl: "wss://xahau.network",
    walletConnectChainId: "xrpl:21337",
    explorerAccountUrl: "https://explorer.xahau.network/accounts/{address}",
    explorerTxUrl: "https://explorer.xahau.network/tx/{hash}"
  } as const;
  const registry = createNetworkRegistry([network, xahau]);

  assert.equal(registry.resolve("xahau-mainnet").name, "Xahau Mainnet");
  assert.equal(getNativeAsset(xahau), "XAH");
  assert.equal(getNativeAsset({ ...xahau, family: "xahau", nativeAsset: undefined }), "native token");
  assert.equal(getHttpRpcUrl(xahau), "https://xahau.network");
  assert.equal(getExplorerAccountUrl(xahau, "rTest"), "https://explorer.xahau.network/accounts/rTest");
  assert.equal(getExplorerTxUrl(xahau, "ABC/123"), "https://explorer.xahau.network/tx/ABC%2F123");
  assert.equal(isMainnetNetwork(network), true);
  assert.equal(isMainnetNetwork(xahau), false);
});

test("sanitizeWalletUrl blocks executable URLs but keeps wallet-safe image and deeplink URLs", () => {
  assert.equal(sanitizeWalletUrl("javascript:alert(1)"), undefined);
  assert.equal(sanitizeWalletUrl("data:text/html;base64,PHNjcmlwdA==", { allowDataImage: true }), undefined);
  assert.equal(sanitizeWalletUrl("data:image/png;base64,AAAA", { allowDataImage: true }), "data:image/png;base64,AAAA");
  assert.equal(sanitizeWalletUrl("xumm://xumm.app/sign/abc"), "xumm://xumm.app/sign/abc");
  assert.equal(sanitizeWalletUrl("/wallet-icon.svg"), "/wallet-icon.svg");
});
test("BaseWalletAdapter runs cleanup handlers once in reverse order", async () => {
  class CleanupAdapter extends BaseWalletAdapter {
    metadata = { id: "cleanup", name: "Cleanup Wallet", type: "extension" } as const;
    capabilities = { connect: true };

    async connect() {
      return { account: { address: "rCleanup" } };
    }

    track(handler: () => void) {
      return this.addCleanup(handler);
    }
  }

  const calls: string[] = [];
  const adapter = new CleanupAdapter();
  adapter.track(() => calls.push("first"));
  adapter.track(() => calls.push("second"));

  await adapter.disconnect();
  await adapter.disconnect();

  assert.deepEqual(calls, ["second", "first"]);
});

test("validateWalletAdapter enforces the adapter contract", () => {
  const valid = validateWalletAdapter(new MockAdapter());

  assert.equal(valid.valid, true);

  const invalid = validateWalletAdapter({
    metadata: { id: "Bad Adapter", name: "", type: "extension" },
    capabilities: { connect: false, signMessage: true },
    connect: undefined as never,
    recoverSession: async () => null
  });

  assert.equal(invalid.valid, false);
  assert.ok(invalid.issues.some((issue) => issue.field === "metadata.id"));
  assert.ok(invalid.issues.some((issue) => issue.field === "capabilities.connect"));
  assert.ok(invalid.issues.some((issue) => issue.field === "signMessage"));
  assert.ok(invalid.issues.some((issue) => issue.field === "canRecoverSession"));
});

test("validateWalletAdapter enforces granular capability contracts", () => {
  const result = validateWalletAdapter({
    metadata: { id: "network-wallet", name: "Network Wallet", type: "extension" },
    capabilities: {
      connect: true,
      switchNetwork: true,
      details: {
        supportedNetworks: ["mainnet", "mainnet"],
        transactionModes: ["sign-and-submit"]
      }
    },
    connect: async () => ({ account: { address: "rNetwork" } })
  });

  assert.equal(result.valid, false);
  assert.ok(result.issues.some((issue) => issue.field === "switchNetwork" && issue.severity === "error"));
  assert.ok(result.issues.some((issue) => issue.field === "capabilities.details.transactionModes" && issue.severity === "error"));
  assert.ok(result.issues.some((issue) => issue.field === "capabilities.details.supportedNetworks" && issue.severity === "warning"));
});

test("assertWalletAdapter throws a typed invalid adapter error", () => {
  assert.throws(
    () => assertWalletAdapter({
      metadata: { id: "invalid", name: "Invalid", type: "extension" },
      capabilities: { connect: true, signAndSubmit: true },
      connect: async () => ({ account: { address: "rInvalid" } })
    }),
    (error) => isWalletKitError(error) && error.code === WalletKitErrorCode.INVALID_ADAPTER
  );
});

test("normalizeTxResult preserves signed-only transaction results", () => {
  const result = normalizeTxResult({
    signed: true,
    raw: {
      txBlob: "ABC"
    }
  });

  assert.equal(result.signed, true);
  assert.equal(result.rejected, undefined);
});

test("normalizeTxResult extracts wallet-specific transaction hash shapes", () => {
  assert.equal(normalizeTxResult({ type: "response", result: { hash: "gem-hash" } }).hash, "gem-hash");
  assert.equal(normalizeTxResult({ result: { txHash: "camel-hash" } }).hash, "camel-hash");
  assert.equal(normalizeTxResult({ response: { data: { transaction_hash: "snake-hash" } } }).hash, "snake-hash");
  assert.equal(normalizeTxResult({ result: { response: { data: { result: { hash: "walletconnect-hash" } } } } }).hash, "walletconnect-hash");
});

test("Wallet UI messages resolve locale defaults and caller overrides", () => {
  const messages = resolveWalletUiMessages("vi-VN", {
    connectWallet: "Custom connect",
    walletCount: (count) => `${count} custom wallets`
  });

  assert.equal(messages.connectWallet, "Custom connect");
  assert.equal(messages.disconnect, "Ngắt kết nối");
  assert.equal(messages.walletCount(3), "3 custom wallets");
  assert.equal(normalizeWalletUiLocale("vi"), "vi-VN");
  assert.equal(resolveWalletUiMessages("vi").disconnect, "Ngắt kết nối");
  assert.equal(resolveWalletUiMessages("en-US").connectWallet, "Connect Wallet");
});
