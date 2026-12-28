import { WalletManager, createBrowserWalletStorage, sanitizeWalletUrl, adapterSupportsNetwork, getNativeAsset, getNetworkChainId } from "../../../packages/core/src";
import { Buffer } from "buffer";
import { createWalletAuth, formatAuthMessage } from "../../../packages/auth/src";
import { createDefaultWalletUiConfig, createXrpBalanceResolver, resolveWalletButtonOptions } from "../../../packages/ui/src";
import type { TransactionPayload, WalletAdapter } from "../../../packages/core/src";
import type { WalletBalanceResolver, WalletUiConfig, WalletUiLayout, WalletUiThemeMode } from "../../../packages/ui/src";

import "./styles.css";
import { mountReactPreview } from "./react-preview";
import { BATCH_TEST_ADAPTERS } from "../../shared/BatchPanel";
import { parseAgentPayment } from "./agent-payment";

if (!("Buffer" in globalThis)) {
  (globalThis as typeof globalThis & { Buffer: typeof Buffer }).Buffer = Buffer;
}

const PREVIEW_CONFIG = {
  kyraWalletOrigin: import.meta.env.VITE_KYRA_WALLET_ORIGIN?.trim() ?? "",
  privyAppId: import.meta.env.VITE_PRIVY_APP_ID?.trim() ?? "",
  privyClientId: import.meta.env.VITE_PRIVY_CLIENT_ID?.trim() || undefined,
  xamanClientId: import.meta.env.VITE_XAMAN_CLIENT_ID ?? "",
  walletConnectProjectId: import.meta.env.VITE_WALLETCONNECT_PROJECT_ID ?? "",
  walletConnectSignMessageDestination: import.meta.env.VITE_WALLETCONNECT_SIGN_MESSAGE_DESTINATION ?? "raAyazbgEkwzLByXipQuPLWFfnsPS1v1q9",
  metadata: {
    name: import.meta.env.VITE_XRPL_WALLET_KIT_APP_NAME ?? "XRPL Wallet Kit Preview",
    description: import.meta.env.VITE_XRPL_WALLET_KIT_APP_DESCRIPTION ?? "XRPL wallet adapter integration preview",
    url: import.meta.env.VITE_XRPL_WALLET_KIT_APP_URL ?? "http://127.0.0.1:5173",
    icons: []
  }
};

const events = document.querySelector<HTMLPreElement>("#events")!;
const session = document.querySelector<HTMLPreElement>("#session")!;
const walletConnectMode = document.querySelector<HTMLSelectElement>("#walletconnect-mode")!;
const walletLayout = document.querySelector<HTMLSelectElement>("#wallet-layout")!;
const uiTheme = document.querySelector<HTMLSelectElement>("#ui-theme")!;
const networkSelect = document.querySelector<HTMLSelectElement>("#network")!;
const chainSelect = document.querySelector<HTMLSelectElement>("#chain")!;
const maxFeeInput = document.querySelector<HTMLInputElement>("#max-fee-drops")!;
maxFeeInput.addEventListener("input", () => maxFeeInput.setCustomValidity(""));
const genericTx = document.querySelector<HTMLTextAreaElement>("#generic-tx")!;
const agentIntent = document.querySelector<HTMLTextAreaElement>("#agent-payment-intent")!;
const agentReview = document.querySelector<HTMLButtonElement>("#agent-payment-review")!;
const agentSubmit = document.querySelector<HTMLButtonElement>("#agent-payment-submit")!;
const agentResult = document.querySelector<HTMLPreElement>("#agent-payment-result")!;
let reviewedPayment: { tx: ReturnType<typeof parseAgentPayment>; session: NonNullable<ReturnType<WalletManager["getSession"]>> } | undefined;

agentIntent.addEventListener("input", () => {
  reviewedPayment = undefined;
  agentSubmit.disabled = true;
  agentResult.textContent = "";
});

agentReview.addEventListener("click", async () => {
  reviewedPayment = undefined;
  agentSubmit.disabled = true;
  agentReview.disabled = true;
  try {
    const session = manager?.getSession();
    if (!session || getSelectedNetwork() !== "testnet" || manager.getNetwork().id !== "testnet") {
      throw new Error("Connect a wallet on XRPL Testnet.");
    }
    if (!manager.getAdapter()?.capabilities.signAndSubmit) throw new Error("This wallet does not support signing and submitting.");
    const source = agentIntent.value;
    const tx = parseAgentPayment(source);
    const report = await manager.preflightTransaction({ txJson: { ...tx, Account: session.account.address }, preflight: {} }, "sign-and-submit");
    if (source !== agentIntent.value || session !== manager.getSession()) return;
    if (!report.allowed) throw new Error(report.issues.map(issue => issue.message).join("\n"));
    const drops = BigInt(tx.Amount);
    const amount = `${drops / 1_000_000n}.${String(drops % 1_000_000n).padStart(6, "0")}`.replace(/\.?0+$/, "");
    agentResult.textContent = [
      "XRPL Testnet", `From: ${session.account.address}`, `To: ${tx.Destination}`,
      `Amount: ${amount} XRP`, ...(tx.DestinationTag === undefined ? [] : [`Destination tag: ${tx.DestinationTag}`]),
      "Review the network fee in your wallet."
    ].join("\n");
    reviewedPayment = { tx, session };
    agentSubmit.disabled = false;
  } catch (error) {
    agentResult.textContent = error instanceof Error ? error.message : formatError(error);
  } finally {
    agentReview.disabled = false;
  }
});

agentSubmit.addEventListener("click", async () => {
  const reviewed = reviewedPayment;
  reviewedPayment = undefined;
  agentSubmit.disabled = true;
  if (!reviewed || reviewed.session !== manager?.getSession() || getSelectedNetwork() !== "testnet" || manager.getNetwork().id !== "testnet") {
    agentResult.textContent = "Wallet or network changed. Review the payment again.";
    return;
  }
  try {
    await runTransaction(agentResult, "agent_payment", { txJson: reviewed.tx, methodHint: "generic" }, true);
  } catch (error) {
    const failure = error as { code?: string; details?: { hash?: string; outcomeUnknown?: boolean } };
    const message = failure.details?.outcomeUnknown ? "Outcome unknown. Check the ledger before trying again." : formatError(error);
    showTransactionError(agentResult, [failure.code, message, failure.details?.hash].filter(Boolean).join("\n"));
  }
});
const genericTemplate = document.querySelector<HTMLSelectElement>("#generic-template")!;
const genericResult = document.querySelector<HTMLPreElement>("#generic-result")!;
const genericButton = document.querySelector<HTMLButtonElement>("#generic-sign-button")!;
const uriOperation = document.querySelector<HTMLSelectElement>("#uri-operation")!;
const uriButton = document.querySelector<HTMLButtonElement>("#uri-submit-button")!;
const uriResult = document.querySelector<HTMLPreElement>("#uri-result")!;
const initialUrl = new URL(window.location.href);
if (initialUrl.searchParams.get("chain") === "xahau") chainSelect.value = "xahau";
const privyCallbackPath = "/wallet/privy";
const privyNetworkKey = "xwk.preview.privyNetwork";
const returningFromPrivy = initialUrl.pathname === privyCallbackPath;
const privyReturnNetwork = returningFromPrivy ? sessionStorage.getItem(privyNetworkKey) : null;
const initialNetwork = privyReturnNetwork ?? initialUrl.searchParams.get("network");
if (initialNetwork && ["mainnet", "testnet", "devnet"].includes(initialNetwork)) networkSelect.value = initialNetwork;
if (chainSelect.value === "xahau" && networkSelect.value === "devnet") networkSelect.value = "testnet";
function saveNetworkSelection() {
  const url = new URL(window.location.href);
  url.searchParams.set("chain", chainSelect.value); url.searchParams.set("network", networkSelect.value);
  window.history.replaceState(window.history.state, "", url);
}
const walletList = document.querySelector<HTMLDivElement>("#wallet-list")!;
const transactionMode = document.querySelector<HTMLSelectElement>("#transaction-mode")!;
const paymentDestinationInput = document.querySelector<HTMLInputElement>("#payment-destination")!;
const paymentAmountInput = document.querySelector<HTMLInputElement>("#payment-amount")!;
const paymentSubmitButton = document.querySelector<HTMLButtonElement>("#payment-submit-button")!;
const paymentResult = document.querySelector<HTMLPreElement>("#payment-result")!;
const nftTokenIdInput = document.querySelector<HTMLInputElement>("#nft-token-id")!;
const nftOfferType = document.querySelector<HTMLSelectElement>("#nft-offer-type")!;
const nftOfferAmountInput = document.querySelector<HTMLInputElement>("#nft-offer-amount")!;
const nftOwnerInput = document.querySelector<HTMLInputElement>("#nft-owner")!;
const nftDestinationInput = document.querySelector<HTMLInputElement>("#nft-destination")!;
const nftOfferSubmitButton = document.querySelector<HTMLButtonElement>("#nft-offer-submit-button")!;
const nftOfferResult = document.querySelector<HTMLPreElement>("#nft-offer-result")!;
const nftSellOfferInput = document.querySelector<HTMLInputElement>("#nft-sell-offer")!;
const nftBuyOfferInput = document.querySelector<HTMLInputElement>("#nft-buy-offer")!;
const nftBrokerFeeInput = document.querySelector<HTMLInputElement>("#nft-broker-fee")!;
const nftAcceptSubmitButton = document.querySelector<HTMLButtonElement>("#nft-accept-submit-button")!;
const nftAcceptResult = document.querySelector<HTMLPreElement>("#nft-accept-result")!;
const nftBurnTokenIdInput = document.querySelector<HTMLInputElement>("#nft-burn-token-id")!;
const nftBurnOwnerInput = document.querySelector<HTMLInputElement>("#nft-burn-owner")!;
const nftBurnMemoInput = document.querySelector<HTMLInputElement>("#nft-burn-memo")!;
const nftBurnSubmitButton = document.querySelector<HTMLButtonElement>("#nft-burn-submit-button")!;
const nftBurnResult = document.querySelector<HTMLPreElement>("#nft-burn-result")!;
const signMessageInput = document.querySelector<HTMLTextAreaElement>("#sign-message")!;
const signMessageButton = document.querySelector<HTMLButtonElement>("#sign-message-button")!;
const resetMessageButton = document.querySelector<HTMLButtonElement>("#reset-message-button")!;
const signResult = document.querySelector<HTMLPreElement>("#sign-result")!;
const authStatementInput = document.querySelector<HTMLInputElement>("#auth-statement")!;
const authSignInButton = document.querySelector<HTMLButtonElement>("#auth-sign-in-button")!;
const authResult = document.querySelector<HTMLPreElement>("#auth-result")!;
const nativeSignInButton = document.querySelector<HTMLButtonElement>("#native-sign-in-button")!;
const nativeSignInResult = document.querySelector<HTMLPreElement>("#native-sign-in-result")!;

type WalletConnectMode = "default" | "list" | "group";
type SignMessagePreviewAdapter = WalletAdapter & {
  getSignMessageRequestPreview?: (request: { message: string; account?: { address: string } }) => unknown;
};

let manager: WalletManager;
let reactPreview: ReturnType<typeof mountReactPreview> | undefined;
let walletToast: { mount(): void; destroy(): void } | undefined;
let bootstrapRun = 0;
const hiddenWalletIds = new Set<string>();
let transactionPending = false;
const chainSupport = { families: ["xrpl", "xahau"] };
let activeWorkflow = "payment";
const workflowTabs = [...document.querySelectorAll<HTMLButtonElement>("[data-workflow]")];

function renderWorkspace() {
  document.querySelector<HTMLElement>("#xahau-nft")!.hidden = chainSelect.value !== "xahau";
  document.querySelector<HTMLElement>("#xrpl-nft")!.hidden = chainSelect.value === "xahau";
  for (const tab of workflowTabs) tab.hidden = chainSelect.value === "xahau" && tab.hasAttribute("data-xrpl-only");
  if (workflowTabs.find(tab => tab.dataset.workflow === activeWorkflow)?.hidden) activeWorkflow = "payment";
  for (const tab of workflowTabs) {
    const selected = tab.dataset.workflow === activeWorkflow;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }
  document.querySelectorAll<HTMLElement>("[data-workflow-panel]").forEach(panel => {
    panel.hidden = panel.dataset.workflowPanel !== activeWorkflow;
  });
  document.querySelectorAll<HTMLElement>("[data-workflow-group]").forEach(group => {
    group.hidden = !group.dataset.workflowGroup!.split(" ").includes(activeWorkflow);
  });
  document.querySelector<HTMLElement>(".transaction-toolbar")!.hidden = !["payment", "json", "nft"].includes(activeWorkflow);
}

for (const tab of workflowTabs) {
  tab.addEventListener("click", () => {
    activeWorkflow = tab.dataset.workflow!;
    renderWorkspace();
  });
  tab.addEventListener("keydown", event => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const visible = workflowTabs.filter(button => !button.hidden);
    const index = visible.indexOf(tab);
    const next = event.key === "Home" ? 0 : event.key === "End" ? visible.length - 1
      : (index + (event.key === "ArrowRight" ? 1 : -1) + visible.length) % visible.length;
    visible[next].click();
    visible[next].focus();
  });
}

chainSelect.addEventListener("change", () => {
  renderWorkspace();
  const devnet = networkSelect.querySelector<HTMLOptionElement>('option[value="devnet"]')!;
  devnet.disabled = chainSelect.value === "xahau";
  if (devnet.disabled && networkSelect.value === "devnet") networkSelect.value = "testnet";
  setDefaultSignMessage();
  document.querySelector("#payment-unit")!.textContent = chainSelect.value === "xahau" ? "Amount XAH" : "Amount XRP";
  document.querySelector<HTMLElement>("#batch-test")!.hidden = chainSelect.value === "xahau";
  maxFeeInput.closest("label")!.hidden = chainSelect.value !== "xahau";
  document.querySelector<HTMLOptionElement>('#generic-template option[value="Invoke"]')!.disabled = chainSelect.value !== "xahau";
  syncMainnetInvokeTemplate();
  saveNetworkSelection();
  resetPreview().catch(error => log("bootstrap_error", { message: formatError(error) }));
});
const templates: Record<string, TransactionPayload> = {
  Payment: { TransactionType: "Payment", Destination: "", Amount: "1" }, Invoke: { TransactionType: "Invoke", Destination: "" },
  InvokeMainnetNoop: {
    TransactionType: "Invoke",
    Destination: "rH8M9qWfWspxY93sDNEd43cVabpf29msLV",
    HookParameters: [{ HookParameter: { HookParameterName: "54455354", HookParameterValue: "77616C6C65742D6B6974" } }]
  },
  TrustSet: { TransactionType: "TrustSet", LimitAmount: { currency: "USD", issuer: "", value: "0" } },
  OfferCreate: { TransactionType: "OfferCreate", TakerGets: "1", TakerPays: { currency: "USD", issuer: "", value: "1" } },
  OfferCancel: { TransactionType: "OfferCancel", OfferSequence: 0 }, AccountSet: { TransactionType: "AccountSet" }
};
function syncMainnetInvokeTemplate() {
  const enabled = getSelectedNetwork() === "xahau-mainnet";
  genericTemplate.querySelector<HTMLOptionElement>('option[value="InvokeMainnetNoop"]')!.disabled = !enabled;
  if ((!enabled && genericTemplate.value === "InvokeMainnetNoop") ||
      (chainSelect.value !== "xahau" && genericTemplate.value === "Invoke")) {
    genericTemplate.value = chainSelect.value === "xahau" ? "Invoke" : "Payment";
    genericTx.value = JSON.stringify(templates[genericTemplate.value], null, 2);
  }
}
genericTemplate.addEventListener("change", () => { genericTx.value = JSON.stringify(templates[genericTemplate.value], null, 2); });
if (initialUrl.searchParams.get("template") === "invoke-mainnet" && getSelectedNetwork() === "xahau-mainnet") {
  genericTemplate.value = "InvokeMainnetNoop";
  genericTx.value = JSON.stringify(templates.InvokeMainnetNoop, null, 2);
  activeWorkflow = "json";
}
genericButton.addEventListener("click", () => {
  try {
    if (genericTemplate.value === "InvokeMainnetNoop" && getSelectedNetwork() !== "xahau-mainnet") throw new Error("Select Xahau Mainnet for this template.");
    const txJson: unknown = JSON.parse(genericTx.value);
    if (!txJson || typeof txJson !== "object" || Array.isArray(txJson)) throw new Error("Enter a transaction object");
    void runTransaction(genericResult, "generic", { txJson: txJson as TransactionPayload, methodHint: "generic" }).catch(error => showTransactionError(genericResult, formatError(error)));
  } catch (error) { showTransactionError(genericResult, formatError(error)); }
});

uriOperation.addEventListener("change", () => {
  renderUriFields();
  if (manager) renderTransactionState();
});
function renderUriFields() {
  const type = uriOperation.value;
  const visible = type === "URITokenMint" ? ["uri", "burnable"]
    : type === "URITokenCreateSellOffer" ? ["id", "amount", "destination"]
    : type === "URITokenBuy" ? ["id", "amount"] : ["id"];
  document.querySelectorAll<HTMLElement>("[data-uri-field]").forEach(field => {
    field.hidden = !visible.includes(field.dataset.uriField!);
  });
}
uriButton.addEventListener("click", () => {
  void submitUriToken().catch(error => showTransactionError(uriResult, formatError(error)));
});

async function submitUriToken() {
  if (chainSelect.value !== "xahau") throw new Error("Select Xahau for URIToken.");
  const input = (id: string) => document.querySelector<HTMLInputElement>(`#${id}`)!.value.trim();
  const type = uriOperation.value;
  const txJson: TransactionPayload = { TransactionType: type };
  if (type === "URITokenMint") {
    const uri = stringToHex(input("uri-value"));
    if (!uri || uri.length > 512) throw new Error("URI must be 1-256 UTF-8 bytes.");
    txJson.URI = uri;
    if (document.querySelector<HTMLInputElement>("#uri-burnable")!.checked) txJson.Flags = 1;
  } else {
    const id = input("uri-token-id");
    if (!/^[A-Fa-f0-9]{64}$/.test(id)) throw new Error("URITokenID must be 64 hex characters.");
    txJson.URITokenID = id.toUpperCase();
  }
  if (["URITokenCreateSellOffer", "URITokenBuy"].includes(type)) {
    const amount = input("uri-amount");
    if (!/^(0|[1-9]\d*)$/.test(amount)) throw new Error("Amount must be integer drops.");
    txJson.Amount = amount;
  }
  if (type === "URITokenCreateSellOffer" && input("uri-destination")) txJson.Destination = input("uri-destination");
  await runTransaction(uriResult, type, { txJson, methodHint: "generic" });
}
document.querySelector("#cancel-request-button")!.addEventListener("click", () => { manager.getPendingRequests().forEach(request => manager.cancelRequest(request.id)); });

transactionMode.addEventListener("change", () => renderTransactionState());

walletList.addEventListener("change", (event) => {
  const checkbox = event.target;
  if (!(checkbox instanceof HTMLInputElement) || !checkbox.dataset.walletId) return;
  if (checkbox.checked) hiddenWalletIds.delete(checkbox.dataset.walletId);
  else hiddenWalletIds.add(checkbox.dataset.walletId);
  reactPreview?.updateOptions(getWalletUiOptions(), getWalletButtonOptions());
});

[uiTheme, walletLayout].forEach((control) => {
  control.addEventListener("change", () => {
    reactPreview?.updateOptions(getWalletUiOptions(), getWalletButtonOptions());
    log("ui_config", getWalletUiOptions());
  });
});

walletConnectMode.addEventListener("change", () => {
  resetPreview().catch((error) => {
    log("bootstrap_error", { message: formatError(error) });
  });
});

[networkSelect].forEach((control) => control.addEventListener("change", () => {
  saveNetworkSelection();
  setDefaultSignMessage();
  syncMainnetInvokeTemplate();
  resetPreview().catch((error) => {
    log("bootstrap_error", { message: formatError(error) });
  });
}));

paymentSubmitButton.addEventListener("click", () => {
  submitPayment().catch((error) => {
    const message = formatError(error);
    showTransactionError(paymentResult, message);
    log("payment_error", { message });
  });
});

nftOfferSubmitButton.addEventListener("click", () => {
  submitNftOffer().catch((error) => {
    const message = formatError(error);
    showTransactionError(nftOfferResult, message);
    log("nft_offer_error", { message });
  });
});

nftAcceptSubmitButton.addEventListener("click", () => {
  acceptNftOffer().catch((error) => {
    const message = formatError(error);
    showTransactionError(nftAcceptResult, message);
    log("nft_accept_error", { message });
  });
});

nftBurnSubmitButton.addEventListener("click", () => {
  submitNftBurn().catch((error) => {
    const message = formatError(error);
    showTransactionError(nftBurnResult, message);
    log("nft_burn_error", { message });
  });
});

signMessageButton.addEventListener("click", () => {
  signMessage().catch((error) => {
    const message = formatError(error);
    signResult.textContent = message;
    log("sign_message_error", { message });
  });
});

resetMessageButton.addEventListener("click", () => {
  setDefaultSignMessage();
});

authSignInButton.addEventListener("click", () => {
  signInWithAuthServer().catch((error) => {
    const message = formatError(error);
    authResult.textContent = message;
    log("auth_sign_in_error", { message });
  });
});

nativeSignInButton.addEventListener("click", () => {
  signInNative().catch(error => { nativeSignInResult.textContent = formatError(error); });
});

async function signInNative() {
  const account = manager.getAccount();
  if (!account || !manager.getCapabilities()?.signIn) throw new Error("This wallet does not support native sign-in.");
  nativeSignInButton.disabled = true;
  try {
    const statement = authStatementInput.value.trim() || "Sign in to XRPL Wallet Kit Preview";
    const nonceResponse = await fetch("/api/native-sign-in/nonce", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ address: account.address, chainId: getNetworkChainId(manager.getNetwork()), statement }) });
    const challenge = await nonceResponse.json();
    if (!nonceResponse.ok) throw new Error(challenge.error);
    nativeSignInResult.textContent = "Awaiting native sign-in approval...";
    const proof = await manager.signIn({ nonce: challenge.nonce, statement });
    const verification = await fetch("/api/native-sign-in/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(proof) });
    const server = await verification.json();
    nativeSignInResult.textContent = JSON.stringify({ proof, server }, null, 2);
    if (!verification.ok) throw new Error(JSON.stringify(server));
  } finally { renderAuthState(); }
}

setDefaultSignMessage();
renderWorkspace();
renderUriFields();
document.querySelector("#payment-unit")!.textContent = chainSelect.value === "xahau" ? "Amount XAH" : "Amount XRP";
document.querySelector<HTMLElement>("#batch-test")!.hidden = chainSelect.value === "xahau";
maxFeeInput.closest("label")!.hidden = chainSelect.value !== "xahau";
document.querySelector<HTMLOptionElement>('#generic-template option[value="Invoke"]')!.disabled = chainSelect.value !== "xahau";
syncMainnetInvokeTemplate();
networkSelect.querySelector<HTMLOptionElement>('option[value="devnet"]')!.disabled = chainSelect.value === "xahau";

async function resetPreview() {
  transactionPending = false;
  bootstrapRun += 1;
  reactPreview?.destroy();
  manager?.destroy();
  walletToast?.destroy();
  reactPreview = undefined;
  walletToast = undefined;
  document.querySelectorAll(".xwk-overlay").forEach((node) => node.remove());
  document.querySelectorAll(".xwk-toast-root").forEach((node) => node.remove());
  await bootstrap(bootstrapRun);
}

async function bootstrap(run = bootstrapRun) {
  const [
    { createCrossmarkAdapter },
    { createDropFiAdapter },
    { createGemWalletAdapter },
    { createGhostsigAdapter },
    { createClaspAdapter },
    { createXyraAdapter },
    { createLedgerAdapter },
    { createJoeyWalletAdapter },
    { createWalletConnectAdapters, createWalletConnectMetadata },
    { createXamanAdapter },
    { createXrplSnapAdapter }
  ] = await Promise.all([
    import("../../../packages/adapters/crossmark/src"),
    import("../../../packages/adapters/dropfi/src"),
    import("../../../packages/adapters/gemwallet/src"),
    import("../../../packages/adapters/ghostsig/src"),
    import("../../../packages/adapters/clasp/src"),
    import("../../../packages/adapters/xyra/src"),
    import("../../../packages/adapters/ledger/src"),
    import("../../../packages/adapters/joey-wallet/src"),
    import("../../../packages/adapters/walletconnect/src"),
    import("../../../packages/adapters/xaman/src"),
    import("../../../packages/adapters/xrpl-snap/src")
  ]);
  if (run !== bootstrapRun) return;

  const WALLETCONNECT_METADATA = createWalletConnectMetadata(PREVIEW_CONFIG.metadata);
  const mode = getWalletConnectMode();
  const walletConnectAdapterMode = mode === "default" ? "default" : "details";
  const adapters: WalletAdapter[] = [];

  if (PREVIEW_CONFIG.xamanClientId) {
    adapters.push(createXamanAdapter({
      supportedChains: chainSupport,
      apiKey: PREVIEW_CONFIG.xamanClientId,
      onQr: ({ adapterId, uri, deeplink }) => manager.emitQr(adapterId, uri, deeplink)
    }));
  } else {
    log("config_warning", { message: "VITE_XAMAN_CLIENT_ID is not set; Xaman preview adapter is disabled." });
  }

  adapters.push(createGemWalletAdapter({ supportedChains: chainSupport }));
  adapters.push(createCrossmarkAdapter());
  adapters.push(createDropFiAdapter());
  adapters.push(createGhostsigAdapter());
  adapters.push(createClaspAdapter());
  adapters.push(createXyraAdapter({ supportedChains: chainSupport }));
  adapters.push(createJoeyWalletAdapter({ onDisconnected: () => manager?.emitDisconnected("joey-wallet") }));
  adapters.push(createXrplSnapAdapter({
    signMessageDestination: PREVIEW_CONFIG.walletConnectSignMessageDestination
  }));

  const canResumePrivy = !returningFromPrivy || privyReturnNetwork === "mainnet" || privyReturnNetwork === "testnet";
  if (PREVIEW_CONFIG.privyAppId && canResumePrivy && chainSelect.value === "xrpl" && networkSelect.value !== "devnet") {
    sessionStorage.setItem(privyNetworkKey, getSelectedNetwork());
    const { createPrivyAdapter } = await import("../../../packages/adapters/privy/src");
    adapters.push(createPrivyAdapter({
      appId: PREVIEW_CONFIG.privyAppId,
      clientId: PREVIEW_CONFIG.privyClientId,
      redirectUri: new URL(privyCallbackPath, location.origin).href,
      onDisconnected: () => manager?.emitDisconnected("privy")
    }));
  }

  if (PREVIEW_CONFIG.kyraWalletOrigin && networkSelect.value !== "devnet") {
    const { kyra } = await import("../../../packages/adapters/kyra/src");
    adapters.push(kyra({ walletOrigin: PREVIEW_CONFIG.kyraWalletOrigin }));
  }

  const protocolModule = chainSelect.value === "xahau" ? await import("../../../packages/xahau/src") : undefined;
  if (run !== bootstrapRun) return;
  const protocols = protocolModule ? [protocolModule.createXahauProtocol({ request: async (network, method, params, signal) => {
    const response = await fetch("/api/xahau/rpc", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ network: network.id, method, params: [params] }), signal });
    const body = await response.json();
    if (!response.ok || body.error || body.result?.error) throw new Error(body.result?.error_message ?? body.error ?? body.result?.error ?? "Xahau RPC failed");
    return body.result;
  } })] : [];
  manager = new WalletManager({
    protocols,
    networks: protocolModule ? [...protocolModule.XAHAU_NETWORKS] : undefined,
    metadata: PREVIEW_CONFIG.metadata,
    network: getSelectedNetwork(),
    batch: { adapterIds: BATCH_TEST_ADAPTERS },
    autoReconnect: true,
    accountStatus: { enabled: chainSelect.value === "xrpl" },
    persistTransactions: true,
    storage: createBrowserWalletStorage(`xwk.preview.${getSelectedNetwork()}.`),
    adapters
  });

  if (PREVIEW_CONFIG.walletConnectProjectId) {
    createWalletConnectAdapters({
      projectId: PREVIEW_CONFIG.walletConnectProjectId,
      metadata: WALLETCONNECT_METADATA,
      mode: walletConnectAdapterMode,
      wallets: "all",
      signMessageDestination: PREVIEW_CONFIG.walletConnectSignMessageDestination,
      onQr: ({ adapterId, uri, deeplink }) => manager.emitQr(adapterId, uri, deeplink),
      onDebug: (event) => log("walletconnect_debug", event)
    }).forEach((adapter) => manager.register(adapter));
  } else {
    log("config_warning", { message: "VITE_WALLETCONNECT_PROJECT_ID is not set; WalletConnect preview adapters are disabled." });
  }
  manager.register(createLedgerAdapter({ supportedChains: chainSupport }));

  const { createWalletToast } = await import("../../../packages/ui/src");
  if (run !== bootstrapRun) return;
  renderWalletList();
  walletToast = createWalletToast({
    manager,
    ...getWalletUiOptions(),
    position: "bottom-right",
    maxVisible: 3,
    autoDismissMs: 5000
  });
  walletToast.mount();
  manager.on("connecting", (event) => log("connecting", event));
  manager.on("connected", (event) => {
    log("connected", event);
    renderSession();
    renderTransactionState();
    renderSigningState();
    renderAuthState();
  });
  manager.on("disconnected", (event) => {
    log("disconnected", event);
    renderSession();
    renderTransactionState();
    renderSigningState();
    renderAuthState();
  });
  manager.on("session_restored", (event) => {
    log("session_restored", event);
    renderSession();
    renderTransactionState();
    renderSigningState();
    renderAuthState();
  });
  manager.on("session_stale", (event) => log("session_stale", event));
  manager.on("session_expired", (event) => log("session_expired", event));
  manager.on("qr", (event) => log("qr", { adapterId: event.adapterId, uriLength: event.uri.length, deeplink: event.deeplink }));
  manager.on("signing", (event) => log("signing", event));
  manager.on("signed", (event) => log("signed", event));
  manager.on("tx_submitted", (event) => log("tx_submitted", event));
  manager.on("tx_confirmed", (event) => log("tx_confirmed", event));
  manager.on("tx_failed", (event) => log("tx_failed", { hash: event.hash, message: formatError(event.error) }));
  manager.on("error", (event) => log("error", { message: formatError(event.error) }));

  renderSession();
  renderTransactionState();
  renderSigningState();
  renderAuthState();
  reactPreview = mountReactPreview(manager, getWalletUiOptions(), getWalletButtonOptions());
  log("ethereum_provider_debug", describeEthereumProviders());
  log("ready", { walletConnectMode: mode, wallets: manager.getWallets().map((wallet) => wallet.id) });
}

bootstrap().catch((error) => {
  log("bootstrap_error", { message: formatError(error) });
});

function renderSession() {
  const current = manager.getSession();
  session.textContent = current ? JSON.stringify(current, null, 2) : "No wallet connected.";
  const status = document.querySelector<HTMLElement>("#session-status")!;
  status.textContent = current ? `${current.wallet?.name ?? current.adapterId} · ${current.account.address}` : "Not connected";
  status.dataset.connected = String(Boolean(current));
}

function renderTransactionState() {
  const current = manager.getSession();
  const adapter = manager.getAdapter();
  const walletManagesFees = adapter?.capabilities.details?.walletManagesFees;
  maxFeeInput.closest("label")!.hidden = chainSelect.value !== "xahau" || Boolean(walletManagesFees);
  const submit = transactionMode.value === "sign-and-submit";
  const supported = supportsTransactionMode(adapter, submit);
  const canSign = Boolean(current && supported && !transactionPending);
  genericButton.disabled = !canSign;
  uriButton.disabled = !canSign || chainSelect.value !== "xahau" || Boolean(adapter?.capabilities.details?.supportedTransactionTypes && !adapter.capabilities.details.supportedTransactionTypes.includes(uriOperation.value));
  uriButton.textContent = uriOperation.value === "URITokenBuy"
    ? (submit ? "Accept sell offer" : "Sign offer acceptance")
    : (submit ? "Submit URIToken" : "Sign URIToken");
  genericButton.textContent = submit ? "Sign and submit transaction" : "Sign transaction";
  transactionMode.disabled = transactionPending;
  paymentSubmitButton.disabled = !canSign;
  nftOfferSubmitButton.disabled = !canSign;
  nftAcceptSubmitButton.disabled = !canSign;
  nftBurnSubmitButton.disabled = !canSign;
  if (chainSelect.value === "xahau") [nftOfferSubmitButton, nftAcceptSubmitButton, nftBurnSubmitButton].forEach(button => { button.disabled = true; });
  paymentSubmitButton.textContent = submit ? "Submit payment" : "Sign payment";
  nftOfferSubmitButton.textContent = submit ? "Create NFT offer" : "Sign NFT offer";
  nftAcceptSubmitButton.textContent = submit ? "Accept NFT offer" : "Sign NFT acceptance";
  nftBurnSubmitButton.textContent = submit ? "Burn NFT" : "Sign NFT burn";

  if (!current) {
    paymentResult.textContent = "Connect a wallet to test Payment signing.";
    nftOfferResult.textContent = "Connect a wallet to test NFT Offer signing.";
    nftAcceptResult.textContent = "Connect a wallet to test NFT Offer accept.";
    nftBurnResult.textContent = "Connect a wallet to test NFT Burn.";
    return;
  }

  if (!supported) {
    const message = `${current.wallet?.name ?? current.adapterId} does not support ${submit ? "signAndSubmit" : "sign-only"}.`;
    paymentResult.textContent = message;
    nftOfferResult.textContent = message;
    nftAcceptResult.textContent = message;
    nftBurnResult.textContent = message;
  }
}

function renderSigningState() {
  const current = manager.getSession();
  const adapter = manager.getAdapter();
  const canSignMessage = Boolean(current && adapter?.capabilities.signMessage);
  signMessageButton.disabled = !canSignMessage;
  if (!current) {
    signResult.textContent = "Connect a wallet to test message signing.";
    return;
  }
  if (!adapter?.capabilities.signMessage) {
    signResult.textContent = `${current.wallet?.name ?? current.adapterId} does not support signMessage.`;
  }
}

function renderAuthState() {
  const current = manager.getSession();
  const adapter = manager.getAdapter();
  const canSignMessage = Boolean(current && adapter?.capabilities.signMessage && chainSelect.value !== "xahau");
  nativeSignInButton.disabled = !(current && adapter?.capabilities.signIn && chainSelect.value !== "xahau");
  authSignInButton.disabled = !canSignMessage;
  if (chainSelect.value === "xahau") { authResult.textContent = "Xahau authentication needs a chain-aware backend; the XRPL auth server is not used."; return; }
  if (!current) {
    authResult.textContent = "Connect a wallet to test auth sign-in.";
    return;
  }
  if (!adapter?.capabilities.signMessage) {
    authResult.textContent = `${current.wallet?.name ?? current.adapterId} does not support signMessage, so auth sign-in is disabled.`;
  }
}

async function signMessage() {
  const current = manager.getSession();
  if (!current) throw new Error("Connect a wallet before signing a message.");
  const adapter = manager.getAdapter();
  if (!adapter?.capabilities.signMessage) throw new Error(`${current.wallet?.name ?? current.adapterId} does not support signMessage.`);
  const message = signMessageInput.value.trim();
  if (!message) throw new Error("Message is required.");
  const requestPreview = createSignMessageRequestPreview(adapter, current, message);
  signResult.textContent = JSON.stringify({
    status: "Requesting signature...",
    requestPreview
  }, null, 2);
  log("sign_message_request", requestPreview);
  const result = await manager.signMessage({ message });
  signResult.textContent = JSON.stringify({ requestPreview, result }, null, 2);
}

async function signInWithAuthServer() {
  const current = manager.getSession();
  if (!current) throw new Error("Connect a wallet before auth sign-in.");
  const adapter = manager.getAdapter();
  if (!adapter?.capabilities.signMessage) throw new Error(`${current.wallet?.name ?? current.adapterId} does not support signMessage.`);

  let lastServerResponse: unknown;
  const auth = createWalletAuth(manager, {
    async getNonce() {
      const response = await fetch(`/api/auth/nonce?chain=${encodeURIComponent(getNetworkChainId(manager.getNetwork()))}`, { credentials: "include" });
      const body = await response.json();
      lastServerResponse = body;
      if (!response.ok || !body?.nonce) throw new Error(`Nonce request failed: ${JSON.stringify(body, null, 2)}`);
      return body.nonce;
    },
    createMessage(params) {
      return formatAuthMessage(params);
    },
    async verify(params) {
      const response = await fetch("/api/auth/verify", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(params)
      });
      const body = await response.json();
      lastServerResponse = body;
      if (!response.ok || !body?.ok) {
        throw new Error(`Server verification failed: ${JSON.stringify(body, null, 2)}`);
      }
      return true;
    }
  }, {
    domain: window.location.host,
    uri: window.location.origin,
    chainId: getNetworkChainId(manager.getNetwork()),
    statement: authStatementInput.value.trim() || "Sign in to XRPL Wallet Kit Preview",
    expiresIn: 10 * 60
  });

  authResult.textContent = JSON.stringify({
    status: "Requesting nonce and wallet signature...",
    adapterId: current.adapterId,
    wallet: current.wallet?.name ?? adapter.metadata.name
  }, null, 2);
  log("auth_sign_in_start", { adapterId: current.adapterId, wallet: current.wallet?.name ?? adapter.metadata.name });

  try {
    const result = await auth.signIn();
    authResult.textContent = JSON.stringify({
      status: "Authenticated",
      result,
      server: lastServerResponse
    }, null, 2);
    log("auth_sign_in_success", { address: result.address, signatureKind: result.signatureKind, server: lastServerResponse });
  } catch (error) {
    authResult.textContent = JSON.stringify({
      status: "Authentication failed",
      error: parseFormattedError(error),
      server: lastServerResponse
    }, null, 2);
    throw error;
  } finally {
    auth.destroy();
  }
}

async function submitPayment() {
  const current = requireActiveTransactionWallet();
  const destination = paymentDestinationInput.value.trim();
  const amount = paymentAmountInput.value.trim();
  if (!destination) throw new Error("Destination address is required.");
  const drops = xrpToDrops(amount);
  const txJson: TransactionPayload = {
    TransactionType: "Payment",
    Account: current.account.address,
    Destination: destination,
    Amount: drops
  };
  const walletPayload = {
    amount: drops,
    destination
  };

  await runTransaction(paymentResult, "payment", {
    txJson,
    ...(manager.getSession()?.adapterId === "kyra" ? {} : { walletPayload }),
    methodHint: "payment",
  });
}

async function submitNftOffer() {
  const current = requireActiveTransactionWallet();
  const tokenId = nftTokenIdInput.value.trim();
  const amount = nftOfferAmountInput.value.trim();
  const owner = nftOwnerInput.value.trim();
  const destination = nftDestinationInput.value.trim();
  const offerType = nftOfferType.value === "buy" ? "buy" : "sell";
  if (!tokenId) throw new Error("NFTokenID is required.");
  if (!/^\d+$/.test(amount)) throw new Error("NFT offer amount must be drops.");
  if (offerType === "buy" && !owner) throw new Error("Owner address is required for buy offers.");

  const txJson: TransactionPayload = {
    TransactionType: "NFTokenCreateOffer",
    Account: current.account.address,
    NFTokenID: tokenId,
    Amount: amount,
    ...(offerType === "sell" ? { Flags: 1 } : { Owner: owner }),
    ...(destination ? { Destination: destination } : {})
  };
  const walletPayload = {
    NFTokenID: tokenId,
    amount,
    ...(offerType === "sell" ? { flags: 1 } : { owner }),
    ...(destination ? { destination } : {})
  };

  await runTransaction(nftOfferResult, "nft_offer", { txJson, walletPayload, methodHint: "createNFTOffer" });
}

async function acceptNftOffer() {
  const current = requireActiveTransactionWallet();
  const sellOffer = nftSellOfferInput.value.trim();
  const buyOffer = nftBuyOfferInput.value.trim();
  const brokerFee = nftBrokerFeeInput.value.trim();
  if (!sellOffer && !buyOffer) throw new Error("Enter a sell offer ID or buy offer ID.");
  if (brokerFee && !/^\d+$/.test(brokerFee)) throw new Error("Broker fee must be drops.");

  const txJson: TransactionPayload = {
    TransactionType: "NFTokenAcceptOffer",
    Account: current.account.address,
    ...(sellOffer ? { NFTokenSellOffer: sellOffer } : {}),
    ...(buyOffer ? { NFTokenBuyOffer: buyOffer } : {}),
    ...(brokerFee ? { NFTokenBrokerFee: brokerFee } : {})
  };
  const walletPayload = {
    ...(sellOffer ? { NFTokenSellOffer: sellOffer } : {}),
    ...(buyOffer ? { NFTokenBuyOffer: buyOffer } : {}),
    ...(brokerFee ? { NFTokenBrokerFee: brokerFee } : {})
  };

  await runTransaction(nftAcceptResult, "nft_accept", { txJson, walletPayload, methodHint: "acceptNFTOffer" });
}

async function submitNftBurn() {
  const current = requireActiveTransactionWallet();
  const tokenId = nftBurnTokenIdInput.value.trim();
  const owner = nftBurnOwnerInput.value.trim();
  const memo = nftBurnMemoInput.value.trim();
  if (!tokenId) throw new Error("NFTokenID is required.");
  if (!/^[A-Fa-f0-9]{64}$/.test(tokenId)) throw new Error("NFTokenID must be a 64-character hex string.");

  const txJson: TransactionPayload = {
    TransactionType: "NFTokenBurn",
    Account: current.account.address,
    NFTokenID: tokenId.toUpperCase(),
    ...(owner ? { Owner: owner } : {}),
    ...(memo ? { Memos: [{ Memo: { MemoData: stringToHex(memo) } }] } : {})
  };
  const walletPayload = {
    NFTokenID: tokenId.toUpperCase(),
    ...(owner ? { owner } : {})
  };

  await runTransaction(nftBurnResult, "nft_burn", { txJson, walletPayload, methodHint: "burnNFT" });
}

type PreviewTransactionRequest = {
  txJson: TransactionPayload;
  walletPayload?: unknown;
  methodHint: "payment" | "createNFTOffer" | "acceptNFTOffer" | "burnNFT" | "generic";
  submit: boolean;
};

async function runTransaction(target: HTMLPreElement, name: string, request: Omit<PreviewTransactionRequest, "submit">, submit = transactionMode.value === "sign-and-submit") {
  if (transactionPending) throw new Error("A transaction request is already pending.");
  const account = manager.getAccount();
  if (!account) throw new Error("Connect a wallet first");
  if (request.txJson.Account !== undefined && request.txJson.Account !== account.address) throw new Error("Transaction Account differs from the connected wallet");
  request = { ...request, txJson: { ...request.txJson, Account: account.address } };
  const requestPreview = createTransactionRequestPreview({ ...request, submit });
  showTransactionRequest(target, requestPreview.submit ? "Requesting signature and submit..." : "Requesting signature only (no submit)...", requestPreview);
  log(`${name}_request`, requestPreview);
  transactionPending = true;
  renderTransactionState();
  try {
    const result = requestPreview.submit
      ? await manager.signAndSubmit(requestPreview)
      : await manager.signTransaction(requestPreview);
    target.textContent = JSON.stringify({ mode: requestPreview.submit ? "sign-and-submit" : "sign-only", requestPreview, result }, null, 2);
  } finally {
    transactionPending = false;
    renderTransactionState();
  }
}

function createTransactionRequestPreview(request: PreviewTransactionRequest) {
  if (chainSelect.value === "xahau") {
    if (manager.getAdapter()?.capabilities.details?.walletManagesFees) {
      return { txJson: request.txJson, methodHint: "generic" as const, submit: request.submit };
    }
    const maxFeeDrops = maxFeeInput.value.trim();
    if (!/^[1-9]\d*$/.test(maxFeeDrops)) {
      const message = "Enter a positive Xahau fee limit (drops).";
      maxFeeInput.setCustomValidity(message);
      maxFeeInput.reportValidity();
      maxFeeInput.focus();
      throw new Error(message);
    }
    maxFeeInput.setCustomValidity("");
    return { txJson: request.txJson, methodHint: "generic" as const, submit: request.submit, maxFeeDrops };
  }
  // Include GhostSig's source tag in the preview for every transaction form.
  if (manager.getSession()?.adapterId === "ghostsig" && request.txJson.SourceTag === undefined) {
    return { ...request, txJson: { ...request.txJson, SourceTag: 0 } };
  }
  return request;
}

function showTransactionRequest(target: HTMLPreElement, status: string, requestPreview: unknown) {
  target.textContent = JSON.stringify({ status, requestPreview }, null, 2);
}

function showTransactionError(target: HTMLPreElement, message: string) {
  const current = parsePreJson(target);
  if (current && typeof current === "object" && "requestPreview" in current) {
    target.textContent = JSON.stringify({ ...current, error: message }, null, 2);
    return;
  }
  target.textContent = message;
}

function parsePreJson(target: HTMLPreElement): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(target.textContent || "");
    return parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function supportsTransactionMode(adapter: WalletAdapter | undefined, submit: boolean) {
  if (!adapter) return false;
  if (submit) return Boolean(adapter.capabilities.signAndSubmit && typeof adapter.signAndSubmit === "function");
  return typeof adapter.signTransaction === "function" ||
    (typeof adapter.signAndSubmit === "function" && Boolean(adapter.capabilities.details?.transactionModes?.includes("sign-only")));
}

function requireActiveTransactionWallet() {
  const current = manager.getSession();
  if (!current) throw new Error("Connect a wallet before signing a transaction.");
  const adapter = manager.getAdapter();
  const submit = transactionMode.value === "sign-and-submit";
  if (!supportsTransactionMode(adapter, submit)) throw new Error(`${current.wallet?.name ?? current.adapterId} does not support ${submit ? "signAndSubmit" : "sign-only"}.`);
  return current;
}

function stringToHex(value: string) {
  return Array.from(new TextEncoder().encode(value))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

function xrpToDrops(value: string) {
  const asset = getNativeAsset(manager.getNetwork());
  if (!/^\d+(\.\d{1,6})?$/.test(value)) throw new Error(`Enter ${asset} with up to 6 decimal places.`);
  const [whole, fraction = ""] = value.split(".");
  const drops = `${whole}${fraction.padEnd(6, "0")}`.replace(/^0+(?=\d)/, "");
  if (drops === "0") throw new Error(`${asset} amount must be positive.`);
  return drops;
}

function renderWalletList() {
  const rows = manager.getWallets().filter(wallet => adapterSupportsNetwork(manager.getAdapter(wallet.id)!, manager.getNetwork())).map((wallet) => {
    const row = document.createElement("label");
    row.className = "wallet-row";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = !hiddenWalletIds.has(wallet.id);
    checkbox.dataset.walletId = wallet.id;
    checkbox.setAttribute("aria-label", wallet.name);
    row.append(checkbox);

    const iconUrl = sanitizeWalletUrl(wallet.icon, { allowDataImage: true });
    if (iconUrl) {
      const icon = document.createElement("img");
      icon.className = "wallet-icon";
      icon.src = iconUrl;
      icon.alt = "";
      row.append(icon);
    }
    const info = document.createElement("span");
    info.className = "wallet-info";
    const name = document.createElement("strong");
    name.textContent = wallet.name;
    const detail = document.createElement("span");
    detail.textContent = `${wallet.id} | ${wallet.type}${chainSelect.value === "xahau" && wallet.id === "ledger" ? " | app/transaction dependent" : ""}`;
    info.append(name, detail);
    row.append(info);
    return row;
  });
  walletList.replaceChildren(...rows);
}

function getWalletUiConfig(): WalletUiConfig {
  return {
    mode: uiTheme.value as WalletUiThemeMode,
    modal: {
      title: "Connect Wallet",
      width: "default",
      footerText: "XRPL Wallet Kit"
    },
    walletList: {
      layout: getWalletLayout(),
      wallets: manager.getWallets().filter((wallet) => !hiddenWalletIds.has(wallet.id)).map((wallet) => wallet.id),
      showGroup: true,
      showInstalledBadge: true
    },
    walletConnect: {
      mode: getWalletConnectMode(),
      cta: "both",
      qr: {
        style: "dots",
        showLogo: false
      }
    }
  };
}

function getWalletUiOptions() {
  return createDefaultWalletUiConfig(getWalletUiConfig());
}

const defaultBalanceResolver = createXrpBalanceResolver();
const localBalanceResolver: WalletBalanceResolver = context => {
  const network = context.network;
  if (network?.family !== "xahau" || !["xahau-mainnet", "xahau-testnet"].includes(network.id)) return defaultBalanceResolver(context);
  const endpoint = new URL("/api/xahau/rpc", window.location.origin);
  endpoint.searchParams.set("network", network.id);
  return defaultBalanceResolver({ ...context, network: { ...network, httpRpcUrl: endpoint.href } });
};

function getWalletButtonOptions() {
  return resolveWalletButtonOptions(getWalletUiConfig(), {
    showBalance: true,
    balanceResolver: localBalanceResolver,
    showRecentTransactions: true,
    maxVisibleTransactions: 5
  });
}

function getWalletLayout(): WalletUiLayout {
  const value = walletLayout.value;
  if (value === "auto" || value === "card" || value === "icon") return value;
  return "list";
}

function getWalletConnectMode(): WalletConnectMode {
  const value = walletConnectMode.value;
  if (value === "list" || value === "group") return value;
  return "default";
}

function getSelectedNetwork() {
  const value = networkSelect.value;
  if (chainSelect.value === "xahau") return value === "testnet" ? "xahau-testnet" : "xahau-mainnet";
  if (value === "testnet" || value === "devnet") return value;
  return "mainnet";
}

function setDefaultSignMessage() {
  signMessageInput.value = `Login to XRPL Wallet Kit\nNetwork: ${getSelectedNetwork()}\nTimestamp: ${new Date().toISOString()}`;
}

function createSignMessageRequestPreview(adapter: WalletAdapter, current: NonNullable<ReturnType<WalletManager["getSession"]>>, message: string) {
  const request = { message, account: current.account };
  const previewAdapter = adapter as SignMessagePreviewAdapter;
  if (typeof previewAdapter.getSignMessageRequestPreview === "function") {
    return previewAdapter.getSignMessageRequestPreview(request);
  }

  return {
    adapterId: current.adapterId,
    wallet: current.wallet?.name ?? adapter.metadata.name,
    request
  };
}

function log(name: string, payload: unknown) {
  events.textContent = `${new Date().toLocaleTimeString()} ${name} ${JSON.stringify(payload)}\n${events.textContent}`;
}

function describeEthereumProviders() {
  const ethereum = (globalThis as typeof globalThis & { ethereum?: Record<string, unknown> }).ethereum;
  const providers = Array.isArray(ethereum?.providers) ? ethereum.providers as Record<string, unknown>[] : [];
  return {
    hasEthereum: Boolean(ethereum),
    root: describeEthereumProvider(ethereum, "root"),
    providers: providers.map((provider, index) => describeEthereumProvider(provider, String(index)))
  };
}

function describeEthereumProvider(provider: Record<string, unknown> | undefined, id: string) {
  if (!provider) return { id, present: false };
  return {
    id,
    present: true,
    isMetaMask: Boolean(provider.isMetaMask),
    isOkxWallet: Boolean(provider.isOkxWallet),
    isOKExWallet: Boolean(provider.isOKExWallet),
    hasMetaMaskApi: Boolean(provider._metamask),
    hasRequest: typeof provider.request === "function",
    keySample: Object.keys(provider).slice(0, 12)
  };
}

function formatError(error: unknown) {
  if (error instanceof Error) {
    const details = Object.fromEntries(Object.entries(error).filter(([, value]) => value !== undefined));
    return JSON.stringify({
      name: error.name,
      message: error.message,
      ...details
    }, null, 2);
  }

  if (typeof error === "string") return error;

  try {
    return JSON.stringify(error, null, 2);
  } catch {
    return String(error);
  }
}

function parseFormattedError(error: unknown) {
  const formatted = formatError(error);
  try {
    return JSON.parse(formatted);
  } catch {
    return formatted;
  }
}
