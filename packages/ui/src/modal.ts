import QRCodeStyling from "qr-code-styling";
import QRCode from "qrcode";
import { WalletKitError, WalletKitErrorCode, adapterSupportsNetwork, getErrorMessage, isWalletKitError, sanitizeWalletUrl } from "@xrpl-wallet-kit/core";
import type { WalletAdapter, WalletInteraction, WalletMetadata, WalletSession } from "@xrpl-wallet-kit/core";
import { resolveWalletUiOptions } from "./config";
import { resolveWalletUiMessages } from "./locales";
import { resolveWalletTheme } from "./themes";
import { ensureWalletStyle, lockPageScroll, unlockPageScroll } from "./dom";
import { QR_DARK, QR_LIGHT, QR_SIZE, WALLETCONNECT_GROUP_ICON } from "./icons";
import type { WalletInlineOptions, WalletInlineTarget, WalletUiConfig, WalletUiGroup, WalletUiLayout, WalletUiOptions, WalletUiSize, WalletUiTextSize, WalletUiTheme, WalletUiThemeMode } from "./types";

type WalletModalView = "list" | "connect" | "qr";


type WalletQrState =
    | { status: "loading"; adapterId: string; walletName: string }
    | { status: "ready"; adapterId: string; walletName: string; uri: string; deeplink?: string; copied: boolean }
    | { status: "rejected"; adapterId?: string; walletName: string }
    | { status: "timeout"; adapterId?: string; walletName: string }
    | { status: "error"; adapterId?: string; walletName: string; message: string; uri?: string; deeplink?: string };

type WalletPickerPresentation = "modal" | "inline";
let walletPickerInstanceId = 0;
const RECENT_WALLET_STORAGE_KEY = "xrpl-wallet-kit:recent-wallet";

interface OpenAndWaitRequest {
    promise: Promise<WalletSession>;
    resolve: (session: WalletSession) => void;
    reject: (error: Error) => void;
}

class WalletPickerView {
    protected options: WalletUiOptions;
    protected root?: HTMLDivElement;
    protected readonly presentation: WalletPickerPresentation;
    private readonly titleId: string;
    private qrUri: string;
    private qrCopied: boolean;
    private qrLightMode: boolean;
    private qrState?: WalletQrState;
    private pendingQr?: { adapterId: string; uri: string; deeplink?: string };
    private availability: Record<string, boolean>;
    private availabilityLoading: boolean;
    private availabilityRequest = 0;
    private availabilityTimer?: ReturnType<typeof setInterval>;
    private offEvents: Array<() => void>;
    private openHandlers: Set<() => void>;
    private closeHandlers: Set<() => void>;
    private connectHandlers: Set<(session: WalletSession) => void>;
    private onDocumentKeyDown: (event: KeyboardEvent) => void;
    private lastFocusedElement: HTMLElement | null = null;
    private qrCopyResetTimer?: number;
    private activeRequestAdapterId?: string;
    private offInteraction?: () => void;
    private interaction?: WalletInteraction;
    private activeGroupId?: string;
    private cachedStyleKey = "";
    private cachedStyle = "";
    private adaptiveLayout: "list" | "card" = "list";
    private adaptiveSignature = "";
    private adaptiveFrame?: number;
    private walletRefreshFrame?: number;
    private walletListMarkup = new WeakMap<HTMLElement, string>();
    private readonly onLayoutResize = () => this.scheduleAdaptiveLayout();
    private closeTimer?: number;
    private recentWalletId?: string;
    private openWaitRequest?: OpenAndWaitRequest;

    constructor(options: WalletUiOptions, presentation: WalletPickerPresentation) {
        this.qrUri = "";
        this.qrCopied = false;
        this.qrLightMode = false;
        this.availability = {};
        this.availabilityLoading = false;
        this.offEvents = [];
        this.openHandlers = new Set();
        this.closeHandlers = new Set();
        this.connectHandlers = new Set();
        this.presentation = presentation;
        this.titleId = `xwk-title-${++walletPickerInstanceId}`;
        this.onDocumentKeyDown = (event) => this.handleDocumentKeyDown(event);
        this.options = { manager: options.manager, mount: options.mount, ...resolveWalletUiOptions(options) };
        this.recentWalletId = this.readRecentWalletId();
        this.offEvents.push(options.manager.on("qr", ({ adapterId, uri, deeplink }) => this.showQr(adapterId, uri, deeplink)), options.manager.on("connecting", ({ adapterId, recovering }) => {
            if (!recovering) {
                this.setLoading(adapterId);
                this.bindInteraction(adapterId, false);
            }
        }), options.manager.on("connected", ({ adapterId, session }) => this.handleConnected(adapterId, session ?? options.manager.getSession())), options.manager.on("error", ({ adapterId, error }) => this.setError(error, adapterId)));
        if (presentation === "modal") this.offEvents.push(options.manager.on("signing", ({ adapterId, kind }) => {
            if (kind === "transaction") this.bindInteraction(adapterId, true);
        }));
        this.offEvents.push(options.manager.on("walletsChanged", () => {
            if (this.root?.dataset.xwkView === "list") void this.refreshAvailability();
        }));
        this.offEvents.push(options.manager.on("networkChanged", () => {
            this.activeGroupId = undefined;
            const footer = this.root?.querySelector(".xwk-footer");
            if (footer) footer.outerHTML = this.renderFooter();
            if (this.root?.dataset.xwkView === "list") this.renderView("list");
        }));
        if (typeof document !== "undefined") void this.refreshAvailability();
    }
    autoOpen() {
        this.open();
    }
    open() {
        this.activeGroupId = undefined;
        this.availabilityLoading = true;
        this.lastFocusedElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        this.renderView("list");
        this.openHandlers.forEach((handler) => handler());
        void this.refreshAvailability(true);
        if (this.availabilityTimer) clearInterval(this.availabilityTimer);
        let checks = 0;
        this.availabilityTimer = setInterval(() => {
            checks++;
            if (this.root?.dataset.xwkView === "list" && (checks <= 10 || checks % 5 === 0)) {
                void this.refreshAvailability(checks <= 10);
            }
        }, 1000);
        if (this.pendingQr) {
            const { adapterId, uri, deeplink } = this.pendingQr;
            this.pendingQr = undefined;
            this.showQr(adapterId, uri, deeplink);
        }
    }
    openAndWait(): Promise<WalletSession> {
        const session = this.options.manager.getSession();
        if (session)
            return Promise.resolve(session);
        if (this.openWaitRequest) {
            this.open();
            return this.openWaitRequest.promise;
        }
        const request = {} as OpenAndWaitRequest;
        request.promise = new Promise<WalletSession>((resolve, reject) => {
            request.resolve = resolve;
            request.reject = reject;
        });
        this.openWaitRequest = request;
        this.open();
        return request.promise;
    }
    close(notify = true, restoreFocus = notify, animate = true) {
        this.clearInteraction(notify);
        window.removeEventListener("resize", this.onLayoutResize);
        window.visualViewport?.removeEventListener("resize", this.onLayoutResize);
        if (this.adaptiveFrame !== undefined) window.cancelAnimationFrame(this.adaptiveFrame);
        this.adaptiveFrame = undefined;
        if (this.walletRefreshFrame !== undefined) window.cancelAnimationFrame(this.walletRefreshFrame);
        this.walletRefreshFrame = undefined;
        this.availabilityRequest++;
        if (this.availabilityTimer) clearInterval(this.availabilityTimer);
        this.availabilityTimer = undefined;
        if (notify)
            this.rejectOpenWait("Wallet picker was closed before a wallet connected.");
        document.removeEventListener("keydown", this.onDocumentKeyDown);
        if (this.qrCopyResetTimer)
            window.clearTimeout(this.qrCopyResetTimer);
        if (notify)
            void this.options.manager.cancelPendingConnection();
        this.resetQrState();
        const root = this.root;
        if (!root?.isConnected) {
            this.root = undefined;
            if (this.presentation === "modal")
                unlockPageScroll();
            if (restoreFocus)
                this.restoreFocus();
            if (notify)
                this.closeHandlers.forEach((handler) => handler());
            return;
        }
        const finishClose = () => {
            if (this.closeTimer) {
                window.clearTimeout(this.closeTimer);
                this.closeTimer = undefined;
            }
            root.remove();
            if (this.root === root)
                this.root = undefined;
            if (this.presentation === "modal")
                unlockPageScroll();
            if (restoreFocus)
                this.restoreFocus();
            if (notify)
                this.closeHandlers.forEach((handler) => handler());
        };
        if (this.presentation === "inline" || !animate || this.prefersReducedMotion()) {
            finishClose();
            return;
        }
        root.dataset.xwkState = "closing";
        if (this.closeTimer)
            window.clearTimeout(this.closeTimer);
        this.closeTimer = window.setTimeout(finishClose, 190);
    }
    destroy() {
        this.clearInteraction(true);
        this.availabilityRequest++;
        void this.options.manager.cancelPendingConnection();
        this.rejectOpenWait("Wallet picker was destroyed before a wallet connected.");
        this.close(false, false, false);
        if (this.qrCopyResetTimer)
            window.clearTimeout(this.qrCopyResetTimer);
        if (this.closeTimer)
            window.clearTimeout(this.closeTimer);
        this.offEvents.splice(0).forEach((off) => off());
        this.openHandlers.clear();
        this.closeHandlers.clear();
        this.connectHandlers.clear();
    }
    private resolveOpenWait(session: WalletSession) {
        const request = this.openWaitRequest;
        if (!request)
            return;
        this.openWaitRequest = undefined;
        request.resolve(session);
    }
    private rejectOpenWait(message: string) {
        const request = this.openWaitRequest;
        if (!request)
            return;
        this.openWaitRequest = undefined;
        request.reject(new WalletKitError(WalletKitErrorCode.CONNECTION_REJECTED, message));
    }
    isOpen(): boolean {
        return Boolean(this.root?.isConnected);
    }
    on(event: "open" | "close", handler: () => void): () => void;
    on(event: "connect", handler: (session: WalletSession) => void): () => void;
    on(event: "open" | "close" | "connect", handler: (() => void) | ((session: WalletSession) => void)): () => void {
        if (event === "connect") {
            const connectHandler = handler as (session: WalletSession) => void;
            this.connectHandlers.add(connectHandler);
            return () => {
                this.connectHandlers.delete(connectHandler);
            };
        }
        const handlers = event === "open" ? this.openHandlers : this.closeHandlers;
        const lifecycleHandler = handler as () => void;
        handlers.add(lifecycleHandler);
        return () => {
            handlers.delete(lifecycleHandler);
        };
    }
    onClose(handler: () => void): () => void {
        return this.on("close", handler);
    }
    updateOptions(options: WalletUiConfig & Partial<Pick<WalletUiOptions, "mount">>) {
        this.availabilityRequest++;
        this.options = { ...this.options, mount: options.mount ?? this.options.mount, ...resolveWalletUiOptions(options) };
        this.activeGroupId = undefined;
        this.adaptiveSignature = "";
        if (this.root?.dataset.xwkView === "list") {
            this.refreshWalletList();
            void this.refreshAvailability();
        }
    }
    private bind() {
        this.root?.querySelector("[data-xwk-close]")?.addEventListener("click", () => this.close());
        this.root?.querySelector("[data-xwk-back]")?.addEventListener("click", () => this.handleBack());
        this.root?.querySelector("[data-xwk-copy]")?.addEventListener("click", () => void this.copyQrUri());
        this.root?.querySelector("[data-xwk-retry]")?.addEventListener("click", () => void this.retryQrConnection());
        this.bindGroupButtons();
        this.bindWalletButtons();
        this.focusInitialElement();
    }
    private bindGroupButtons() {
        this.root?.querySelectorAll<HTMLElement>("[data-wallet-group-id]").forEach((button) => button.addEventListener("click", () => {
            const id = button.dataset.walletGroupId;
            if (id)
                this.showWalletGroup(id);
        }));
    }
    private bindWalletButtons() {
        this.root?.querySelectorAll<HTMLElement>("[data-wallet-id]").forEach((button) => button.addEventListener("click", async () => {
            const id = button.dataset.walletId;
            if (!id)
                return;
            const wallet = this.options.manager.getWallets().find((item) => item.id === id);
            const adapter = this.options.manager.getAdapter(id);
            try {
                if (this.shouldDelegateToWalletConnectModal(wallet, adapter)) {
                    this.activeRequestAdapterId = id;
                    if (this.presentation === "modal")
                        this.close(false, false, false);
                    await this.waitForPaint();
                    await this.options.manager.connect(id);
                    return;
                }
                this.setLoading(id);
                await this.waitForPaint();
                await this.options.manager.connect(id);
            }
            catch {
                // WalletManager emits the detailed error event; this catch keeps the click handler settled.
            }
        }));
    }
    private shouldDelegateToWalletConnectModal(wallet: WalletMetadata | undefined, adapter: WalletAdapter | undefined): boolean {
        return Boolean(this.isDefaultWalletConnectUiMode() && wallet?.id === "walletconnect" && wallet.type === "walletconnect" && adapter);
    }
    private bindChrome() {
        this.root?.querySelector("[data-xwk-close]")?.addEventListener("click", () => this.close());
        this.root?.querySelector("[data-xwk-back]")?.addEventListener("click", () => this.handleBack());
        this.root?.querySelector("[data-xwk-copy]")?.addEventListener("click", () => void this.copyQrUri());
        this.root?.querySelector("[data-xwk-qr-theme]")?.addEventListener("click", () => this.toggleQrTheme());
        this.root?.querySelector("[data-xwk-retry]")?.addEventListener("click", () => void this.retryQrConnection());
        this.focusInitialElement();
    }
    private handleBack() {
        if (this.interaction?.details) {
            this.close();
            return;
        }
        const interactionWallet = this.interaction && this.activeRequestAdapterId;
        this.clearInteraction(true);
        const groupId = this.activeGroupId;
        if (this.root?.dataset.xwkView === "qr" && groupId && this.getGroups().some((group) => group.id === groupId)) {
            void this.options.manager.cancelPendingConnection();
            this.resetQrState();
            this.renderView("list", false);
            this.showWalletGroup(groupId);
            return;
        }
        if (this.root?.dataset.xwkView === "qr" || this.root?.dataset.xwkView === "connect")
            void this.options.manager.cancelPendingConnection();
        this.showList();
        if (interactionWallet) {
            window.setTimeout(() => {
                if (this.root?.dataset.xwkView !== "list") return;
                const row = Array.from(this.root.querySelectorAll<HTMLElement>("[data-wallet-id]"))
                    .find(button => button.dataset.walletId === interactionWallet);
                row?.focus();
            }, 0);
        }
    }
    private async retryQrConnection() {
        const adapterId = this.qrState?.adapterId;
        if (!adapterId)
            return;
        const button = this.root?.querySelector<HTMLButtonElement>("[data-xwk-retry]");
        if (button) {
            button.disabled = true;
            button.classList.add("xwk-retrying");
            button.innerHTML = `${this.refreshIcon()} ${this.escapeHtml(this.messages().retrying)}`;
        }
        try {
            await this.waitForPaint();
            this.setLoading(adapterId);
            await this.waitForPaint();
            await this.options.manager.connect(adapterId);
        }
        catch {
            // WalletManager emits the detailed error event; keep the retry handler settled.
        }
    }
    private async copyQrUri() {
        if (!this.qrUri)
            return;
        await this.copyText(this.qrUri);
        this.qrCopied = true;
        if (this.qrState?.status === "ready")
            this.qrState = { ...this.qrState, copied: true };
        this.updateQrCopyButton();
        if (this.qrCopyResetTimer)
            window.clearTimeout(this.qrCopyResetTimer);
        this.qrCopyResetTimer = window.setTimeout(() => {
            this.qrCopied = false;
            if (this.qrState?.status === "ready")
                this.qrState = { ...this.qrState, copied: false };
            this.updateQrCopyButton();
        }, 1400);
    }
    private toggleQrTheme() {
        if (this.qrState?.status !== "ready")
            return;
        this.qrLightMode = !this.qrLightMode;
        const code = this.root?.querySelector(".xwk-qr-code");
        if (code instanceof HTMLElement)
            void this.renderQr(code, this.qrState.uri);
        this.updateQrThemeButton();
    }
    private async copyText(value: string): Promise<void> {
        if (navigator.clipboard?.writeText) {
            try {
                await navigator.clipboard.writeText(value);
                return;
            }
            catch {
                // Fall back for non-HTTPS legacy pages and embedded mobile browsers.
            }
        }
        const input = document.createElement("textarea");
        input.value = value;
        input.setAttribute("readonly", "true");
        input.style.position = "fixed";
        input.style.left = "-9999px";
        document.body.appendChild(input);
        try {
            input.select();
            input.setSelectionRange(0, input.value.length);
            document.execCommand("copy");
        }
        finally {
            input.remove();
        }
    }
    private resetQrState() {
        this.activeRequestAdapterId = undefined;
        if (this.qrCopyResetTimer) {
            window.clearTimeout(this.qrCopyResetTimer);
            this.qrCopyResetTimer = undefined;
        }
        this.qrUri = "";
        this.qrCopied = false;
        this.qrLightMode = false;
        this.pendingQr = undefined;
        this.qrState = undefined;
    }
    private updateQrCopyButton() {
        const button = this.root?.querySelector("[data-xwk-copy]");
        if (!button)
            return;
        button.innerHTML = this.renderQrCopyButtonContent();
        const liveRegion = this.root?.querySelector("[data-xwk-copy-live]");
        if (liveRegion)
            liveRegion.textContent = this.qrCopied ? this.messages().qrUriCopied : "";
    }
    private updateQrThemeButton() {
        const button = this.root?.querySelector("[data-xwk-qr-theme]");
        if (!button)
            return;
        button.innerHTML = this.qrThemeIcon();
        button.setAttribute("aria-label", this.qrLightMode ? "Use dark QR" : "Use light QR");
        button.setAttribute("title", this.qrLightMode ? "Use dark QR" : "Use light QR");
        button.setAttribute("aria-pressed", String(this.qrLightMode));
    }
    protected renderView(view: WalletModalView, animate = true) {
        const pendingQr = this.pendingQr;
        const activeRequestAdapterId = this.activeRequestAdapterId;
        this.close(false, false, false);
        this.pendingQr = pendingQr;
        this.activeRequestAdapterId = activeRequestAdapterId;
        this.adaptiveLayout = "list";
        this.adaptiveSignature = "";
        if (this.presentation === "modal") {
            this.removeExistingOverlays();
            lockPageScroll();
        }
        this.root = document.createElement("div");
        this.root.className = this.presentation === "inline" ? "xwk-overlay xwk-inline" : "xwk-overlay";
        this.root.dataset.xwkView = view;
        this.root.dataset.xwkState = animate ? "opening" : "open";
        this.root.innerHTML = this.renderShell();
        (this.options.mount ?? document.body).appendChild(this.root);
        if (animate) {
            window.requestAnimationFrame(() => {
                if (this.root?.isConnected)
                    this.root.dataset.xwkState = "open";
            });
        }
        if (this.presentation === "modal") {
            this.root.addEventListener("click", (event) => {
                if (event.target === this.root)
                    this.close();
            });
            document.addEventListener("keydown", this.onDocumentKeyDown);
        }
        this.bind();
        if (this.presentation === "modal") {
            window.addEventListener("resize", this.onLayoutResize);
            window.visualViewport?.addEventListener("resize", this.onLayoutResize);
        }
        this.scheduleAdaptiveLayout();
    }
    private ensureMounted(view: WalletModalView) {
        if (!this.root?.isConnected || !this.root.querySelector(".xwk-modal")) {
            this.renderView(view);
            return;
        }
        this.setView(view);
    }
    private setView(view: WalletModalView) {
        if (this.root)
            this.root.dataset.xwkView = view;
        this.focusInitialElement();
    }
    private handleDocumentKeyDown(event: KeyboardEvent) {
        if (!this.root?.isConnected)
            return;
        if (event.key === "Escape") {
            event.preventDefault();
            this.close();
            return;
        }
        if (event.key !== "Tab")
            return;
        const focusable = this.getFocusableElements();
        if (!focusable.length) {
            event.preventDefault();
            return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (event.shiftKey && active === first) {
            event.preventDefault();
            last.focus();
            return;
        }
        if (!event.shiftKey && active === last) {
            event.preventDefault();
            first.focus();
        }
    }
    private focusInitialElement() {
        if (this.presentation === "inline")
            return;
        window.setTimeout(() => {
            if (!this.root?.isConnected)
                return;
            (this.root.querySelector<HTMLElement>(".xwk-interaction [data-xwk-choice]") ?? this.root.querySelector<HTMLElement>(".xwk-modal"))?.focus({ preventScroll: true });
        }, 0);
    }
    private restoreFocus() {
        if (!this.lastFocusedElement?.isConnected)
            return;
        this.lastFocusedElement.focus({ preventScroll: true });
        this.lastFocusedElement = null;
    }
    private getFocusableElements(): HTMLElement[] {
        if (!this.root)
            return [];
        const selectors = [
            "button:not([disabled])",
            "a[href]",
            "input:not([disabled])",
            "select:not([disabled])",
            "textarea:not([disabled])",
            "[tabindex]:not([tabindex='-1'])"
        ].join(",");
        return Array.from(this.root.querySelectorAll<HTMLElement>(selectors))
            .filter((element) => element.offsetParent !== null && !element.classList.contains("xwk-hidden"));
    }
    private removeExistingOverlays() {
        const mount = this.options.mount ?? document.body;
        mount.querySelectorAll(".xwk-overlay").forEach((element) => element.remove());
    }
    private prefersReducedMotion(): boolean {
        return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    }
    private getGroups(): WalletUiGroup[] {
        if (this.options.walletConnectUiMode !== "group")
            return [];
        if (this.options.groups?.length)
            return this.options.groups;
        const walletConnectIds = this.getWallets()
            .filter((wallet) => wallet.group === "WalletConnect")
            .map((wallet) => wallet.id);
        return walletConnectIds.length
            ? [{ id: "walletconnect", name: "WalletConnect", icon: WALLETCONNECT_GROUP_ICON, walletIds: walletConnectIds, maxPreviewIcons: 5 }]
            : [];
    }
    private getWallets(): WalletMetadata[] {
        const manager = this.options.manager;
        const network = manager.getAccount()?.network ?? manager.getNetwork();
        const wallets = manager.getWallets().filter(wallet => {
            const adapter = manager.getAdapter(wallet.id);
            return adapter !== undefined && adapterSupportsNetwork(adapter, network);
        });
        const walletOrder = this.options.wallets;
        const orderedWallets = walletOrder !== undefined
            ? (() => {
                const byId = new Map(wallets.map((wallet) => [wallet.id, wallet]));
                return walletOrder
                    .map((id) => byId.get(id))
                    .filter((wallet): wallet is WalletMetadata => Boolean(wallet));
            })()
            : wallets;
        return this.sortWalletsByRecent(orderedWallets);
    }
    private sortWalletsByRecent(wallets: WalletMetadata[]): WalletMetadata[] {
        const recentWalletId = this.recentWalletId;
        if (!recentWalletId)
            return wallets;
        const index = wallets.findIndex((wallet) => wallet.id === recentWalletId);
        if (index <= 0)
            return wallets;
        const next = wallets.slice();
        const [recent] = next.splice(index, 1);
        next.unshift(recent);
        return next;
    }
    private readRecentWalletId(): string | undefined {
        if (typeof window === "undefined")
            return undefined;
        try {
            return window.localStorage?.getItem(RECENT_WALLET_STORAGE_KEY) || undefined;
        }
        catch {
            return undefined;
        }
    }
    private writeRecentWalletId(adapterId: string) {
        this.recentWalletId = adapterId;
        if (typeof window === "undefined")
            return;
        try {
            window.localStorage?.setItem(RECENT_WALLET_STORAGE_KEY, adapterId);
        }
        catch {
            // Storage can be unavailable in private or embedded contexts; in-memory MRU still applies.
        }
    }
    private getGroupWallets(group: WalletUiGroup): WalletMetadata[] {
        const byId = new Map(this.getWallets().map((wallet) => [wallet.id, wallet]));
        return group.walletIds
            .map((id) => byId.get(id))
            .filter((wallet): wallet is WalletMetadata => Boolean(wallet));
    }
    private getUngroupedWallets(groups: WalletUiGroup[]): WalletMetadata[] {
        const groupedIds = new Set(groups.flatMap((group) => group.walletIds));
        return this.getWallets().filter((wallet) => !groupedIds.has(wallet.id));
    }
    private async refreshAvailability(refresh = false) {
        const request = ++this.availabilityRequest;
        try {
            const availability = await this.options.manager.getWalletAvailability({ refresh });
            if (request !== this.availabilityRequest) return;
            this.availability = availability;
        }
        catch {
            if (request !== this.availabilityRequest) return;
        }
        finally {
            if (request === this.availabilityRequest) this.availabilityLoading = false;
        }
        this.refreshWalletList();
    }
    private refreshWalletList(scheduleLayout = true) {
        if (this.root?.dataset.xwkView !== "list")
            return;
        if (this.deferPressedWalletRefresh()) return;
        const grid = this.root.querySelector<HTMLElement>(".xwk-grid");
        if (!grid)
            return;
        const active = document.activeElement;
        const focused = active instanceof HTMLElement && grid.contains(active) ? active : undefined;
        const walletId = focused?.dataset.walletId;
        const groupId = focused?.dataset.walletGroupId;
        const scrollTop = grid.scrollTop;
        const layout = this.getLayout();
        this.ensureStyles(this.resolveTheme(), layout, this.options.size ?? "default", this.options.textSize ?? "sm");
        const modal = this.root.querySelector<HTMLElement>(".xwk-modal");
        if (modal) {
            for (const name of Array.from(modal.classList)) {
                if (name.startsWith("xwk-layout-")) modal.classList.remove(name);
            }
            modal.classList.add(`xwk-layout-${layout}`);
        }
        const activeGroup = this.activeGroupId ? this.getGroups().find((group) => group.id === this.activeGroupId) : undefined;
        const markup = activeGroup
            ? this.getGroupWallets(activeGroup).map((wallet) => this.renderWallet(wallet, layout)).join("")
            : this.renderWalletList(layout);
        this.updateWalletGrid(grid, markup);
        grid.scrollTop = scrollTop;
        if (focused) {
            const replacement = Array.from(grid.querySelectorAll<HTMLElement>("[data-wallet-id], [data-wallet-group-id]"))
                .find(element => walletId ? element.dataset.walletId === walletId : groupId && element.dataset.walletGroupId === groupId);
            (replacement ?? this.root.querySelector<HTMLElement>("[data-xwk-close]") ?? this.root).focus({ preventScroll: true });
        }
        if (scheduleLayout) this.scheduleAdaptiveLayout();
    }
    private updateWalletGrid(grid: HTMLElement, markup: string) {
        if (this.walletListMarkup.get(grid) === markup) return;
        grid.innerHTML = markup;
        this.walletListMarkup.set(grid, markup);
        this.bindGroupButtons();
        this.bindWalletButtons();
    }
    private deferPressedWalletRefresh(): boolean {
        if (!this.root?.querySelector("[data-wallet-id]:active, [data-wallet-group-id]:active")) return false;
        // Replacing a pressed button before mouseup/touchend loses the native click.
        if (this.walletRefreshFrame === undefined) {
            this.walletRefreshFrame = window.requestAnimationFrame(() => {
                this.walletRefreshFrame = undefined;
                this.refreshWalletList();
            });
        }
        return true;
    }
    private getLayout(): Exclude<WalletUiLayout, "auto"> {
        const layout = this.options.layout ?? "list";
        return layout === "auto" ? this.adaptiveLayout : layout;
    }
    private scheduleAdaptiveLayout() {
        if (this.presentation !== "modal" || this.options.layout !== "auto" || this.adaptiveFrame !== undefined)
            return;
        this.adaptiveFrame = window.requestAnimationFrame(() => {
            this.adaptiveFrame = undefined;
            if (this.root?.dataset.xwkView !== "list" || this.options.layout !== "auto") return;
            if (this.deferPressedWalletRefresh()) return;
            const body = this.root.querySelector<HTMLElement>(".xwk-body");
            const grid = this.root.querySelector<HTMLElement>(".xwk-grid");
            const modal = this.root.querySelector<HTMLElement>(".xwk-modal");
            if (!body || !grid || !modal || !grid.getClientRects().length) return;
            const entries = Array.from(grid.querySelectorAll<HTMLElement>(":scope > button"));
            const ids = entries.map(item => item.dataset.walletId ?? `group:${item.dataset.walletGroupId}`).sort();
            const signature = `${window.innerWidth}:${window.innerHeight}:${window.visualViewport?.height}:${modal.clientWidth}:${this.activeGroupId ?? ""}:${ids.join(",")}`;
            if (signature === this.adaptiveSignature) return;
            this.adaptiveSignature = signature;
            // Measure native List only when geometry or membership changes, not on badge refreshes.
            if (this.adaptiveLayout !== "list") {
                this.adaptiveLayout = "list";
                this.refreshWalletList(false);
            }
            if (entries.length > 1 && body.scrollHeight > body.clientHeight + 1) {
                this.adaptiveLayout = "card";
                this.refreshWalletList(false);
            }
        });
    }
    private showList() {
        this.activeGroupId = undefined;
        this.resetQrState();
        if (!this.root?.querySelector(".xwk-list")) {
            this.renderView("list", false);
            return;
        }
        this.ensureMounted("list");
        this.root?.querySelector(".xwk-list")?.classList.remove("xwk-hidden");
        this.root?.querySelector(".xwk-qr")?.classList.add("xwk-hidden");
        this.root?.querySelector(".xwk-connect")?.classList.add("xwk-hidden");
        this.root?.querySelector("[data-xwk-back]")?.classList.add("xwk-hidden");
        const title = this.root?.querySelector(".xwk-title");
        if (title)
            title.textContent = this.options.title ?? this.messages().connectWallet;
        const grid = this.root?.querySelector<HTMLElement>(".xwk-grid");
        if (grid)
            this.updateWalletGrid(grid, this.renderWalletList(this.getLayout()));
        this.scheduleAdaptiveLayout();
    }
    private showWalletGroup(groupId: string) {
        const group = this.getGroups().find((item) => item.id === groupId);
        if (!group || !this.root)
            return;
        this.resetQrState();
        this.activeGroupId = groupId;
        this.ensureMounted("list");
        this.root.querySelector(".xwk-list")?.classList.remove("xwk-hidden");
        this.root.querySelector(".xwk-qr")?.classList.add("xwk-hidden");
        this.root.querySelector(".xwk-connect")?.classList.add("xwk-hidden");
        this.root.querySelector("[data-xwk-back]")?.classList.remove("xwk-hidden");
        const title = this.root.querySelector(".xwk-title");
        if (title)
            title.textContent = group.name;
        const grid = this.root.querySelector<HTMLElement>(".xwk-grid");
        if (grid)
            this.updateWalletGrid(grid, this.getGroupWallets(group).map((wallet) => this.renderWallet(wallet, this.getLayout())).join(""));
        this.scheduleAdaptiveLayout();
    }
    private showQr(adapterId: string, uri: string, deeplink?: string) {
        if (this.isStaleAdapterEvent(adapterId))
            return;
        if (!this.root) {
            this.pendingQr = { adapterId, uri, deeplink };
            return;
        }
        this.qrUri = uri;
        const wallet = this.options.manager.getWallets().find((item) => item.id === adapterId);
        this.qrCopied = false;
        this.qrLightMode = false;
        this.qrState = {
            status: "ready",
            adapterId,
            walletName: wallet?.name ?? "WalletConnect",
            uri,
            deeplink,
            copied: false
        };
        this.renderQrShell(this.qrState);
        const code = this.root?.querySelector(".xwk-qr-code");
        if (code instanceof HTMLElement)
            void this.renderQr(code, uri);
    }
    private setLoading(adapterId: string) {
        this.activeRequestAdapterId = adapterId;
        const wallet = this.options.manager.getWallets().find((item) => item.id === adapterId);
        const adapter = this.options.manager.getAdapter(adapterId);
        if (this.shouldUseCustomWalletConnectQr(wallet, adapter)) {
            this.qrUri = "";
            this.qrCopied = false;
            this.qrState = {
                status: "loading",
                adapterId,
                walletName: wallet?.name ?? adapterId
            };
            this.renderQrShell(this.qrState);
            return;
        }
        this.renderConnectShell(wallet, adapterId);
    }
    private setError(error: unknown, adapterId?: string) {
        if (adapterId && this.isStaleAdapterEvent(adapterId))
            return;
        if (!adapterId && !this.activeRequestAdapterId && this.root?.dataset.xwkView !== "qr")
            return;
        const message = this.getFriendlyErrorMessage(error);
        if (this.root?.dataset.xwkView === "qr" || this.qrState) {
            const previous = this.qrState;
            if (this.isRejectedError(error, message)) {
                this.qrUri = "";
                this.qrCopied = false;
                this.qrState = {
                    status: "rejected",
                    adapterId: previous?.adapterId,
                    walletName: previous?.walletName ?? "WalletConnect"
                };
                this.renderQrShell(this.qrState);
                return;
            }
            if (this.isTimeoutError(error, message)) {
                this.qrUri = "";
                this.qrCopied = false;
                this.qrState = {
                    status: "timeout",
                    adapterId: previous?.adapterId,
                    walletName: previous?.walletName ?? "WalletConnect"
                };
                this.renderQrShell(this.qrState);
                return;
            }
            this.qrState = {
                status: "error",
                adapterId: previous?.adapterId,
                walletName: previous?.walletName ?? "WalletConnect",
                message
            };
            this.renderQrShell(this.qrState);
            return;
        }
        const status = this.root?.querySelector(".xwk-status");
        if (status) {
            status.textContent = message;
            status.classList.add("xwk-error");
            status.setAttribute("role", "alert");
        }
        const connectStatus = this.root?.querySelector(".xwk-connect-status");
        if (connectStatus) {
            connectStatus.textContent = message;
            connectStatus.classList.add("xwk-error-text");
            connectStatus.setAttribute("role", "alert");
        }
        const qrLoading = this.root?.querySelector(".xwk-qr-loading");
        if (qrLoading) {
            qrLoading.textContent = message;
            qrLoading.classList.add("xwk-error-text");
            qrLoading.setAttribute("role", "alert");
        }
    }
    private shouldUseCustomWalletConnectQr(wallet: WalletMetadata | undefined, adapter: WalletAdapter | undefined): boolean {
        return Boolean(!this.isDefaultWalletConnectUiMode() && adapter?.capabilities.qr && wallet?.group === "WalletConnect");
    }
    private isDefaultWalletConnectUiMode(): boolean {
        return !this.options.walletConnectUiMode || this.options.walletConnectUiMode === "default";
    }
    private handleConnected(adapterId: string, session: WalletSession | null) {
        if (this.isStaleAdapterEvent(adapterId))
            return;
        this.activeRequestAdapterId = undefined;
        this.writeRecentWalletId(adapterId);
        if (session) {
            this.resolveOpenWait(session);
            this.connectHandlers.forEach((handler) => handler(session));
        }
        if (this.presentation === "inline") {
            this.showList();
            const status = this.root?.querySelector(".xwk-status");
            if (status)
                status.textContent = this.messages().connected;
            return;
        }
        this.close(false, true);
    }
    private isStaleAdapterEvent(adapterId: string) {
        return !this.activeRequestAdapterId || this.activeRequestAdapterId !== adapterId;
    }
    private isRejectedError(error: unknown, message: string): boolean {
        if (isWalletKitError(error)) {
            return error.code === WalletKitErrorCode.CONNECTION_REJECTED || error.code === WalletKitErrorCode.SIGN_REJECTED;
        }
        return /reject|denied|cancelled|canceled|closed|user rejected|proposal expired|expired/i.test(message);
    }
    private isTimeoutError(error: unknown, message: string): boolean {
        if (isWalletKitError(error) && error.code === WalletKitErrorCode.REQUEST_TIMEOUT)
            return true;
        return /timeout|timed out/i.test(message);
    }
    private getFriendlyErrorMessage(error: unknown): string {
        const messages = this.messages();
        if (isWalletKitError(error)) {
            switch (error.code) {
                case WalletKitErrorCode.CONNECTION_REJECTED:
                case WalletKitErrorCode.SIGN_REJECTED:
                    return messages.requestRejected;
                case WalletKitErrorCode.REQUEST_TIMEOUT:
                    return messages.requestTimedOut;
                case WalletKitErrorCode.WALLET_NOT_INSTALLED:
                case WalletKitErrorCode.WALLET_NOT_AVAILABLE:
                    return messages.walletUnavailable ?? "Wallet unavailable here.";
                case WalletKitErrorCode.UNSUPPORTED_METHOD:
                    return messages.actionUnsupported ?? "Action not supported.";
                case WalletKitErrorCode.NETWORK_MISMATCH: {
                    const expected = error.details?.expected;
                    return typeof expected === "string"
                        ? this.formatDisplayErrorMessage(messages.switchWalletNetwork?.(expected) ?? `Switch wallet to ${expected}.`)
                        : messages.networkMismatch ?? "Check wallet network.";
                }
                default:
                    return this.formatDisplayErrorMessage(error.message);
            }
        }
        const message = getErrorMessage(error);
        if (/reject|denied|cancelled|canceled|closed|proposal expired|expired/i.test(message))
            return messages.requestRejected;
        if (/timeout|timed out/i.test(message))
            return messages.requestTimedOut;
        if (/not installed|provider is not available|not available/i.test(message))
            return messages.walletUnavailable ?? "Wallet unavailable here.";
        return this.formatDisplayErrorMessage(message);
    }
    private formatDisplayErrorMessage(message: string): string {
        const normalized = message.replace(/^Failed to connect [^:]{1,80}:\s*/i, "").replace(/\s+/g, " ").trim();
        if (!normalized)
            return this.messages().requestFailed ?? "Request failed. Try again.";
        if (normalized.length <= 180 && !/^\[?\{/.test(normalized))
            return normalized;
        if (/^\[?\{/.test(normalized))
            return this.messages().requestFailed ?? "Request failed. Try again.";
        return `${normalized.slice(0, 177).trimEnd()}...`;
    }
    private renderShellAttributes(className: string) {
        const semantics = this.presentation === "modal"
            ? `role="dialog" aria-modal="true"`
            : `role="region"`;
        return `class="${className}" ${semantics} aria-labelledby="${this.titleId}" tabindex="-1"`;
    }
    private renderHeaderEnd() {
        if (this.presentation === "inline")
            return `<span class="xwk-header-spacer" aria-hidden="true"></span>`;
        return `<button class="xwk-close" data-xwk-close aria-label="${this.escapeHtml(this.messages().close)}">&times;</button>`;
    }
    private renderShell() {
        const messages = this.messages();
        const theme = this.resolveTheme();
        const layout = this.getLayout();
        const size = this.options.size ?? "default";
        const textSize = this.options.textSize ?? "sm";
        this.ensureStyles(theme, layout, size, textSize);
        return `<section ${this.renderShellAttributes(`xwk-modal xwk-layout-${layout}`)}><div class="xwk-header"><button class="xwk-back xwk-hidden" data-xwk-back aria-label="${this.escapeHtml(messages.back)}">${this.backIcon()}</button><div class="xwk-title" id="${this.titleId}">${this.escapeHtml(this.options.title ?? messages.connectWallet)}</div>${this.renderHeaderEnd()}</div><div class="xwk-body"><div class="xwk-list"><div class="xwk-grid">${this.renderWalletList(layout)}</div><div class="xwk-status" role="status" aria-live="polite"></div></div><div class="xwk-connect xwk-hidden"><div class="xwk-spinner" aria-hidden="true"><div class="xwk-connect-icon"></div></div><strong class="xwk-connect-name"></strong><p class="xwk-connect-status" role="status" aria-live="polite">${this.escapeHtml(messages.approveRequest)}</p></div><div class="xwk-qr xwk-hidden"><h3 class="xwk-qr-title"></h3><div class="xwk-qr-code">${this.renderQrLoading()}</div><p class="xwk-qr-help">${this.escapeHtml(messages.waitingForWalletConnectUri)}</p></div></div>${this.renderFooter()}</section>`;
    }
    private renderFooter() {
        const brand = this.options.footerText ?? "XRPL Wallet Kit";
        const network = this.options.manager.getNetwork();
        const brandHtml = brand ? `<span class="xwk-footer-brand">${this.escapeHtml(brand)}</span>` : "";
        if (!network) return `<div class="xwk-footer">${brandHtml}</div>`;
        const family = (network.family ?? "xrpl").toLowerCase();
        const familyLabel = family === "xahau" ? "Xahau" : family.toUpperCase();
        const name = network.name?.trim() || String(network.id);
        const label = name.toLowerCase().includes(family) ? name : `${familyLabel} ${name}`;
        const testClass = network.networkType === "TESTNET" || network.networkType === "DEVNET" ? " xwk-footer-network-test" : "";
        const separator = brand ? '<span aria-hidden="true">&middot; </span>' : "";
        return `<div class="xwk-footer">${brandHtml}<span class="xwk-footer-network${testClass}">${separator}${this.escapeHtml(label)}</span></div>`;
    }
    private renderQrShell(state: WalletQrState) {
        const messages = this.messages();
        const theme = this.resolveTheme();
        const layout = this.getLayout();
        const size = this.options.size ?? "default";
        const textSize = this.options.textSize ?? "sm";
        const hasReadyUri = state.status === "ready" && Boolean(state.uri);
        const uri = state.status === "ready" ? state.uri : undefined;
        const deeplink = state.status === "ready" ? sanitizeWalletUrl(state.deeplink) : undefined;
        const qrCodeAttributes = hasReadyUri ? ` aria-hidden="true"` : "";
        const openAction = hasReadyUri && deeplink
            ? `<a class="xwk-action xwk-action-primary" data-xwk-open href="${this.escapeHtml(deeplink)}">${this.escapeHtml(messages.openWallet)}</a>`
            : "";
        const copyAction = hasReadyUri
            ? `<button class="xwk-action xwk-copy-inside" data-xwk-copy type="button">${this.renderQrCopyButtonContent()}</button>`
            : "";
        const qrThemeToggle = hasReadyUri
            ? `<button class="xwk-qr-theme-action" data-xwk-qr-theme type="button" aria-label="${this.qrLightMode ? "Use dark QR" : "Use light QR"}" title="${this.qrLightMode ? "Use dark QR" : "Use light QR"}" aria-pressed="${this.qrLightMode ? "true" : "false"}">${this.qrThemeIcon()}</button>`
            : "";
        const retryAction = state.status === "rejected" || state.status === "timeout" || state.status === "error"
            ? `<button class="xwk-action xwk-action-primary" data-xwk-retry type="button">${this.refreshIcon()} ${this.escapeHtml(messages.tryAgain)}</button>`
            : "";
        const readyActionsCount = [copyAction, openAction].filter(Boolean).length;
        const actions = copyAction || openAction || retryAction
            ? `<div class="xwk-qr-card-actions ${readyActionsCount > 1 ? "xwk-qr-card-actions-dual" : ""}">${copyAction}${openAction}${retryAction}</div>`
            : `<div class="xwk-qr-card-actions xwk-qr-card-actions-placeholder" aria-hidden="true"><button class="xwk-action xwk-copy-inside" type="button" disabled>${this.renderQrCopyButtonContent()}</button></div>`;
        const qrContent = state.status === "rejected"
            ? `<div class="xwk-qr-message" role="alert"><strong>${this.escapeHtml(messages.connectionCanceledTitle)}</strong><span>${this.escapeHtml(messages.requestRejected)}</span></div>`
            : state.status === "timeout"
                ? `<div class="xwk-qr-message xwk-error-text" role="alert"><strong>${this.escapeHtml(messages.connectionTimedOutTitle)}</strong><span>${this.escapeHtml(messages.requestTimedOut)}</span></div>`
            : state.status === "error"
                ? `<div class="xwk-qr-message xwk-error-text" role="alert"><strong>${this.escapeHtml(messages.connectionFailedTitle)}</strong><span>${this.escapeHtml(state.message)}</span></div>`
                : this.renderQrLoading();
        const qrFallback = "";
        const helpText = hasReadyUri
            ? messages.helpScan
            : state.status === "rejected"
                ? messages.helpTryAgainNewRequest
                : state.status === "timeout"
                    ? messages.helpTryAgainNewRequest
                : state.status === "error"
                    ? messages.pleaseTryAgain
                    : messages.waitingForWalletConnectUri;
        if (!this.root?.isConnected) {
            this.renderView("qr");
        }
        if (!this.root)
            return;
        this.root.dataset.xwkView = "qr";
        this.ensureStyles(theme, layout, size, textSize);
        this.root.innerHTML = `<section ${this.renderShellAttributes("xwk-modal xwk-qr-modal")}><div class="xwk-header"><button class="xwk-back" data-xwk-back aria-label="${this.escapeHtml(messages.back)}">${this.backIcon()}</button><div class="xwk-title" id="${this.titleId}">${this.escapeHtml(state.walletName)}</div>${this.renderHeaderEnd()}</div><div class="xwk-body"><div class="xwk-qr xwk-standalone-qr"><div class="xwk-qr-card"><div class="xwk-qr-code-wrap"><div class="xwk-qr-code"${qrCodeAttributes}>${qrContent}</div>${qrThemeToggle}</div>${qrFallback}${actions}</div><p class="xwk-qr-help">${this.escapeHtml(helpText)}</p><span class="xwk-sr-only">${this.escapeHtml(messages.qrSrHint)}</span><span class="xwk-sr-only" aria-live="assertive" data-xwk-copy-live></span></div></div>${this.renderFooter()}</section>`;
        this.bindChrome();
    }
    private renderQrLoading() {
        return `<span class="xwk-qr-loading xwk-qr-loading-skeleton" role="status" aria-live="polite"><span class="xwk-skeleton-qr xwk-qr-skeleton" aria-hidden="true"></span><span class="xwk-sr-only">${this.escapeHtml(this.messages().generatingQr)}</span></span>`;
    }
    private renderQrCopyButtonContent() {
        const messages = this.messages();
        return this.qrCopied ? `${this.checkIcon()} ${this.escapeHtml(messages.copied)}` : `${this.linkIcon()} ${this.escapeHtml(messages.copyUri)}`;
    }
    private clearInteraction(cancel = false) {
        const interaction = this.interaction;
        this.interaction = undefined;
        this.offInteraction?.();
        this.offInteraction = undefined;
        if (cancel) interaction?.cancel();
    }
    private bindInteraction(adapterId: string, review: boolean) {
        this.clearInteraction();
        const adapter = this.options.manager.getAdapter(adapterId);
        this.offInteraction = adapter?.onInteraction?.(interaction => {
            const previous = this.interaction;
            if (interaction && review && !this.root?.isConnected) {
                const unsubscribe = this.offInteraction;
                this.offInteraction = undefined;
                this.open();
                this.offInteraction = unsubscribe;
            }
            this.interaction = interaction ?? undefined;
            if (interaction) {
                this.renderInteraction(adapterId, interaction);
            } else if (previous?.details) {
                this.close(false, true);
            } else if (previous && this.root?.isConnected) {
                this.renderConnectShell(adapter?.metadata, adapterId);
            }
        });
    }
    private renderInteraction(adapterId: string, interaction: WalletInteraction) {
        const adapter = this.options.manager.getAdapter(adapterId);
        if (!this.root?.querySelector(".xwk-interaction-shell")) this.renderConnectShell(adapter?.metadata, adapterId);
        const body = this.root?.querySelector<HTMLElement>(".xwk-body");
        const title = this.root?.querySelector<HTMLElement>(".xwk-title");
        if (!body || !title) return;
        const messages = this.messages();
        const copy = messages.walletInteraction;
        const kind = interaction.kind;
        body.closest<HTMLElement>(".xwk-interaction-shell")!.toggleAttribute("data-xwk-review", kind === "review");
        body.scrollTop = 0;
        const titleText = (kind === "method" ? copy?.chooseMethod : kind === "email" ? copy?.emailTitle :
            kind === "code" ? copy?.codeTitle : kind === "review" ? copy?.reviewTitle : undefined) ?? interaction.title;
        const walletIcon = kind !== "review" ? sanitizeWalletUrl(adapter?.metadata.icon, { allowDataImage: true }) : undefined;
        if (walletIcon) {
            title.innerHTML = `<span class="xwk-interaction-title"><img src="${this.escapeHtml(walletIcon)}" alt=""><span>${this.escapeHtml(titleText)}</span></span>`;
        } else {
            title.textContent = titleText;
        }
        const submitLabel = (kind === "email" ? copy?.sendCode : kind === "code" ? copy?.verifyCode :
            kind === "review" ? copy?.approve : undefined) ?? interaction.submitLabel ?? messages.connect;
        const escape = (text: string) => this.escapeHtml(text);
        const statusIcons = `<span class="xwk-field-status" aria-hidden="true"><svg class="xwk-field-valid" viewBox="0 0 16 16" fill="none"><path d="m3 8 3 3 7-7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><svg class="xwk-field-invalid" viewBox="0 0 16 16" fill="none"><path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></span>`;
        const fields = interaction.fields?.map(field => {
            const label = escape((kind === "email" ? copy?.email : kind === "code" ? copy?.code : undefined) ?? field.label);
            const codeLength = field.codeLength && Number.isInteger(field.codeLength) && field.codeLength >= 4 && field.codeLength <= 12
                ? field.codeLength : undefined;
            const input = `<input required name="${escape(field.name)}" type="${escape(field.type)}" autocomplete="${escape(field.autocomplete ?? "off")}" inputmode="${escape(field.inputMode ?? "text")}" ${codeLength ? `maxlength="${codeLength}" pattern="[0-9]{${codeLength}}"` : `placeholder="${escape(field.placeholder ?? "")}"`}>`;
            const control = codeLength
                ? `<span class="xwk-code-control">${input}<span class="xwk-code-cells" aria-hidden="true">${"<span></span>".repeat(codeLength)}</span></span>`
                : input;
            return `<label class="xwk-interaction-field"><span class="${kind === "email" || kind === "code" ? "xwk-sr-only" : ""}">${label}</span><span class="xwk-field-control">${control}${statusIcons}</span></label>`;
        }).join("") ?? "";
        const description = (kind === "email" ? copy?.emailHint : kind === "code" ? copy?.codeHint : undefined) ?? interaction.description;
        const renderDetails = (entries: NonNullable<WalletInteraction["details"]>) => entries.map(detail => {
            const wide = kind === "review" && (detail.label === "Memos" || detail.value.includes("\n"));
            const amount = kind === "review" && detail.label === "Amount";
            return `<div class="xwk-interaction-detail${wide ? " xwk-review-wide" : ""}${amount ? " xwk-review-amount" : ""}"><dt>${escape(detail.label)}</dt><dd>${escape(detail.value)}</dd></div>`;
        }).join("");
        const entries = interaction.details ?? [];
        const technicalLabels = ["Sequence", "TicketSequence", "LastLedgerSequence", "NetworkID", "SigningPubKey"];
        const technical = kind === "review" ? entries.filter(detail => technicalLabels.includes(detail.label)) : [];
        const details = renderDetails(entries.filter(detail => !technical.includes(detail)));
        const choices = interaction.choices?.map((choice, index) => {
            const icon = this.renderWalletIcon({ id: choice.id, name: choice.label, type: "embedded", icon: choice.icon });
            return this.renderWalletRow(icon, choice.label, `data-xwk-choice="${index}"`);
        }).join("") ?? "";
        const submitIcon = kind === "email" ? this.sendIcon() : kind === "code" || kind === "review" ? this.checkIcon() : "";
        const submit = interaction.submit
            ? `<button class="xwk-action xwk-action-primary" type="submit">${submitIcon}<span>${escape(submitLabel)}</span></button>` : "";
        const secondary = interaction.secondaryAction
            ? `<button class="xwk-action" type="button" data-xwk-secondary>${kind === "code" ? this.refreshIcon() : ""}<span>${escape((kind === "code" ? copy?.resendCode : undefined) ?? interaction.secondaryAction.label)}</span></button>` : "";
        if (choices) {
            this.ensureStyles(this.resolveTheme(), "list", this.options.size ?? "default", this.options.textSize ?? "sm");
        }
        const content = `${description ? `<p class="xwk-interaction-description">${escape(description)}</p>` : ""}${choices ? `<div class="xwk-grid">${choices}</div>` : ""}${fields}${details ? `<dl class="xwk-interaction-details">${details}</dl>` : ""}`;
        const extra = technical.length ? `<details class="xwk-review-technical"><summary>${escape(copy?.technicalDetails ?? "Technical details")}</summary><dl class="xwk-interaction-details">${renderDetails(technical)}</dl></details>` : "";
        const cancel = kind === "review" ? `<button class="xwk-action" type="button" data-xwk-review-cancel>${escape(copy?.cancelReview ?? "Cancel")}</button>` : "";
        const actions = submit || secondary || cancel ? `<div class="xwk-interaction-actions">${cancel}${submit}${secondary}</div>` : "";
        body.innerHTML = `<form class="xwk-interaction" novalidate data-step="${escape(kind ?? "")}">${kind === "review" ? `<div class="xwk-review-scroll" tabindex="0" role="region" aria-labelledby="${this.titleId}">${content}${extra}</div>` : content}${actions}</form>`;
        const form = body.querySelector("form")!;
        const alert = document.createElement("p");
        alert.className = "xwk-interaction-error";
        alert.id = `${this.titleId}-interaction-error`;
        alert.setAttribute("role", "alert");
        alert.setAttribute("aria-atomic", "true");
        body.classList.add("xwk-interaction-body");
        if (kind === "review") form.querySelector(".xwk-interaction-actions")?.before(alert);
        else body.append(alert);
        const field = form.querySelector(".xwk-interaction-field");
        const fieldAlert = document.createElement("p");
        fieldAlert.className = "xwk-field-error";
        fieldAlert.id = `${this.titleId}-field-error`;
        fieldAlert.setAttribute("role", "alert");
        fieldAlert.setAttribute("aria-atomic", "true");
        field?.append(fieldAlert);
        form.querySelectorAll<HTMLElement>(".xwk-code-control").forEach(control => {
            const input = control.querySelector("input")!;
            const cells = control.querySelectorAll<HTMLElement>(".xwk-code-cells > span");
            const sync = () => {
                const digits = input.value.replace(/[^0-9]/g, "").slice(0, cells.length);
                if (input.value !== digits) input.value = digits;
                const start = input.selectionStart ?? digits.length;
                const end = input.selectionEnd ?? start;
                cells.forEach((cell, index) => {
                    cell.textContent = digits[index] ?? "";
                    cell.toggleAttribute("data-caret", start === end && index === Math.min(start, cells.length - 1));
                    cell.toggleAttribute("data-selection", index >= start && index < end);
                });
            };


            input.addEventListener("input", sync);
            input.addEventListener("focus", sync);
            input.addEventListener("select", sync);
            input.addEventListener("keyup", sync);
            input.addEventListener("click", sync);
            input.addEventListener("paste", event => {
                const digits = event.clipboardData?.getData("text").replace(/[^0-9]/g, "");
                if (!digits || digits.length < cells.length) return;
                event.preventDefault();
                input.value = digits.slice(0, cells.length);
                input.dispatchEvent(new Event("input", { bubbles: true }));
            });
        });

        const inputs = Array.from(form.querySelectorAll("input"));
        const setStatus = (input: HTMLInputElement, state?: "valid" | "invalid") => {
            const control = input.closest<HTMLElement>(".xwk-field-control")!;
            if (state) control.dataset.status = state;
            else delete control.dataset.status;
            if (state === "invalid") {
                input.setAttribute("aria-invalid", "true");
                input.setAttribute("aria-describedby", fieldAlert.id);
            } else {
                input.removeAttribute("aria-invalid");
                input.removeAttribute("aria-describedby");
            }
        };
        const emailIsValid = (input: HTMLInputElement) =>
            input.validity.valid && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value);
        const clearError = () => {
            alert.textContent = "";
            fieldAlert.textContent = "";

            inputs.forEach(input => setStatus(input, input.type === "email" && emailIsValid(input) ? "valid" : undefined));
        };
        const showError = (message: string, fields: readonly HTMLInputElement[]) => {

            (fields.length ? fieldAlert : alert).textContent = message;
            fields.forEach(input => setStatus(input, "invalid"));
        };
        form.addEventListener("input", clearError);
        inputs.filter(input => input.type === "email").forEach(input => {
            input.addEventListener("blur", () => {
                if (input.value && !emailIsValid(input)) showError(copy?.invalidEmail ?? input.validationMessage, [input]);
            });
        });
        const run = async (operation: () => void | Promise<void>, action?: HTMLElement | null) => {
            const buttons = Array.from(form.querySelectorAll("button"));
            clearError();
            action?.setAttribute("aria-busy", "true");
            buttons.forEach(button => { button.disabled = true; });
            try { await operation(); }
            catch (error) {
                const message = getErrorMessage(error);
                const isFieldError = (kind === "email" && /invalid email|valid email address/i.test(message)) ||
                    (kind === "code" && /invalid.*code|incorrect.*code|code.*expired/i.test(message));
                showError(message, isFieldError && action?.matches('[type="submit"]') ? inputs : []);
            } finally {
                action?.removeAttribute("aria-busy");
                buttons.forEach(button => { button.disabled = false; });
            }
        };
        form.querySelectorAll<HTMLButtonElement>("[data-xwk-choice]").forEach((button, index) => {
            button.addEventListener("click", () => void run(() => interaction.choices?.[index].select(), button));
        });
        form.addEventListener("submit", event => {
            event.preventDefault();
            const invalid = inputs.find(input => input.type === "email" ? !emailIsValid(input) : !input.validity.valid);
            if (invalid) {
                showError((invalid.type === "email" ? copy?.invalidEmail : kind === "code" ? copy?.invalidCode : undefined) ?? invalid.validationMessage, [invalid]);
                invalid.focus();
                return;
            }
            const values: Record<string, string> = Object.create(null);
            new FormData(form).forEach((value, key) => { values[key] = String(value); });
            void run(() => interaction.submit?.(values), (event as SubmitEvent).submitter as HTMLElement | null);
        });
        form.querySelector("[data-xwk-review-cancel]")?.addEventListener("click", () => interaction.cancel());
        form.querySelector("[data-xwk-secondary]")?.addEventListener("click", event => void run(() => interaction.secondaryAction?.run(), event.currentTarget as HTMLElement));
        form.querySelector<HTMLElement>("[data-xwk-choice]")?.focus();
    }
    private renderConnectShell(wallet: WalletMetadata | undefined, adapterId: string) {
        const messages = this.messages();
        const theme = this.resolveTheme();
        const layout = this.getLayout();
        const size = this.options.size ?? "default";
        const textSize = this.options.textSize ?? "sm";
        const walletName = wallet?.name ?? adapterId;
        const statusText = this.getConnectStatusText(wallet, adapterId);
        if (!this.root?.isConnected) {
            this.renderView("connect");
        }
        if (!this.root)
            return;
        this.root.dataset.xwkView = "connect";
        this.ensureStyles(theme, layout, size, textSize);
        const interactive = this.options.manager.getAdapter(adapterId)?.onInteraction;
        const loading = `<div class="xwk-connect xwk-standalone-connect"><div class="xwk-spinner" aria-hidden="true"><div class="xwk-connect-icon">${this.renderWalletIcon(wallet)}</div></div><strong class="xwk-connect-name">${this.escapeHtml(walletName)}</strong><p class="xwk-connect-status" role="status" aria-live="polite">${this.escapeHtml(statusText)}</p></div>`;
        const existing = interactive ? this.root.querySelector<HTMLElement>(".xwk-interaction-shell") : null;
        if (existing?.dataset.adapterId === adapterId) {
            const body = existing.querySelector<HTMLElement>(".xwk-body")!;
            existing.removeAttribute("data-xwk-review");
            body.classList.remove("xwk-interaction-body");
            body.innerHTML = loading;
            body.scrollTop = 0;
            existing.querySelector<HTMLElement>(".xwk-title")!.textContent = messages.connect;
            this.focusInitialElement();
            return;
        }
        const shellClass = interactive ? "xwk-modal xwk-connect-modal xwk-interaction-shell" : "xwk-modal xwk-connect-modal";
        this.root.innerHTML = `<section ${this.renderShellAttributes(shellClass)} data-adapter-id="${this.escapeHtml(adapterId)}"><div class="xwk-header"><button class="xwk-back" data-xwk-back aria-label="${this.escapeHtml(messages.back)}">${this.backIcon()}</button><div class="xwk-title" id="${this.titleId}">${this.escapeHtml(messages.connect)}</div>${this.renderHeaderEnd()}</div><div class="xwk-body">${loading}</div>${this.renderFooter()}</section>`;
        this.bindChrome();
    }
    private getConnectStatusText(wallet: WalletMetadata | undefined, adapterId: string) {
        const messages = this.messages();
        const adapter = this.options.manager.getAdapter(adapterId);
        const walletName = wallet?.name ?? adapter?.metadata.name ?? messages.walletFallbackName;
        if (adapterId === "ledger")
            return messages.ledgerConnectOnDevice ?? messages.confirmOnDevice(walletName);
        if (wallet?.type === "hardware")
            return messages.confirmOnDevice(walletName);
        if (wallet?.type === "walletconnect" || wallet?.group === "WalletConnect")
            return messages.openWalletAppApprove(walletName);
        if (wallet?.type === "mobile" || adapter?.capabilities.qr || adapter?.capabilities.deeplink)
            return messages.openWalletAppApprove(walletName);
        if (wallet?.type === "snap")
            return messages.approveBrowserWallet();
        return messages.clickConnectPopup(walletName);
    }
    private renderStyles(theme: Required<WalletUiTheme>, layout: WalletUiLayout, size: WalletUiSize, textSize: WalletUiTextSize) {
        const styleKey = `${layout}|${size}|${textSize}|${this.resolveThemeMode()}|${JSON.stringify(theme)}`;
        if (styleKey === this.cachedStyleKey)
            return this.cachedStyle;
        const cardLayout = layout === "card" || layout === "grid";
        const width = size === "wide" ? "640px" : size === "compact" ? "400px" : "520px";
        const gridColumns = layout === "icon" ? "repeat(4,minmax(0,1fr))" : cardLayout ? "repeat(3,minmax(0,1fr))" : "1fr";
        const textAlign = layout === "list" ? "left" : "center";
        const walletDirection = layout === "list" ? "row" : "column";
        const walletMinHeight = layout === "icon" ? "78px" : cardLayout ? "100px" : "64px";
        const iconSize = layout === "icon" ? "38px" : cardLayout ? "42px" : "40px";
        const groupDisplay = layout === "icon" ? "none" : "block";
        const titleFontSize = textSize === "lg" ? "20px" : textSize === "md" ? "18px" : "16px";
        const nameFontSize = textSize === "lg" ? "17px" : textSize === "md" ? "16px" : "15px";
        const gridNameFontSize = textSize === "lg" ? "14px" : textSize === "md" ? "13px" : "12px";
        const groupFontSize = textSize === "lg" ? "13px" : "12px";
        const bodyFontSize = textSize === "lg" ? "16px" : textSize === "md" ? "15px" : "14px";
        const walletNameColor = this.resolveThemeMode() === "dark" ? theme.foreground : "#333333";
        const badgeColor = this.resolveThemeMode() === "dark" ? "#cbd5e1" : "#5c6878";
        const badgeBackground = this.resolveThemeMode() === "dark" ? "rgba(255,255,255,.08)" : "#f0f1f3";
        const badgeBorder = this.resolveThemeMode() === "dark" ? "rgba(255,255,255,.10)" : "rgba(15,23,42,.08)";
        const badgeDot = this.resolveThemeMode() === "dark" ? "#94a3b8" : "#9ca3af";
        const recommendedBadgeBackground = this.resolveThemeMode() === "dark" ? "rgba(56,189,248,.12)" : "rgba(0,120,174,.10)";
        const recommendedBadgeBorder = this.resolveThemeMode() === "dark" ? "rgba(56,189,248,.22)" : "rgba(0,120,174,.18)";
        const miniIconBorder = this.resolveThemeMode() === "dark" ? "rgba(255,255,255,.12)" : "rgba(15,23,42,.08)";
        const actionBorder = this.resolveThemeMode() === "dark" ? "rgba(255,255,255,.10)" : "rgba(15,23,42,.08)";
        const spinnerPrimary = theme.muted;
        const spinnerSecondary = theme.spinnerTrail;
        const qrLoadingColor = theme.muted;
        const overlayBlur = theme.overlayBlur > 0 ? `blur(${theme.overlayBlur}px)` : "none";
        const styles = `.xwk-interaction{display:grid;gap:12px}
.xwk-interaction[data-step="email"],.xwk-interaction[data-step="code"]{max-width:360px;margin:0 auto;padding:6px 0 2px}.xwk-interaction[data-step="code"]{gap:9px;padding-block:0}
.xwk-interaction-description{margin:0;line-height:1.5;color:${theme.muted};overflow-wrap:anywhere}
.xwk-modal.xwk-interaction-shell{display:grid;grid-template-rows:auto minmax(0,1fr) auto;block-size:400px}@media(max-width:640px){.xwk-overlay .xwk-modal.xwk-interaction-shell{height:400px!important}}
.xwk-interaction-shell>.xwk-body{display:grid;align-content:safe center;max-height:none;min-height:0;padding-block:14px}
.xwk-interaction-shell>.xwk-interaction-body:has([data-step="review"]){align-content:start}.xwk-interaction-shell>.xwk-interaction-body:has([data-step="code"]){padding-block:8px}
.xwk-interaction-shell>.xwk-body>form{width:100%;box-sizing:border-box}
.xwk-interaction-shell>.xwk-body>.xwk-interaction-error{width:100%}
.xwk-interaction-body>.xwk-interaction-error,.xwk-field-error{box-sizing:border-box;block-size:1.35em;margin:0;overflow:auto;font-size:.9em;font-weight:400;line-height:1.25;overflow-wrap:anywhere;color:${theme.error}}.xwk-interaction-body>.xwk-interaction-error{margin:4px auto 0;max-width:360px;text-align:center}
.xwk-interaction-body>.xwk-interaction-error:empty{pointer-events:none}.xwk-field-control{position:relative;display:block}
.xwk-field-status{position:absolute;inset-inline-end:12px;top:50%;transform:translateY(-50%);pointer-events:none;z-index:2}
.xwk-field-status svg{display:none;width:17px;height:17px}
.xwk-field-control[data-status="valid"] .xwk-field-valid{display:block;color:${theme.success}}
.xwk-field-control[data-status="invalid"] .xwk-field-invalid{display:block;color:${theme.error}}
.xwk-interaction .xwk-field-control>input{padding-inline-end:38px}
.xwk-field-control[data-status="invalid"] .xwk-code-cells>span,.xwk-interaction .xwk-field-control[data-status="invalid"]>input{border-color:${theme.error}}
.xwk-field-control:has(.xwk-code-control) .xwk-field-status{top:6px;inset-inline-end:5px;transform:none}
.xwk-field-control:has(.xwk-code-control) .xwk-field-status svg{width:12px;height:12px}
.xwk-interaction-field{display:grid;gap:4px;font-weight:600}
.xwk-interaction input{box-sizing:border-box;width:100%;min-height:48px;background:${theme.background};color:${theme.foreground};border:1px solid ${theme.border};border-radius:${theme.walletRadius};padding:11px 14px;font:inherit;font-size:max(16px,1em);font-weight:400}
.xwk-interaction input::placeholder{color:${theme.muted}}
.xwk-interaction input:focus,.xwk-interaction button:focus-visible{outline:none}.xwk-interaction input:hover,.xwk-interaction input:focus{background:color-mix(in srgb,${theme.background},${theme.foreground} 5%)}.xwk-interaction button:focus-visible{background:color-mix(in srgb,${theme.surface},${theme.foreground} 8%)}
.xwk-code-control{position:relative;display:block}
.xwk-interaction .xwk-code-control input{position:absolute;inset:0;height:100%;z-index:1;opacity:0;cursor:text}
.xwk-code-cells{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:clamp(5px,2vw,10px)}
.xwk-code-cells>span{position:relative;display:grid;place-items:center;min-height:clamp(60px,15vw,65px);border:1px solid color-mix(in srgb,${theme.border},${theme.foreground} 17%);border-radius:${theme.walletRadius};background:${theme.surface};background:linear-gradient(175deg,color-mix(in srgb,${theme.surface},${theme.background} 64%),${theme.surface});box-shadow:inset 0 1px 0 color-mix(in srgb,${theme.foreground} 7%,transparent),0 2px 3px color-mix(in srgb,${theme.foreground} 8%,transparent);color:${theme.foreground};font-size:28px;font-weight:650;font-variant-numeric:tabular-nums;transition:background-color .16s,box-shadow .16s}
.xwk-code-cells>span:empty::before{content:"";width:7px;height:2px;border-radius:2px;background:${theme.muted};opacity:.48}
.xwk-code-control:focus-within .xwk-code-cells>span[data-caret]{background:color-mix(in srgb,${theme.surface},${theme.accent} 8%);box-shadow:inset 0 1px 2px color-mix(in srgb,${theme.foreground} 9%,transparent),0 2px 3px color-mix(in srgb,${theme.foreground} 7%,transparent)}
.xwk-code-control:focus-within [data-caret]:empty::before{visibility:hidden}
.xwk-code-control:focus-within [data-caret]::after{content:"";position:absolute;inset-block:30%;inset-inline-start:calc(50% - 1px);width:2px;border-radius:2px;background:${theme.accent};animation:xwk-caret-blink 1.1s step-end infinite}
.xwk-code-control:focus-within [data-caret]:not(:empty)::after{inset-inline-start:auto;inset-inline-end:18%}
.xwk-code-control:focus-within .xwk-code-cells>span[data-selection]{background:${theme.surfaceHover}}
${this.resolveThemeMode() === "dark" ? `
.xwk-code-cells>span{background:${theme.surface};background:linear-gradient(175deg,color-mix(in srgb,${theme.surface},${theme.foreground} 11%),color-mix(in srgb,${theme.surface},${theme.foreground} 4%));box-shadow:inset 0 1px 0 color-mix(in srgb,${theme.foreground} 13%,transparent),0 2px 4px color-mix(in srgb,${theme.background} 80%,transparent)}
.xwk-field-control:not([data-status="invalid"]) .xwk-code-cells>span{border-color:color-mix(in srgb,${theme.border},${theme.foreground} 30%)}
.xwk-code-cells>span:empty::before{opacity:.8}
.xwk-code-control:focus-within .xwk-code-cells>span[data-caret]{background:color-mix(in srgb,${theme.surface},${theme.accent} 16%);box-shadow:inset 0 1px 0 color-mix(in srgb,${theme.foreground} 15%,transparent)}
.xwk-field-control:not([data-status="invalid"]) .xwk-code-control:focus-within .xwk-code-cells>span[data-caret]{border-color:color-mix(in srgb,${theme.accent},${theme.foreground} 58%)}
.xwk-code-control:focus-within [data-caret]::after{background:color-mix(in srgb,${theme.accent},${theme.foreground} 60%)}
.xwk-code-control:focus-within .xwk-code-cells>span[data-selection]{background:color-mix(in srgb,${theme.surfaceHover},${theme.foreground} 14%)}
` : ""}
@keyframes xwk-caret-blink{50%{opacity:0}}
@media(prefers-reduced-motion:reduce){.xwk-code-control:focus-within [data-caret]::after{animation:none}.xwk-code-cells>span{transition:none}}
.xwk-interaction-title{display:flex;min-width:0;justify-content:center;align-items:center;gap:8px}
.xwk-interaction-title img{width:22px;height:22px;border-radius:5px;flex:none}
.xwk-interaction-title span{min-width:0;overflow:hidden;text-overflow:ellipsis}
.xwk-interaction-actions{display:grid;gap:12px}.xwk-interaction[data-step="code"] .xwk-interaction-actions{gap:10px}.xwk-interaction[data-step="code"] .xwk-action{min-height:44px}.xwk-interaction-actions .xwk-action{min-height:46px}
.xwk-interaction .xwk-interaction-actions .xwk-action-primary{background:${theme.foreground};border-color:transparent;color:${theme.background};font-weight:650}
.xwk-interaction .xwk-interaction-actions .xwk-action-primary svg{color:inherit;--xwk-success-icon-foreground:${theme.foreground}}
.xwk-interaction .xwk-interaction-actions .xwk-action-primary:hover,.xwk-interaction .xwk-interaction-actions .xwk-action-primary:focus-visible{background:color-mix(in srgb,${theme.foreground},${theme.background} 9%)}.xwk-interaction-actions .xwk-action svg{width:16px;height:16px;flex:0 0 16px}.xwk-interaction .xwk-action:hover,.xwk-interaction .xwk-wallet:hover{background:color-mix(in srgb,${theme.surface},${theme.foreground} 5%)}
.xwk-interaction .xwk-interaction-actions [data-xwk-secondary]{border-color:${theme.border};border-color:color-mix(in srgb,${theme.border},${theme.foreground} 16%);background:${theme.background};color:${theme.foreground};font-weight:600}
.xwk-interaction .xwk-interaction-actions [data-xwk-secondary] svg{color:inherit}
.xwk-interaction .xwk-interaction-actions [data-xwk-secondary]:hover,.xwk-interaction .xwk-interaction-actions [data-xwk-secondary]:focus-visible{background:${theme.surface}}
.xwk-interaction .xwk-action[aria-busy=true] svg{display:none}.xwk-interaction .xwk-action[aria-busy=true]::before{content:"";width:12px;height:12px;border:2px solid currentColor;border-inline-end-color:transparent;border-radius:50%;animation:xwk-interaction-spin .8s linear infinite}
@keyframes xwk-interaction-spin{to{transform:rotate(1turn)}}
@media(prefers-reduced-motion:reduce){.xwk-interaction .xwk-action[aria-busy=true] svg{display:none}.xwk-interaction .xwk-action[aria-busy=true]::before{animation:none}}
.xwk-interaction [data-xwk-choice]{min-height:54px;gap:12px;padding:8px 14px}
.xwk-interaction [data-xwk-choice] img,.xwk-interaction [data-xwk-choice] .xwk-icon-fallback{width:32px;height:32px}
.xwk-interaction [data-xwk-choice]::after{content:"";width:6px;height:6px;border-block-start:1.5px solid currentColor;border-inline-end:1.5px solid currentColor;transform:rotate(45deg);color:${theme.muted};margin-inline-start:auto;margin-inline-end:4px;flex:none}
.xwk-interaction-details{display:grid;gap:8px 12px;margin:0;padding:12px;border:1px solid ${theme.border};border-radius:${theme.walletRadius}}
.xwk-interaction-detail{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:4px 12px;padding:6px 0}
.xwk-interaction-detail+.xwk-interaction-detail{border-block-start:1px solid ${theme.border}}
.xwk-review-amount dd{font-size:1.3em;font-weight:650}
.xwk-review-wide{grid-template-columns:minmax(0,1fr)}
.xwk-review-wide dd{white-space:pre-wrap}
.xwk-overlay .xwk-modal.xwk-interaction-shell[data-xwk-review]{width:min(640px,100%);height:560px!important}
.xwk-interaction-shell[data-xwk-review]>.xwk-body{display:block;overflow:hidden;padding:0}
.xwk-interaction[data-step="review"]{height:100%;min-height:0;grid-template-rows:minmax(0,1fr) auto auto;gap:0}
.xwk-review-scroll{display:grid;align-content:start;gap:14px;overflow:auto;overscroll-behavior:contain;padding:16px clamp(14px,4vw,24px);scrollbar-width:thin;scrollbar-color:${theme.muted} transparent}
.xwk-review-scroll:focus-visible{outline:2px solid ${theme.accent};outline-offset:-2px}
.xwk-review-technical summary{cursor:pointer;color:${theme.muted};padding:6px 0}
.xwk-interaction[data-step="review"] .xwk-interaction-actions{grid-template-columns:minmax(0,1fr) minmax(0,2fr);border-block-start:1px solid ${theme.border};padding:12px clamp(14px,4vw,24px) 4px}
.xwk-interaction[data-step="review"] .xwk-interaction-error{color:${theme.error};margin:0;padding:6px clamp(14px,4vw,24px);overflow-wrap:anywhere}
.xwk-interaction[data-step="review"] .xwk-interaction-error:empty{padding:0}
@media(max-width:400px){.xwk-interaction-detail{grid-template-columns:minmax(0,1fr)}}
.xwk-interaction-details dt{color:${theme.muted}}
.xwk-interaction-details dd{margin:0;overflow-wrap:anywhere}.xwk-overlay{position:fixed;inset:0;background:${theme.overlay};-webkit-backdrop-filter:${overlayBlur};backdrop-filter:${overlayBlur};display:grid;overscroll-behavior:contain;place-items:center;z-index:var(--xwk-layer-modal,2147483000);font-family:${theme.fontFamily};font-size:${bodyFontSize};opacity:0;padding:max(16px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));transition:opacity .2s ease-out}.xwk-overlay[data-xwk-state="open"]{opacity:1}.xwk-overlay[data-xwk-state="closing"]{opacity:0;transition-duration:.18s;transition-timing-function:cubic-bezier(.4,0,1,1)}.xwk-modal{box-sizing:border-box;display:block;width:min(${width},100%);max-height:calc(100dvh - 32px - env(safe-area-inset-top) - env(safe-area-inset-bottom));background:${theme.background};border:1px solid ${theme.border};border-radius:${theme.radius};box-shadow:${theme.shadow};color:${theme.foreground};opacity:0;overflow:hidden;transform:translateY(8px) scale(.97);transform-origin:center bottom;transition:opacity .24s cubic-bezier(.22,1,.36,1),transform .24s cubic-bezier(.22,1,.36,1)}.xwk-overlay[data-xwk-state="open"] .xwk-modal{opacity:1;transform:translateY(0) scale(1)}.xwk-overlay[data-xwk-state="closing"] .xwk-modal{opacity:0;transform:translateY(6px) scale(.985);transition-duration:.18s;transition-timing-function:cubic-bezier(.4,0,1,1)}.xwk-header{display:grid;grid-template-columns:44px minmax(0,1fr) 44px;align-items:center;column-gap:8px;padding:8px 18px;background:${theme.headerBackground};border-bottom:1px solid ${theme.border}}.xwk-title{font-size:${titleFontSize};font-weight:600;letter-spacing:0;text-align:center;color:${theme.foreground};min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.xwk-close,.xwk-back{-webkit-appearance:none;-webkit-tap-highlight-color:transparent;align-items:center;appearance:none;background:transparent;border:0;border-radius:999px;box-shadow:none;box-sizing:border-box;color:${theme.muted};cursor:pointer;display:inline-flex;font:inherit;height:44px;justify-content:center;margin:0;min-height:0;outline:none;overflow:hidden;padding:0;touch-action:manipulation;transform:none;width:44px}.xwk-back{justify-self:start}.xwk-close{font-size:26px;font-weight:500;justify-self:end;line-height:1}.xwk-close:hover,.xwk-back:hover,.xwk-close:active,.xwk-back:active{background:transparent!important;box-shadow:none;color:${theme.foreground};transform:none}.xwk-close:focus-visible,.xwk-back:focus-visible,.xwk-wallet:focus-visible,.xwk-action:focus-visible,.xwk-qr-theme-action:focus-visible{outline:2px solid ${theme.accent};outline-offset:2px;text-decoration:none}.xwk-body{-webkit-overflow-scrolling:touch;box-sizing:border-box;max-height:min(620px,calc(100dvh - 120px - env(safe-area-inset-top) - env(safe-area-inset-bottom)));overscroll-behavior:contain;overflow:auto;padding:12px 22px 18px}.xwk-list,.xwk-connect,.xwk-qr{display:none}.xwk-overlay[data-xwk-view="list"] .xwk-list{display:block}.xwk-overlay[data-xwk-view="connect"] .xwk-connect{display:block}.xwk-overlay[data-xwk-view="qr"] .xwk-qr{display:block}.xwk-grid{display:grid;grid-template-columns:${gridColumns};gap:7px}.xwk-wallet{-webkit-appearance:none;-webkit-tap-highlight-color:transparent;align-items:center;appearance:none;background:${theme.surface};border:0;border-radius:${theme.walletRadius};box-shadow:none;box-sizing:border-box;color:${theme.foreground};cursor:pointer;display:flex;flex-direction:${walletDirection};font:inherit;gap:12px;justify-content:${layout === "list" ? "flex-start" : "center"};line-height:1.2;margin:0;min-height:${walletMinHeight};min-width:0;outline:none;overflow:hidden;padding:${layout === "list" ? "12px 12px" : "12px 10px"};text-align:${textAlign};touch-action:manipulation;transform:none;transition:background-color .16s ease;width:100%}.xwk-wallet:hover{background:${theme.surfaceHover};box-shadow:none;transform:none}.xwk-wallet:active{background:${theme.surfaceHover};transform:none}.xwk-wallet img:not(.xwk-mini-icon),.xwk-icon-fallback{border-radius:${theme.walletRadius};flex:0 0 auto;height:${iconSize};object-fit:contain;overflow:hidden;width:${iconSize}}.xwk-icon-fallback{align-items:center;background:${theme.accent};color:${theme.accentText};display:inline-flex;font-weight:700;justify-content:center}.xwk-wallet-group{margin-top:0;min-height:${walletMinHeight}}.xwk-wallet-group .xwk-wallet-info{align-items:center;display:${layout === "list" ? "flex" : "grid"};gap:${layout === "list" ? "10px" : "2px"}}.xwk-wallet-group .xwk-name{flex:1 1 auto}.xwk-wallet-group .xwk-group{display:${layout === "list" ? "none" : groupDisplay}}.xwk-group-placeholder{visibility:hidden}.xwk-wallet-info{display:grid;gap:2px;min-width:0;width:100%}.xwk-name{color:${walletNameColor};display:block;font-size:${layout === "list" ? nameFontSize : gridNameFontSize};font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.xwk-group{color:${theme.muted};display:${groupDisplay};font-size:${groupFontSize};font-weight:400;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.xwk-group-icons{align-items:center;display:${layout === "list" ? "inline-flex" : "none"};flex:0 0 auto;gap:4px;justify-content:flex-end;margin-left:auto;min-width:0}.xwk-mini-icon,.xwk-mini-fallback,.xwk-mini-more{align-items:center;border:1px solid ${miniIconBorder};border-radius:10px;box-sizing:border-box;display:inline-flex;flex:0 0 auto;height:32px;justify-content:center;object-fit:cover;overflow:hidden;width:32px}.xwk-mini-fallback,.xwk-mini-more{background:${theme.background};color:${theme.muted};font-size:12px;font-weight:600}.xwk-mini-more{border-radius:999px;width:auto;min-width:32px;padding:0 8px}.xwk-wallet-badges{align-items:center;display:inline-flex;flex:0 0 auto;gap:6px;justify-content:flex-end;margin-left:auto;min-width:0}.xwk-wallet-badge{align-items:center;background:${badgeBackground};border:1px solid ${badgeBorder};border-radius:999px;color:${badgeColor};display:inline-flex;flex:0 0 auto;font-size:11px;font-weight:500;gap:6px;line-height:1;min-height:24px;padding:0 10px;visibility:hidden}.xwk-wallet-badge:before{background:${badgeDot};border-radius:999px;content:"";height:6px;width:6px}.xwk-wallet-badge.xwk-installed,.xwk-wallet-badge.xwk-recommended,.xwk-wallet-badge.xwk-recent{visibility:visible}.xwk-wallet-badge.xwk-recommended,.xwk-wallet-badge.xwk-recent{background:${recommendedBadgeBackground};border-color:${recommendedBadgeBorder};color:${theme.accent}}.xwk-wallet-badge.xwk-recommended:before,.xwk-wallet-badge.xwk-recent:before{background:currentColor}.xwk-status{color:${theme.accent};font-size:12px;margin-top:8px;min-height:0;max-width:100%;overflow-wrap:anywhere}.xwk-status.xwk-error,.xwk-error-text{color:${theme.error}}.xwk-status.xwk-error{background:${theme.surface};border:1px solid ${theme.border};border-radius:10px;box-sizing:border-box;line-height:1.35;padding:9px 10px}.xwk-hidden{display:none}.xwk-back.xwk-hidden{display:inline-flex;pointer-events:none;visibility:hidden}.xwk-connect{text-align:center;padding:30px 0 16px}.xwk-spinner{display:grid;margin:0 auto 16px;place-items:center;position:relative;width:104px;height:104px}.xwk-spinner:before{animation:xwk-spin 1s linear infinite;border:3px solid transparent;border-top-color:${spinnerPrimary};border-right-color:${spinnerSecondary};border-radius:50%;content:"";height:96px;position:absolute;width:96px}.xwk-connect-icon img,.xwk-connect-icon .xwk-icon-fallback{border-radius:${theme.walletRadius};height:66px;object-fit:contain;overflow:hidden;width:66px}.xwk-connect-name{display:block;font-size:${nameFontSize};font-weight:600;margin-top:4px}.xwk-connect-status{color:${theme.muted};font-size:${bodyFontSize};font-weight:400;line-height:1.45;margin:14px auto 0;max-width:420px}.xwk-qr{text-align:center}.xwk-qr-title{color:${theme.foreground};font-size:${titleFontSize};font-weight:500;margin:0 0 14px}.xwk-qr-card{background:${theme.surface};border:1px solid ${theme.border};border-radius:14px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;margin:0 auto 10px;min-height:386px;padding:12px;width:min(332px,100%)}.xwk-qr-code-wrap{position:relative;flex:0 0 auto;margin:0 auto 10px;width:100%}.xwk-qr-code{aspect-ratio:1/1;background:transparent;border:0;border-radius:10px;box-sizing:border-box;color:${theme.muted};display:grid;min-height:0;padding:0;place-items:center;width:100%}.xwk-qr-code-light{background:${QR_LIGHT};padding:8px}.xwk-qr-theme-action{-webkit-appearance:none;-webkit-tap-highlight-color:transparent;align-items:center;appearance:none;background:${theme.background};border:1px solid ${actionBorder};border-radius:999px;box-shadow:none;box-sizing:border-box;color:${theme.muted};cursor:pointer;display:inline-flex;height:34px;justify-content:center;margin:0;min-height:0;opacity:0;outline:none;padding:0;pointer-events:none;position:absolute;right:8px;top:8px;touch-action:manipulation;transform:none;transition:opacity .14s ease,background-color .16s ease,border-color .16s ease,color .16s ease;width:34px}.xwk-qr-code-wrap:hover .xwk-qr-theme-action,.xwk-qr-code-wrap:focus-within .xwk-qr-theme-action,.xwk-qr-theme-action:focus-visible{opacity:1;pointer-events:auto}.xwk-qr-theme-action:hover{background:${theme.surfaceHover};border-color:${actionBorder};box-shadow:none;color:${theme.foreground};transform:none}.xwk-qr-theme-action svg{height:17px;width:17px}.xwk-qr-code canvas,.xwk-qr-code img,.xwk-qr-code svg{aspect-ratio:1/1;display:block;height:auto;max-width:100%;width:100%}.xwk-qr-loading{align-items:center;color:${qrLoadingColor};display:inline-flex;font-size:13px;gap:8px}.xwk-qr-message{align-items:center;color:${theme.muted};display:grid;font-size:${bodyFontSize};gap:7px;line-height:1.35;max-width:260px;text-align:center}.xwk-qr-message strong{color:${theme.foreground};font-size:${nameFontSize};font-weight:600}.xwk-qr-message span{display:block;max-width:100%;overflow-wrap:anywhere}.xwk-qr-loading-spinner{animation:xwk-spin 1s linear infinite;border:2px solid ${spinnerSecondary};border-top-color:${spinnerPrimary};border-radius:999px;display:inline-block;height:18px;width:18px}.xwk-qr-help{color:${theme.muted};font-size:${bodyFontSize};font-weight:400;line-height:1.35;margin:10px auto 0;max-width:420px;min-height:22px;white-space:nowrap}.xwk-qr-fallback{color:${theme.muted};font-size:11px;line-height:1.5;overflow-wrap:anywhere}.xwk-actions{display:grid;gap:10px;grid-template-columns:1fr 1fr;margin-top:14px}.xwk-qr-card-actions{display:grid;flex:0 0 auto;gap:10px;grid-template-columns:1fr;min-height:46px}.xwk-qr-card-actions-dual{grid-template-columns:repeat(auto-fit,minmax(0,1fr))}.xwk-qr-card-actions-placeholder{visibility:hidden}.xwk-action{-webkit-appearance:none;-webkit-tap-highlight-color:transparent;align-items:center;appearance:none;background:${theme.surface};border:1px solid ${actionBorder};border-radius:${theme.walletRadius};box-shadow:none;box-sizing:border-box;color:${theme.foreground};cursor:pointer;display:inline-flex;font:inherit;font-size:${bodyFontSize};font-weight:560;gap:8px;justify-content:center;line-height:1.2;margin:0;min-height:46px;min-width:0;outline:none;overflow:hidden;padding:0 12px;text-decoration:none;touch-action:manipulation;transform:none;transition:background-color .16s ease,border-color .16s ease;white-space:nowrap;width:100%}.xwk-copy-inside{background:${theme.surface};border-color:${actionBorder};color:${theme.foreground};font-size:${bodyFontSize};width:100%}.xwk-action:hover{background:${theme.surfaceHover};border-color:${actionBorder};box-shadow:none;text-decoration:none;transform:none}.xwk-action:active{background:${theme.surfaceHover};box-shadow:none;opacity:1;text-decoration:none;transform:none}.xwk-copy-inside:hover{background:${theme.surfaceHover};box-shadow:none;text-decoration:none}.xwk-action-primary{background:${theme.surface};border-color:${actionBorder};color:${theme.foreground}}.xwk-action-primary:hover{background:${theme.surfaceHover};border-color:${actionBorder};box-shadow:none;color:${theme.foreground};text-decoration:none}.xwk-action svg{flex:0 0 auto;opacity:.58}.xwk-copied-icon{--xwk-success-icon-foreground:${theme.background};color:${theme.success};opacity:1!important}.xwk-action:disabled{cursor:default;opacity:.76}.xwk-retrying .xwk-refresh-icon{animation:xwk-spin .7s linear infinite}.xwk-footer{border-top:0;color:${theme.muted};font-size:11px;font-weight:400;padding:12px 16px 14px;text-align:center}@keyframes xwk-spin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){.xwk-overlay,.xwk-modal,.xwk-wallet,.xwk-action,.xwk-close,.xwk-back,.xwk-qr-theme-action{transition-duration:1ms!important;animation-duration:1ms!important}.xwk-spinner:before,.xwk-qr-loading-spinner{animation:none}}@media(max-width:640px){.xwk-overlay{padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) 0 max(12px,env(safe-area-inset-left));place-items:end center}.xwk-modal{border-bottom-left-radius:0;border-bottom-right-radius:0;max-height:calc(100dvh - 24px - env(safe-area-inset-top));transform:translateY(100%);width:100%}.xwk-overlay[data-xwk-state="open"] .xwk-modal{transform:translateY(0);transition-duration:.32s;transition-timing-function:cubic-bezier(.32,.72,0,1)}.xwk-overlay[data-xwk-state="closing"] .xwk-modal{transform:translateY(100%);transition-duration:.24s;transition-timing-function:cubic-bezier(.4,0,1,1)}.xwk-header{grid-template-columns:44px minmax(0,1fr) 44px;column-gap:8px;padding:10px 16px}.xwk-body{max-height:calc(100dvh - 112px - env(safe-area-inset-top) - env(safe-area-inset-bottom));padding:14px 16px 16px}.xwk-grid{grid-template-columns:${layout === "icon" ? "repeat(3,minmax(0,1fr))" : "1fr"}}.xwk-wallet-badges{gap:4px}.xwk-wallet-badge{font-size:10px;min-height:22px;padding:0 8px}.xwk-actions{grid-template-columns:1fr}.xwk-qr-card{min-height:358px;padding:12px;width:min(304px,100%)}.xwk-qr-code-wrap{width:100%}.xwk-action{font-size:clamp(12px,3.55vw,${bodyFontSize});gap:6px;padding:0 10px}.xwk-action svg{height:17px;width:17px;flex:0 0 auto}.xwk-qr-card-actions-dual{grid-template-columns:1fr}.xwk-qr-help{font-size:clamp(12px,3.45vw,${bodyFontSize});min-height:38px;white-space:normal}}@media(max-width:360px){.xwk-qr-card{min-height:354px;width:min(284px,100%)}}@media(max-height:560px){.xwk-body{max-height:calc(100dvh - 96px - env(safe-area-inset-top) - env(safe-area-inset-bottom));padding:10px 16px}.xwk-connect{padding:18px 0 10px}.xwk-spinner{height:82px;margin-bottom:12px;width:82px}.xwk-spinner:before{height:76px;width:76px}.xwk-connect-icon img,.xwk-connect-icon .xwk-icon-fallback{border-radius:${theme.walletRadius};height:54px;width:54px}.xwk-qr-card{min-height:320px;width:min(260px,100%)}.xwk-qr-title{margin-bottom:10px}.xwk-qr-help{margin-top:8px}.xwk-footer{padding:8px 16px 10px}}`;
        this.cachedStyleKey = styleKey;
        const footerStyles = `.xwk-footer{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:center;gap:0 5px;line-height:1.4}.xwk-footer-brand,.xwk-footer-network{min-width:0;max-width:100%;overflow-wrap:anywhere}.xwk-footer-network-test{color:${this.resolveThemeMode() === "dark" ? "#fbbf24" : "#92400e"}}`;
        const cardMobileStyles = layout === "card" ? "@media(max-width:640px){.xwk-layout-card .xwk-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}" : "";
        this.cachedStyle = `${styles}${footerStyles}${cardMobileStyles}`;
        return this.cachedStyle;
    }
    private ensureStyles(theme: Required<WalletUiTheme>, layout: WalletUiLayout, size: WalletUiSize, textSize: WalletUiTextSize) {
        const styles = `${this.renderStyles(theme, layout, size, textSize)}${this.renderMobileSheetOverrides(theme)}`;
        ensureWalletStyle("xwk-modal", styles, this.options.nonce);
    }
    private renderMobileSheetOverrides(theme: Required<WalletUiTheme>) {
        const inlineOverrides = `.xwk-inline{background:transparent!important;display:block!important;inset:auto!important;opacity:1!important;overflow:visible!important;padding:0!important;place-items:initial!important;position:relative!important;z-index:auto!important}.xwk-inline .xwk-modal{border:1px solid ${theme.border}!important;border-radius:${theme.radius}!important;box-shadow:none!important;max-height:none!important;max-width:none!important;opacity:1!important;transform:none!important;transition:none!important;width:100%!important}.xwk-inline .xwk-body{max-height:none!important}.xwk-inline .xwk-header-spacer{display:block;height:44px;width:44px}.xwk-inline[data-xwk-state="closing"] .xwk-modal{opacity:1!important;transform:none!important}`;
        const skeletonOverrides = `.xwk-skeleton{animation:xwk-qr-skeleton-pulse 1.4s ease-in-out infinite;background:linear-gradient(90deg,${theme.surface} 25%,${theme.surfaceHover} 50%,${theme.surface} 75%);background-size:200% 100%;display:inline-block}.xwk-skeleton-circle{border-radius:999px}.xwk-skeleton-line{height:14px;border-radius:4px}.xwk-skeleton-pill{border-radius:999px}.xwk-skeleton-card,.xwk-skeleton-button{border-radius:${theme.walletRadius}}.xwk-skeleton-row{align-items:center;display:flex;gap:12px;width:100%}.xwk-qr-loading-skeleton{display:grid;height:100%;place-items:stretch;width:100%}.xwk-qr-skeleton{background:${theme.surface};border-radius:10px;box-sizing:border-box;display:block;height:100%;overflow:hidden;position:relative;width:100%}.xwk-qr-skeleton:before{background:linear-gradient(90deg,${theme.surface} 0%,${theme.surfaceHover} 48%,${theme.surface} 100%);content:"";inset:0;opacity:.72;position:absolute}.xwk-qr-skeleton:after{animation:xwk-qr-shimmer 1.35s ease-in-out infinite;background:linear-gradient(90deg,transparent 0%,${theme.surfaceHover} 42%,${theme.background} 50%,${theme.surfaceHover} 58%,transparent 100%);content:"";inset:0;opacity:.58;position:absolute;transform:translateX(-115%);will-change:transform}.xwk-wallet-badge-loading{color:transparent;min-width:72px;visibility:visible}.xwk-wallet-badge-loading:before{display:none}@keyframes xwk-qr-skeleton-pulse{0%{background-position:200% 0}100%{background-position:-200% 0}}@keyframes xwk-qr-shimmer{0%{transform:translateX(-115%)}100%{transform:translateX(115%)}}@media(prefers-reduced-motion:reduce){.xwk-skeleton,.xwk-qr-skeleton,.xwk-qr-skeleton:after{animation:none!important}.xwk-skeleton,.xwk-qr-skeleton{background:${theme.surfaceHover}!important}.xwk-qr-skeleton:after{display:none!important}}`;
        return `${skeletonOverrides}.xwk-modal:focus{outline:none}.xwk-sr-only{border:0!important;clip:rect(0 0 0 0)!important;height:1px!important;margin:-1px!important;overflow:hidden!important;padding:0!important;position:absolute!important;white-space:nowrap!important;width:1px!important}.xwk-error-text,.xwk-connect-status.xwk-error-text,.xwk-qr-loading.xwk-error-text{color:${theme.error}!important}.xwk-close,.xwk-back{-webkit-appearance:none;-webkit-tap-highlight-color:transparent;appearance:none;background:transparent!important;border:0!important;box-shadow:none!important;margin:0;outline:none!important}.xwk-close:focus-visible,.xwk-back:focus-visible{outline:2px solid ${theme.accent}!important;outline-offset:0}@media(max-width:640px){.xwk-overlay{padding:max(12px,env(safe-area-inset-top)) 0 0!important;place-items:end center!important}.xwk-modal{align-self:end!important;border-bottom:0!important;border-bottom-left-radius:0!important;border-bottom-right-radius:0!important;border-left:0!important;border-right:0!important;border-top-left-radius:${theme.radius}!important;border-top-right-radius:${theme.radius}!important;height:auto!important;max-height:calc(100dvh - env(safe-area-inset-top))!important;max-width:none!important;width:100%!important}.xwk-header{border-top-left-radius:${theme.radius};border-top-right-radius:${theme.radius}}.xwk-body{padding-bottom:max(6px,calc(6px + env(safe-area-inset-bottom)))!important}.xwk-overlay[data-xwk-view="list"] .xwk-body{padding-bottom:max(2px,calc(2px + env(safe-area-inset-bottom)))!important}.xwk-overlay[data-xwk-view="list"] .xwk-footer{padding-top:6px!important}}${inlineOverrides}`;
    }
    private renderWalletList(layout: WalletUiLayout) {
        const groups = this.getGroups();
        if (!groups.length)
            return this.getWallets().map((wallet) => this.renderWallet(wallet, layout)).join("");
        return [
            ...this.getUngroupedWallets(groups).map((wallet) => this.renderWallet(wallet, layout)),
            ...groups.map((group) => this.renderWalletGroup(group, layout))
        ].join("");
    }
    private renderWalletGroup(group: WalletUiGroup, layout: WalletUiLayout) {
        const messages = this.messages();
        const wallets = this.getGroupWallets(group);
        const previewLimit = group.maxPreviewIcons ?? 5;
        const previewWallets = wallets.slice(0, previewLimit);
        const overflow = wallets.length - previewWallets.length;
        const iconUrl = sanitizeWalletUrl(group.icon, { allowDataImage: true });
        const icon = iconUrl
            ? `<img src="${this.escapeHtml(iconUrl)}" alt="">`
            : `<span class="xwk-icon-fallback">${this.escapeHtml(group.name.slice(0, 1).toUpperCase())}</span>`;
        const secondary = layout === "list"
            ? `<span class="xwk-group">${this.escapeHtml(messages.walletCount(wallets.length))}</span>`
            : layout === "card" || layout === "grid"
                ? `<span class="xwk-group">+${this.escapeHtml(messages.walletCount(wallets.length))}</span>`
                : "";
        const preview = previewWallets.length
            ? `<span class="xwk-group-icons">${previewWallets.map((wallet) => this.renderMiniWalletIcon(wallet)).join("")}${overflow > 0 ? `<span class="xwk-mini-more" aria-label="${this.escapeHtml(messages.moreWallets(overflow))}">+${overflow}</span>` : ""}</span>`
            : "";
        return `<button class="xwk-wallet xwk-wallet-group" data-wallet-group-id="${this.escapeHtml(group.id)}">${icon}<span class="xwk-wallet-info"><span class="xwk-name">${this.escapeHtml(group.name)}</span>${secondary}${preview}</span></button>`;
    }
    private renderWallet(wallet: WalletMetadata, layout: WalletUiLayout) {
        const icon = this.renderWalletIcon(wallet);
        const showGroup = this.options.showWalletGroup === true && layout !== "icon";
        const secondary = showGroup ? `<span class="xwk-group">${this.escapeHtml(this.getWalletSecondaryLabel(wallet))}</span>` : "";
        const badge = this.renderWalletBadges(wallet, layout);
        return this.renderWalletRow(icon, wallet.name, `data-wallet-id="${this.escapeHtml(wallet.id)}"`, secondary, badge);
    }
    private renderWalletRow(icon: string, name: string, attributes: string, secondary = "", badge = "") {
        return `<button type="button" class="xwk-wallet" ${attributes}>${icon}<span class="xwk-wallet-info"><span class="xwk-name">${this.escapeHtml(name)}</span>${secondary}</span>${badge}</button>`;
    }
    private renderWalletBadges(wallet: WalletMetadata, layout: WalletUiLayout) {
        if (layout !== "list")
            return "";
        const isExtensionLike = wallet.group === "Extensions" || wallet.type === "snap";
        const badges: string[] = [];
        const messages = this.messages();
        if (wallet.recommended)
            badges.push(`<span class="xwk-wallet-badge xwk-recommended">${this.escapeHtml(messages.recommended || "Recommended")}</span>`);
        if (isExtensionLike) {
            if (this.availabilityLoading && !this.availability[wallet.id]) {
                badges.push(`<span class="xwk-wallet-badge xwk-wallet-badge-loading xwk-skeleton xwk-skeleton-pill" aria-hidden="true"></span>`);
            }
            else {
                const className = this.availability[wallet.id] ? "xwk-wallet-badge xwk-installed" : "xwk-wallet-badge";
                badges.push(`<span class="${className}">${this.escapeHtml(messages.installed || "Installed")}</span>`);
            }
        }
        if (!badges.length && wallet.id === this.recentWalletId)
            badges.push(`<span class="xwk-wallet-badge xwk-recent">${this.escapeHtml(messages.recent || "Recent")}</span>`);
        if (!badges.length)
            return "";
        return `<span class="xwk-wallet-badges">${badges.join("")}</span>`;
    }
    private getWalletSecondaryLabel(wallet: WalletMetadata) {
        if (wallet.recommended && wallet.group === "Recommended")
            return this.humanizeWalletType(wallet.type);
        return wallet.group ?? this.humanizeWalletType(wallet.type);
    }
    private humanizeWalletType(type: WalletMetadata["type"]) {
        const messages = this.messages();
        switch (type) {
            case "mobile":
                return messages.mobileWallet;
            case "extension":
                return messages.extensionWallet;
            case "walletconnect":
                return messages.walletConnectWallet;
            case "snap":
                return messages.xrplSnapWallet;
            case "hardware":
                return messages.hardwareWallet;
            case "embedded":
                return messages.embeddedWallet;
            case "web":
                return messages.webWallet ?? "Web wallet";
            default:
                return String(type);
        }
    }
    private renderWalletIcon(wallet?: WalletMetadata) {
        const icon = sanitizeWalletUrl(wallet?.icon, { allowDataImage: true });
        if (icon)
            return `<img src="${this.escapeHtml(icon)}" alt="">`;
        const letter = wallet?.name.slice(0, 1).toUpperCase() ?? "W";
        return `<span class="xwk-icon-fallback">${this.escapeHtml(letter)}</span>`;
    }
    private renderMiniWalletIcon(wallet: WalletMetadata) {
        const icon = sanitizeWalletUrl(wallet.icon, { allowDataImage: true });
        if (icon)
            return `<img class="xwk-mini-icon" src="${this.escapeHtml(icon)}" alt="">`;
        return `<span class="xwk-mini-icon xwk-mini-fallback">${this.escapeHtml(wallet.name.slice(0, 1).toUpperCase())}</span>`;
    }
    private sendIcon() {
        return '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    }
    private backIcon() {
        return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M15 18l-6-6 6-6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    }
    private linkIcon() {
        return this.copyActionIcon();
    }
    private copyActionIcon() {
        return `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2" stroke="currentColor" stroke-width="2"/><path d="M5 15H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
    }
    private refreshIcon() {
        return `<svg class="xwk-refresh-icon" width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.34 5.66" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 5v6h-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    }
    private qrThemeIcon() {
        if (this.qrLightMode)
            return `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20.2 14.4A7.4 7.4 0 0 1 9.6 3.8 8.3 8.3 0 1 0 20.2 14.4Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;
        return `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="2"/><path d="M12 2v2.2M12 19.8V22M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2 12h2.2M19.8 12H22M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
    }
    private checkIcon() {
        return `<svg class="xwk-copied-icon" width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor"/><path d="m7.8 12.4 2.7 2.7 5.9-6.2" stroke="var(--xwk-success-icon-foreground,currentColor)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    }
    private messages() {
        return resolveWalletUiMessages(this.options.language, this.options.messages);
    }
    private resolveTheme(): Required<WalletUiTheme> {
        return resolveWalletTheme({
            mode: this.resolveThemeMode(),
            themeName: this.options.themeName,
            theme: this.options.theme,
            customTheme: this.options.customTheme
        });
    }
    private resolveThemeMode(): WalletUiThemeMode {
        return this.options.themeMode === "auto" ? this.getSystemThemeMode() : this.options.themeMode ?? "light";
    }
    private getSystemThemeMode(): "light" | "dark" {
        if (typeof window === "undefined" || !window.matchMedia)
            return "light";
        return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    private escapeHtml(value: unknown) {
        return String(value ?? "").replace(/[&<>"']/g, (char) => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            "\"": "&quot;",
            "'": "&#39;"
        })[char] ?? char);
    }
    private async renderQr(container: HTMLElement, uri: string) {
        container.replaceChildren();
        try {
            container.classList.toggle("xwk-qr-code-light", this.qrLightMode);
            const isDark = this.resolveThemeMode() === "dark" && !this.qrLightMode;
            const qrColor = isDark ? QR_LIGHT : QR_DARK;
            const qrCode = new QRCodeStyling({
                width: QR_SIZE,
                height: QR_SIZE,
                type: "svg",
                data: uri,
                margin: 4,
                qrOptions: {
                    errorCorrectionLevel: "H"
                },
                dotsOptions: {
                    type: "dots",
                    color: qrColor,
                    roundSize: true
                },
                cornersSquareOptions: {
                    type: "extra-rounded",
                    color: qrColor
                },
                cornersDotOptions: {
                    type: "dot",
                    color: qrColor
                },
                backgroundOptions: {
                    color: this.qrLightMode ? QR_LIGHT : "transparent"
                }
            });
            qrCode.append(container);
        }
        catch {
            try {
                const dataUrl = await QRCode.toDataURL(uri, {
                    errorCorrectionLevel: "H",
                    margin: 2,
                    width: QR_SIZE,
                    color: {
                        dark: QR_DARK,
                        light: QR_LIGHT
                    }
                });
                const image = document.createElement("img");
                image.src = dataUrl;
                image.alt = "WalletConnect QR code";
                image.width = QR_SIZE;
                image.height = QR_SIZE;
                container.replaceChildren(image);
            }
            catch {
                const fallback = document.createElement("div");
                fallback.className = "xwk-qr-fallback";
                fallback.textContent = uri;
                container.replaceChildren(fallback);
            }
        }
    }
    private waitForPaint(): Promise<void> {
        return new Promise((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        });
    }
}

export class WalletModal extends WalletPickerView {
    constructor(options: WalletUiOptions) {
        super(options, "modal");
    }
}

export class WalletInline extends WalletPickerView {
    constructor(options: WalletInlineOptions) {
        super(options, "inline");
    }
    mount(target: WalletInlineTarget) {
        const element = typeof target === "string"
            ? document.querySelector<HTMLElement>(target)
            : target;
        if (!element)
            throw new Error(`WalletInline mount target was not found: ${String(target)}`);
        this.options = { ...this.options, mount: element };
        this.open();
    }
    isMounted() {
        return this.isOpen();
    }
}

export function createWalletModal(options: WalletUiOptions) {
    const modal = new WalletModal(options);
    return modal;
}

export function createWalletInline(options: WalletInlineOptions) {
    return new WalletInline(options);
}
