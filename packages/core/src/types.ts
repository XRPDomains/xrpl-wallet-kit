import type { WalletKitLogger, WalletKitLoggerOptions } from "./logger";
import type { WalletProtocol, WalletProtocolContext } from "./protocol";
import type { Transaction } from "xrpl";

export type WalletNetworkId = "mainnet" | "testnet" | "devnet" | (string & {});
export type WalletNetworkFamily = "xrpl" | (string & {});

/** Trusted application/preset configuration, not wallet-reported proof of network identity. */
export interface WalletProviderHints {
  readonly xaman?: string;
  readonly xyra?: string;
  readonly gemwallet?: { readonly chain: string; readonly network: string };
  readonly ledgerApp?: "XRP" | "XAH";
}

export interface WalletNetwork {
  id: WalletNetworkId;
  name: string;
  family?: WalletNetworkFamily;
  networkType: "MAINNET" | "TESTNET" | "DEVNET" | "CUSTOM";
  nativeAsset?: string;
  nativeAssetDecimals?: number;
  rpcUrl: string;
  httpRpcUrl?: string;
  walletConnectChainId?: string;
  networkId?: number;
  definitionsUrl?: string;
  explorerTxUrl?: string;
  explorerAccountUrl?: string;
  providerHints?: WalletProviderHints;
}

export type WalletAdapterType = "mobile" | "extension" | "walletconnect" | "snap" | "hardware" | "embedded" | "web";
export type WalletAdapterApiVersion = "1.0" | "1.1" | "1.2" | (string & {});

export interface WalletCapabilities {
  connect: boolean;
  disconnect?: boolean;
  signMessage?: boolean;
  signIn?: boolean;
  signTransaction?: boolean;
  signAndSubmit?: boolean;
  nftOffers?: boolean;
  payments?: boolean;
  qr?: boolean;
  deeplink?: boolean;
  switchNetwork?: boolean;
  details?: WalletCapabilityDetails;
}

export type WalletTransactionMode = "sign-only" | "sign-and-submit" | "multisign";

/** Criteria are ANDed. An omitted list is unrestricted; an empty list denies all. */
export interface WalletChainFilter {
  readonly families?: readonly WalletNetworkFamily[];
  readonly networkIds?: readonly WalletNetworkId[];
  readonly networkTypes?: readonly WalletNetwork["networkType"][];
}

export interface WalletCapabilityDetails {
  supportedNetworks?: readonly WalletNetworkId[];
  supportedChains?: WalletChainFilter;
  supportedTransactionTypes?: readonly string[];
  supportedMethods?: readonly string[];
  transactionModes?: readonly WalletTransactionMode[];
  /** The wallet prepares fees for an intent and cannot enforce a dApp-supplied fee ceiling. */
  walletManagesFees?: boolean;
}

export interface WalletMetadata {
  id: string;
  name: string;
  type: WalletAdapterType;
  icon?: string;
  group?: string;
  recommended?: boolean;
  homepage?: string;
  walletConnect?: {
    deeplink?: (uri: string) => string;
  };
}

export type WalletAvailabilityMap = Record<string, boolean>;

export interface WalletAccount {
  address: string;
  publicKey?: string;
  network?: WalletNetwork;
  networkType?: string;
  activationStatus?: "active" | "unfunded" | "unknown";
}

export interface WalletSessionBalance {
  value: string;
  formatted: string;
  symbol?: string;
  activationStatus?: "active" | "unfunded" | "unknown";
  spendable?: boolean;
  reserveLocked?: boolean;
  available?: string;
  availableFormatted?: string;
  total?: string;
  totalFormatted?: string;
  reserve?: string;
  ownerCount?: number;
  raw?: unknown;
}

export interface WalletSession {
  adapterId: string;
  wallet?: WalletMetadata;
  account: WalletAccount;
  connectedAt: number;
  expiresAt?: number;
  balance?: WalletSessionBalance;
  metadata?: Record<string, unknown>;
}

export interface WalletAppMetadata {
  name: string;
  description?: string;
  url?: string;
  icons?: string[];
}

export type XrplTransaction = Transaction;
export type CustomTransactionPayload = Record<string, unknown>;
export type TransactionPayload = XrplTransaction | CustomTransactionPayload;

export interface WalletRequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  requestId?: string;
  onRequestProgress?: (progress: WalletRequestProgress) => void;
}

export type WalletRequestState = "pending" | "opened" | "connected" | "signed" | "submitted" | "expired" | "cancelled" | "failed";
export type WalletRequestKind = "connect" | "sign-message" | "sign-in" | "sign-only" | "sign-and-submit";
export interface WalletRequestProgress {
  state: "opened" | "signed" | "submitted" | "expired";
  providerRequestId?: string;
  hash?: string;
}
export interface WalletRequest {
  readonly id: string;
  readonly adapterId: string;
  readonly kind: WalletRequestKind;
  readonly state: WalletRequestState;
  readonly pending: boolean;
  readonly startedAt: number;
  readonly updatedAt: number;
  readonly account?: string;
  readonly networkId?: WalletNetworkId;
  readonly providerRequestId?: string;
  readonly hash?: string;
  /** A cancelled/expired dispatched submission may still have reached the ledger. */
  readonly outcomeUnknown: boolean;
}

export interface SignMessageRequest extends WalletRequestOptions {
  message: string;
  account?: WalletAccount;
}

/** Wallet-native authentication. Nonce must be issued and consumed by the server. */
export interface SignInRequest extends WalletRequestOptions {
  nonce: string;
  statement?: string;
  resources?: readonly string[];
  account?: WalletAccount;
}

export type SignInResult = {
  address: string;
  chainId: string;
  nonce: string;
  proof: string;
  raw?: unknown;
} & ({
  mode: "caip122";
  signatureKind: "signature";
  message: string;
  signature: string;
  publicKey: string;
} | {
  mode: "challenge-v1";
  signatureKind: "signedTx";
  txBlob: string;
});

export type SignatureKind = "signature" | "signedTx";

export interface SignMessageResult {
  signatureKind: SignatureKind;
  proof?: string;
  signature?: string;
  txBlob?: string;
  publicKey?: string;
  raw?: unknown;
}

export interface AuthenticateRequest extends WalletRequestOptions {
  statement: string;
  expiresIn?: number;
  account?: WalletAccount;
}

export interface AuthenticateResult {
  address: string;
  message: string;
  signatureKind: SignatureKind;
  proof: string;
  signature?: string;
  txBlob?: string;
  publicKey?: string;
  issuedAt: string;
  expiresAt: string;
  statement: string;
  raw?: unknown;
}

export type WalletFeeStrategy = "base" | "open-ledger";

export interface SignAndSubmitRequest<TTransaction extends TransactionPayload = TransactionPayload> extends WalletRequestOptions {
  maxFeeDrops?: string;
  /** Overrides the Xahau protocol's fee strategy for this request. */
  feeStrategy?: WalletFeeStrategy;
  txJson: TTransaction;
  methodHint?: "payment" | "createNFTOffer" | "acceptNFTOffer" | "cancelNFTOffer" | "burnNFT" | "trustSet" | "setTrustline" | "generic";
  walletPayload?: unknown;
  submit?: boolean;
  preflight?: TransactionPreflightPolicy | false;
}

export interface SignTransactionRequest<TTransaction extends TransactionPayload = TransactionPayload> extends WalletRequestOptions {
  maxFeeDrops?: string;
  /** Overrides the Xahau protocol's fee strategy for this request. */
  feeStrategy?: WalletFeeStrategy;
  txJson: TTransaction;
  methodHint?: SignAndSubmitRequest["methodHint"];
  walletPayload?: unknown;
  preflight?: TransactionPreflightPolicy | false;
}

export interface TransactionPreflightIssue {
  code: string;
  severity: "error" | "warning";
  message: string;
  field?: string;
}

export interface TransactionPreflightContext {
  readonly txJson: Readonly<CustomTransactionPayload>;
  readonly account: Readonly<WalletAccount>;
  readonly network: Readonly<WalletNetwork>;
  readonly mode: "sign-only" | "sign-and-submit";
}

export type TransactionPreflightCheck = (context: TransactionPreflightContext) =>
  void | TransactionPreflightIssue | readonly TransactionPreflightIssue[] |
  Promise<void | TransactionPreflightIssue | readonly TransactionPreflightIssue[]>;

export interface TransactionPreflightPolicy {
  networkId?: WalletNetworkId;
  allowedTransactionTypes?: readonly string[];
  deniedTransactionTypes?: readonly string[];
  /** Integer drops. XRPL requires Fee; registered non-XRPL protocols may estimate and verify it before approval. */
  maxFeeDrops?: string;
  /** A validated ledger index supplied by the application, not fetched implicitly. */
  validatedLedgerIndex?: number;
  maxLedgerOffset?: number;
  requireLastLedgerSequence?: boolean;
  /** Application-owned checks, e.g. trust lines or destination tags. */
  checks?: readonly TransactionPreflightCheck[];
}

export interface TransactionPreflightReport {
  enabled: boolean;
  allowed: boolean;
  issues: readonly TransactionPreflightIssue[];
}

export interface SignTransactionResult {
  txBlob?: string;
  signed?: boolean;
  rejected?: boolean;
  raw?: unknown;
}

export interface TxResult {
  hash?: string;
  status?: string;
  signed?: boolean;
  rejected?: boolean;
  raw?: unknown;
}

export type WalletTransactionStatus = "submitted" | "confirmed" | "failed" | "unknown";

export interface WalletBatchResult {
  mode: "all-or-nothing";
  status: "pending" | "confirmed" | "failed" | "unknown";
  innerTransactions: { index: number; hash: string; status: "pending" | "confirmed" | "failed" | "unknown"; resultCode?: string }[];
}

export interface WalletTransaction {
  hash: string;
  status: WalletTransactionStatus;
  adapterId?: string;
  account?: WalletAccount;
  description?: string;
  submittedAt: number;
  confirmedAt?: number;
  failedAt?: number;
  result?: unknown;
  error?: unknown;
  metadata?: Record<string, unknown>;
  batch?: WalletBatchResult;
}

export interface AddWalletTransactionRequest {
  hash: string;
  status?: WalletTransactionStatus;
  adapterId?: string;
  account?: WalletAccount;
  description?: string;
  submittedAt?: number;
  confirmedAt?: number;
  failedAt?: number;
  result?: unknown;
  error?: unknown;
  metadata?: Record<string, unknown>;
  batch?: WalletBatchResult;
}

export interface ConnectOptions extends WalletRequestOptions {
  /** Supplied by the manager, never part of provider transaction JSON. */
  protocolContext?: WalletProtocolContext;
  network?: WalletNetwork;
  walletId?: string;
}

export interface ConnectResult {
  account: WalletAccount;
  session?: WalletSession;
  raw?: unknown;
}

export interface SwitchNetworkResult {
  network?: WalletNetwork;
  raw?: unknown;
}

export interface WalletInteraction {
  kind?: "method" | "email" | "code" | "review";
  title: string;
  description?: string;
  choices?: readonly { id: string; label: string; icon?: string; select: () => void }[];
  fields?: readonly { name: string; label: string; type: string; autocomplete?: string; inputMode?: string; placeholder?: string; codeLength?: number }[];
  details?: readonly { name: string; label: string; value: string }[];
  submitLabel?: string;
  submit?: (values: Record<string, string>) => Promise<void>;
  secondaryAction?: { label: string; run: () => Promise<void> };
  cancel: () => void;
}

export interface WalletAdapter {
  onInteraction?: (listener: (interaction: WalletInteraction | null) => void) => () => void;
  adapterApiVersion?: WalletAdapterApiVersion;
  metadata: WalletMetadata;
  capabilities: WalletCapabilities;
  isAvailable?: () => boolean | Promise<boolean>;
  connect: (options: ConnectOptions) => Promise<ConnectResult>;
  cancelPendingConnection?: () => void | Promise<void>;
  disconnect?: () => Promise<void>;
  restoreSession?: (session: WalletSession, options?: ConnectOptions) => Promise<ConnectResult | null>;
  /** Provider hydration budget; core caps this at 60 seconds. Defaults to 3 seconds. */
  restoreSessionTimeoutMs?: number;
  canRecoverSession?: (options: ConnectOptions) => boolean | Promise<boolean>;
  recoverSession?: (options: ConnectOptions) => Promise<ConnectResult | null>;
  switchNetwork?: (network: WalletNetwork) => Promise<SwitchNetworkResult | void>;
  signMessage?: (request: SignMessageRequest) => Promise<SignMessageResult>;
  signIn?: (request: SignInRequest) => Promise<SignInResult>;
  signTransaction?: (request: SignTransactionRequest) => Promise<SignTransactionResult>;
  signAndSubmit?: (request: SignAndSubmitRequest) => Promise<TxResult>;
}

export type WalletEventName =
  | "walletsChanged"
  | "destroyed"
  | "connecting"
  | "connected"
  | "disconnected"
  | "error"
  | "qr"
  | "signing"
  | "signed"
  | "rejected"
  | "accountChanged"
  | "networkChanged"
  | "tx_submitted"
  | "tx_confirmed"
  | "tx_failed"
  | "session_restored"
  | "session_stale"
  | "session_expired"
  | "transaction_preflight"
  | "request_changed";

export interface WalletEvents {
  walletsChanged: { wallets: WalletMetadata[] };
  destroyed: Record<string, never>;
  request_changed: { request: WalletRequest };
  connecting: { adapterId: string; recovering?: boolean };
  connected: { adapterId: string; account: WalletAccount; session?: WalletSession };
  disconnected: { adapterId?: string };
  error: { adapterId?: string; error: unknown };
  qr: { adapterId: string; uri: string; deeplink?: string };
  signing: { adapterId: string; kind: "message" | "transaction" | "sign-in" };
  signed: { adapterId: string; kind: "message" | "transaction" | "sign-in"; result: unknown };
  rejected: { adapterId: string; kind?: "message" | "transaction" | "sign-in"; error?: unknown };
  accountChanged: { adapterId: string; account: WalletAccount; previousAccount?: WalletAccount };
  networkChanged: { adapterId: string; network?: WalletNetwork; previousNetwork?: WalletNetwork };
  tx_submitted: { adapterId?: string; account?: WalletAccount; hash: string; result?: TxResult | WalletTransaction; transaction?: WalletTransaction };
  tx_confirmed: { adapterId?: string; account?: WalletAccount; hash: string; result?: unknown; transaction?: WalletTransaction };
  tx_failed: { adapterId?: string; account?: WalletAccount; hash?: string; error: unknown; transaction?: WalletTransaction };
  session_restored: { adapterId: string; account: WalletAccount; session: WalletSession; stale?: boolean };
  session_stale: { adapterId: string; account?: WalletAccount; session?: WalletSession; reason?: string; attempts?: number };
  session_expired: { adapterId?: string };
  transaction_preflight: { adapterId: string; mode: "sign-only" | "sign-and-submit"; report: TransactionPreflightReport };
}

export type WalletEventHandler<T extends WalletEventName> = (event: WalletEvents[T]) => void;

export interface WalletStorage {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
  removeItem(key: string): void | Promise<void>;
}

export interface WalletTransactionPersistenceConfig {
  max?: number;
  storage?: WalletStorage;
}

export interface StoredWalletSessionEnvelope {
  version: number;
  session: WalletSession;
  updatedAt: number;
}

export interface WalletManagerConfig {
  protocols?: readonly WalletProtocol[];
  /** Experimental opt-in allowlist, not a declaration that a provider supports Batch. */
  batch?: { adapterIds: readonly string[] };
  preflight?: TransactionPreflightPolicy;
  metadata?: WalletAppMetadata;
  appName?: string;
  appDescription?: string;
  appUrl?: string;
  appIcons?: string[];
  network?: WalletNetworkId;
  networks?: WalletNetwork[];
  adapters?: WalletAdapter[];
  storage?: WalletStorage;
  autoReconnect?: boolean;
  persistTransactions?: boolean | WalletTransactionPersistenceConfig;
  recoveryRetryDelaysMs?: number[];
  accountStatus?: {
    enabled?: boolean;
    timeoutMs?: number;
  };
  transactionConfirmation?: {
    enabled?: boolean;
    attempts?: number;
    intervalMs?: number;
    timeoutMs?: number;
  };
  logger?: WalletKitLogger | WalletKitLoggerOptions;
}

export type XrplNetworkId = WalletNetworkId;
export type XrplNetwork = WalletNetwork;
export type XrplTxJson = TransactionPayload;

