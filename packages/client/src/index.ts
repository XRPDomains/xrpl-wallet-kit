export * from "@xrpl-wallet-kit/core";
export * from "@xrpl-wallet-kit/adapter-crossmark";
export * from "@xrpl-wallet-kit/adapter-dropfi";
export * from "@xrpl-wallet-kit/adapter-ghostsig";
export * from "@xrpl-wallet-kit/adapter-gemwallet";
export * from "@xrpl-wallet-kit/adapter-ledger";
export * from "@xrpl-wallet-kit/adapter-walletconnect";
export * from "@xrpl-wallet-kit/adapter-xaman";
export * from "@xrpl-wallet-kit/adapter-xrpl-snap";
export * from "@xrpl-wallet-kit/adapter-xyra";
export * from "@xrpl-wallet-kit/adapter-joey-wallet";
export { XAHAU_MAINNET, XAHAU_TESTNET, XAHAU_NETWORKS } from "@xrpl-wallet-kit/xahau/lazy";
export * from "@xrpl-wallet-kit/ui";

import { WalletManager, DEFAULT_XRPL_NETWORKS } from "@xrpl-wallet-kit/core";
import { resolveClientStorage } from "./storage";
import { createLazyXahauProtocol, XAHAU_NETWORKS } from "@xrpl-wallet-kit/xahau/lazy";
import type { XahauRpcRequest } from "@xrpl-wallet-kit/xahau";
import { createXyraAdapter } from "@xrpl-wallet-kit/adapter-xyra";
import { createJoeyWalletAdapter } from "@xrpl-wallet-kit/adapter-joey-wallet";
import type { WalletAdapter, WalletAppMetadata, WalletEventHandler, WalletEventName, WalletEvents, WalletManagerConfig } from "@xrpl-wallet-kit/core";
import { createCrossmarkAdapter } from "@xrpl-wallet-kit/adapter-crossmark";
import { createClaspAdapter, type ClaspAdapterOptions } from "@xrpl-wallet-kit/adapter-clasp";
import { createPrivyAdapter, type CreatePrivyAdapterOptions } from "@xrpl-wallet-kit/adapter-privy";
import { createDropFiAdapter } from "@xrpl-wallet-kit/adapter-dropfi";
import { createGhostsigAdapter } from "@xrpl-wallet-kit/adapter-ghostsig";
import type { GhostsigAdapterOptions } from "@xrpl-wallet-kit/adapter-ghostsig";
import { createGemWalletAdapter } from "@xrpl-wallet-kit/adapter-gemwallet";
import { createLedgerAdapter } from "@xrpl-wallet-kit/adapter-ledger";
import { createWalletConnectAdapters, createWalletConnectMetadata } from "@xrpl-wallet-kit/adapter-walletconnect";
import { createXamanAdapter } from "@xrpl-wallet-kit/adapter-xaman";
import { createXrplSnapAdapter } from "@xrpl-wallet-kit/adapter-xrpl-snap";
import { createDefaultWalletUiConfig, createWalletButton, createWalletModal, createWalletToast, resolveWalletButtonOptions as resolveUiWalletButtonOptions } from "@xrpl-wallet-kit/ui";
import type {
  WalletButtonConfig,
  WalletButtonTarget,
  WalletConnectUiMode,
  WalletToastConfig,
  WalletUiConfig,
  WalletUiOptions
} from "@xrpl-wallet-kit/ui";

export type WalletKitAdapterId =
  | "xaman"
  | "gemwallet"
  | "crossmark"
  | "clasp"
  | "privy"
  | "dropfi"
  | "ghostsig"
  | "xrplsnap"
  | "xrpl-snap"
  | "ledger"
  | "xyra"
  | "staticbit"
  | "bitget"
  | "joey"
  | "joey-wallet"
  | "girin"
  | "bifrost"
  | (string & {});

export type WalletConnectMode = WalletConnectUiMode;
export type ResponsiveValue<T> = T | { smallScreen?: T; largeScreen?: T };
export type WalletAccountStatus = "full" | "address" | "icon";

export type WalletKitUiConfig = WalletUiConfig;

export interface WalletKitConnectButtonConfig extends Omit<WalletButtonConfig, "accountPanelMode" | "showBalance"> {
  target?: WalletButtonTarget;
  accountStatus?: ResponsiveValue<WalletAccountStatus>;
  showBalance?: ResponsiveValue<boolean>;
}

export interface WalletKitIdentityConfig {
  web3Name?: boolean;
  fallbackToAddress?: boolean;
}

export type WalletKitMetadata = WalletAppMetadata;
type ResolvedWalletKitMetadata = Required<WalletAppMetadata>;

export interface CreateWalletClientOptions extends Omit<WalletManagerConfig, "adapters" | "storage"> {
  adapters?: WalletAdapter[];
  storage?: WalletManagerConfig["storage"] | "localStorage" | "memory";
  walletConnectProjectId?: string;
  walletConnectSignMessageDestination?: string;
  xamanClientId?: string;
  ghostsig?: GhostsigAdapterOptions;
  clasp?: Pick<ClaspAdapterOptions, "maxFeeDrops">;
  privy?: CreatePrivyAdapterOptions;
  /** Optional trusted RPC transport (e.g. a same-origin proxy for browser CORS). */
  xahau?: { request?: XahauRpcRequest };
  wallets?: "all" | WalletKitAdapterId[];
  ui?: WalletKitUiConfig;
}

export interface CreateWalletKitOptions extends CreateWalletClientOptions {
  identity?: WalletKitIdentityConfig;
  modal?: boolean | (WalletKitUiConfig & { autoOpen?: boolean });
  connectButton?: WalletButtonTarget | WalletKitConnectButtonConfig;
}

export type WalletKitStatus = "disconnected" | "connecting" | "connected";

export interface WalletKitStateSnapshot<T extends WalletEventName = WalletEventName> {
  status: WalletKitStatus;
  session: ReturnType<WalletManager["getSession"]>;
  account: ReturnType<WalletManager["getAccount"]>;
  eventName?: T;
  event?: WalletEvents[T];
}

export type WalletKitStateSubscriber = (snapshot: WalletKitStateSnapshot) => void;

export function createWalletClient(options: CreateWalletClientOptions): WalletManager {
  const xahauEnabled = usesXahau(options);
  let manager: WalletManager | undefined;
  const adapters = options.adapters ?? createDefaultAdapters(options, (event) => {
    manager?.emitQr(event.adapterId, event.uri, event.deeplink);
  }, adapterId => manager?.emitDisconnected(adapterId));

  manager = new WalletManager({
    ...withoutKitOnlyOptions(options),
    ...(xahauEnabled ? {
      networks: [...new Map([...XAHAU_NETWORKS, ...(options.networks ?? [])].map(network => [network.id, network])).values()],
      protocols: options.protocols?.some(protocol => protocol.family === "xahau")
        ? options.protocols : [...(options.protocols ?? []), createLazyXahauProtocol(options.xahau)]
    } : {}),
    adapters,
    storage: resolveClientStorage(options.storage, new Map([...DEFAULT_XRPL_NETWORKS, ...XAHAU_NETWORKS, ...(options.networks ?? [])]
      .map(network => [network.id, network])).get(options.network ?? "mainnet") ?? DEFAULT_XRPL_NETWORKS[0])
  });

  return manager;
}

export function createWalletKit(options: CreateWalletKitOptions) {
  const manager = createWalletClient(options);
  const modalOptions = resolveModalOptions(options);
  const modal = options.modal === false ? undefined : createWalletModal({ manager, ...modalOptions.ui });
  const toastOptions = resolveToastOptions(options, modalOptions.ui);
  const toast = toastOptions ? createWalletToast({ manager, ...toastOptions }) : undefined;
  toast?.mount();
  const buttonOptions = resolveButtonOptions(options);
  const button = modal && buttonOptions
    ? createWalletButton({
      manager,
      modal,
      ...buttonOptions
    })
    : undefined;

  if (options.autoReconnect) {
    scheduleAutoReconnect(manager);
  }

  if (modal && modalOptions.autoOpen) {
    modal.autoOpen();
  }

  const subscribe = createKitSubscriber(manager);

  return {
    manager,
    modal,
    button,
    openModal: () => modal?.open(),
    closeModal: () => modal?.close(),
    connect: manager.connect.bind(manager),
    disconnect: () => manager.disconnect(),
    switchNetwork: manager.switchNetwork.bind(manager),
    toast,
    refreshIdentity: () => button?.refreshIdentity(),
    refreshBalance: () => button?.refreshBalance(),
    refreshAccount: () => button?.refreshAccount(),
    getSession: () => manager.getSession(),
    on: manager.on.bind(manager),
    off: manager.off.bind(manager),
    once: manager.once.bind(manager),
    subscribe,
    signAndSubmit: manager.signAndSubmit.bind(manager),
    signTransaction: manager.signTransaction.bind(manager),
    signMessage: manager.signMessage.bind(manager),
    signIn: manager.signIn.bind(manager)
  };
}

function createKitSubscriber(manager: WalletManager) {
  function snapshot<T extends WalletEventName>(eventName?: T, event?: WalletEvents[T]): WalletKitStateSnapshot<T> {
    const status = eventName === "connecting"
      ? "connecting"
      : manager.getSession()
        ? "connected"
        : "disconnected";
    return {
      status,
      session: manager.getSession(),
      account: manager.getAccount(),
      eventName,
      event
    };
  }

  function subscribe<T extends WalletEventName>(eventName: T, handler: WalletEventHandler<T>): () => void;
  function subscribe(handler: WalletKitStateSubscriber): () => void;
  function subscribe<T extends WalletEventName>(
    eventNameOrHandler: T | WalletKitStateSubscriber,
    maybeHandler?: WalletEventHandler<T>
  ): () => void {
    if (typeof eventNameOrHandler === "function") {
      const handler = eventNameOrHandler;
      const eventNames: WalletEventName[] = [
        "connecting",
        "connected",
        "disconnected",
        "session_restored",
        "session_stale",
        "session_expired",
        "accountChanged",
        "networkChanged"
      ];
      const unsubs = eventNames.map((eventName) => manager.on(eventName, (event) => {
        handler(snapshot(eventName, event));
      }));
      handler(snapshot());
      return () => unsubs.forEach((unsubscribe) => unsubscribe());
    }

    if (!maybeHandler) {
      throw new TypeError("kit.subscribe(eventName, handler) requires a handler.");
    }

    return manager.on(eventNameOrHandler, maybeHandler);
  }

  return subscribe;
}

function scheduleAutoReconnect(manager: WalletManager): void {
  const run = () => {
    const requestFrame = typeof globalThis.requestAnimationFrame === "function"
      ? globalThis.requestAnimationFrame.bind(globalThis)
      : (callback: FrameRequestCallback) => globalThis.setTimeout(() => callback(Date.now()), 16);
    requestFrame(() => { void manager.autoReconnect(); });
  };
  if (typeof window !== "undefined" && typeof document !== "undefined" && document.readyState !== "complete") {
    window.addEventListener("load", run, { once: true });
    return;
  }
  run();
}

function resolveToastOptions(options: CreateWalletKitOptions, modalUi: Partial<Omit<WalletUiOptions, "manager" | "mount">>): WalletToastConfig | undefined {
  const modalConfig = typeof options.modal === "object" ? options.modal : {};
  const raw = modalConfig.toast ?? options.ui?.toast;
  if (!raw) return undefined;
  const toast = raw === true ? {} : raw;
  return {
    language: modalUi.language,
    nonce: modalUi.nonce,
    messages: modalUi.messages,
    themeMode: modalUi.themeMode,
    themeName: modalUi.themeName,
    theme: modalUi.theme,
    customTheme: modalUi.customTheme,
    ...toast
  };
}

function createDefaultAdapters(options: CreateWalletClientOptions, onQr: (event: { adapterId: string; uri: string; deeplink?: string }) => void, onDisconnected: (adapterId: string) => void): WalletAdapter[] {
  const ids = options.wallets === "all" || !options.wallets ? undefined : new Set<string>(options.wallets);
  const adapters: WalletAdapter[] = [];
  const chainOptions = usesXahau(options) ? { supportedChains: { families: ["xrpl", "xahau"] } } : {};

  if (shouldInclude(ids, "xaman") && options.xamanClientId) {
    adapters.push(createXamanAdapter({ apiKey: options.xamanClientId, onQr, ...chainOptions }));
  }

  if (shouldInclude(ids, "gemwallet")) adapters.push(createGemWalletAdapter(chainOptions));
  if (shouldInclude(ids, "xyra") && (usesXahau(options) || ids?.has("xyra"))) adapters.push(createXyraAdapter(chainOptions));
  if (shouldInclude(ids, "crossmark")) adapters.push(createCrossmarkAdapter());
  if (ids?.has("clasp") || (options.clasp && shouldInclude(ids, "clasp"))) adapters.push(createClaspAdapter(options.clasp));
  if (options.privy && shouldInclude(ids, "privy")) {
    adapters.push(createPrivyAdapter({ ...options.privy, onDisconnected: () => {
      onDisconnected("privy");
      options.privy?.onDisconnected?.();
    } }));
  }
  if (shouldInclude(ids, "dropfi")) adapters.push(createDropFiAdapter());
  if (ids?.has("ghostsig")) adapters.push(createGhostsigAdapter(options.ghostsig));
  if (ids?.has("joey-wallet")) adapters.push(createJoeyWalletAdapter({ onDisconnected: () => onDisconnected("joey-wallet") }));
  if (shouldInclude(ids, "xrplsnap")) adapters.push(createXrplSnapAdapter());

  if (options.walletConnectProjectId && shouldIncludeWalletConnect(ids)) {
    const walletConnectUiMode = getWalletConnectUiMode(options);
    const appMetadata = resolveAppMetadata(options);
    adapters.push(...createWalletConnectAdapters({
      projectId: options.walletConnectProjectId,
      mode: walletConnectUiMode === "default" ? "default" : "details",
      wallets: resolveWalletConnectWallets(ids),
      metadata: createWalletConnectMetadata(appMetadata),
      onQr,
      signMessageDestination: options.walletConnectSignMessageDestination,
      useModal: walletConnectUiMode === "default" ? true : undefined,
      modalMode: walletConnectUiMode === "default" ? "always" : undefined
    }));
  }

  // Keep default Ledger XRPL-only until device/app-specific Xahau acceptance is recorded.
  if (shouldInclude(ids, "ledger")) adapters.push(createLedgerAdapter(ids?.has("ledger") ? chainOptions : {}));

  return adapters;
}

function usesXahau(options: CreateWalletClientOptions): boolean {
  return options.xahau !== undefined || XAHAU_NETWORKS.some(network => network.id === options.network)
    || options.networks?.some(network => network.family === "xahau") === true
    || options.protocols?.some(protocol => protocol.family === "xahau") === true;
}

function resolveModalOptions(options: CreateWalletKitOptions): { ui: Partial<Omit<WalletUiOptions, "manager" | "mount">>; autoOpen: boolean } {
  const modalConfig = typeof options.modal === "object" ? options.modal : {};
  const { autoOpen = false, ...modalUi } = modalConfig;
  const modalWidth = options.ui?.modal?.width ?? modalConfig.modal?.width;
  const walletConnectModeValue = options.ui?.walletConnect?.mode
    ?? modalConfig.walletConnect?.mode
    ?? "default";
  const merged: WalletKitUiConfig = {
    ...options.ui,
    ...modalUi,
    modal: {
      ...options.ui?.modal,
      ...modalConfig.modal,
      ...(modalWidth ? { width: modalWidth } : {})
    },
    walletConnect: {
      ...options.ui?.walletConnect,
      ...modalConfig.walletConnect,
      mode: walletConnectModeValue
    }
  };

  return {
    autoOpen,
    ui: createDefaultWalletUiConfig(merged)
  };
}

function resolveButtonOptions(options: CreateWalletKitOptions): (WalletButtonConfig & { target: WalletButtonTarget }) | undefined {
  if (!options.connectButton) return undefined;
  const raw = isConnectButtonTarget(options.connectButton)
    ? { target: options.connectButton }
    : options.connectButton;
  const buttonInput = raw as WalletKitConnectButtonConfig & { accountPanelMode?: WalletButtonConfig["accountPanelMode"] };
  if (!buttonInput.target) return undefined;
  const {
    accountStatus: _accountStatus,
    accountPanelMode: _accountPanelMode,
    showBalance,
    target,
    ...buttonConfig
  } = buttonInput;
  const identity = options.identity ?? {};
  const modalConfig = typeof options.modal === "object" ? options.modal : {};
  const ui: WalletUiConfig = {
    ...options.ui,
    ...modalConfig,
    modal: {
      ...options.ui?.modal,
      ...modalConfig.modal
    },
    accountPanel: {
      ...options.ui?.accountPanel,
      ...modalConfig.accountPanel
    },
    connectButton: {
      ...options.ui?.connectButton,
      ...modalConfig.connectButton
    },
    identity: {
      ...options.ui?.identity,
      ...modalConfig.identity,
      enabled: options.ui?.identity?.enabled ?? modalConfig.identity?.enabled ?? identity.web3Name,
      fallbackToAddress: options.ui?.identity?.fallbackToAddress ?? modalConfig.identity?.fallbackToAddress ?? identity.fallbackToAddress
    }
  };

  const resolvedShowBalance = resolveResponsiveValue(showBalance);
  const resolvedButtonConfig = {
    ...buttonConfig,
    ...(resolvedShowBalance === undefined ? {} : { showBalance: resolvedShowBalance })
  };

  return {
    target,
    ...resolveUiWalletButtonOptions(ui, resolvedButtonConfig)
  };
}

function resolveResponsiveValue<T>(value: ResponsiveValue<T> | undefined): T | undefined {
  if (value == null || typeof value !== "object" || !("smallScreen" in value || "largeScreen" in value)) return value as T | undefined;
  const isSmallScreen = typeof window !== "undefined" && window.matchMedia?.("(max-width: 640px)").matches;
  return isSmallScreen ? value.smallScreen ?? value.largeScreen : value.largeScreen ?? value.smallScreen;
}

function getWalletConnectUiMode(options: Pick<CreateWalletClientOptions, "ui">): WalletConnectMode {
  return options.ui?.walletConnect?.mode ?? "default";
}

function shouldInclude(ids: Set<string> | undefined, id: string): boolean {
  if (!ids) return true;
  if (id === "xrplsnap") {
    return ids.has("xrplsnap") || ids.has("xrpl-snap");
  }
  return ids.has(id);
}

function shouldIncludeWalletConnect(ids: Set<string> | undefined): boolean {
  if (!ids) return true;
  return ids.has("walletconnect") || ["staticbit", "bitget", "joey", "girin", "bifrost"].some((id) => ids.has(id));
}

function resolveWalletConnectWallets(ids: Set<string> | undefined): "all" | string[] {
  if (!ids || ids.has("walletconnect")) return "all";
  const walletIds = ["staticbit", "bitget", "joey", "girin", "bifrost"].filter((id) => ids.has(id));
  return walletIds.length ? walletIds : "all";
}

function getCurrentOrigin(): string {
  return typeof window !== "undefined" ? window.location.origin : "https://xrpl.org";
}

function resolveAppMetadata(options: Pick<CreateWalletClientOptions, "metadata" | "appName" | "appDescription" | "appUrl" | "appIcons">): ResolvedWalletKitMetadata {
  const name = nonEmptyString(options.metadata?.name) ?? nonEmptyString(options.appName) ?? "XRPL dApp";
  return {
    name,
    description: nonEmptyString(options.metadata?.description)
      ?? nonEmptyString(options.appDescription)
      ?? `${name} XRPL wallet connection`,
    url: nonEmptyString(options.metadata?.url)
      ?? nonEmptyString(options.appUrl)
      ?? getCurrentOrigin(),
    icons: normalizeIcons(options.metadata?.icons ?? options.appIcons)
  };
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function normalizeIcons(icons: unknown): string[] {
  if (!Array.isArray(icons)) return [];
  return icons.filter((icon): icon is string => typeof icon === "string" && icon.trim().length > 0);
}

function withoutKitOnlyOptions(options: CreateWalletClientOptions): WalletManagerConfig {
  const {
    adapters: _adapters,
    storage: _storage,
    walletConnectProjectId: _walletConnectProjectId,
    walletConnectSignMessageDestination: _walletConnectSignMessageDestination,
    xamanClientId: _xamanClientId,
    ghostsig: _ghostsig,
    clasp: _clasp,
    privy: _privy,
    xahau: _xahau,
    wallets: _wallets,
    ui: _ui,
    ...managerConfig
  } = options;
  return managerConfig;
}

export type XrplWalletKitAdapterId = WalletKitAdapterId;
export type CreateXrplWalletKitOptions = CreateWalletClientOptions;
export const createXrplWalletKit = createWalletClient;

function isConnectButtonTarget(value: CreateWalletKitOptions["connectButton"]): value is WalletButtonTarget {
  if (typeof value === "string") return true;
  return typeof HTMLElement !== "undefined" && value instanceof HTMLElement;
}
