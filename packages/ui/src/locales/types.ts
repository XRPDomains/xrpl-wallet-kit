export type WalletUiLocale =
  | "en-US"
  | "vi-VN"
  | "ja-JP"
  | "ko-KR"
  | "zh-CN"
  | "zh-TW"
  | "en"
  | "vi"
  | "ja"
  | "ko"
  | "zh"
  | (string & {});

export interface WalletUiMessages {
  walletInteraction?: {
    emailHint?: string;
    invalidEmail?: string; invalidCode?: string;
    chooseMethod: string;
    emailTitle: string;
    email: string;
    sendCode: string;
    codeHint?: string;
    codeTitle: string;
    code: string;
    verifyCode: string;
    resendCode: string;
    reviewTitle: string;
    technicalDetails?: string;
    cancelReview?: string;
    approve: string;
  };
  connectWallet: string;
  connect: string;
  connected: string;
  connectedAccount: string;
  close: string;
  back: string;
  approveRequest: string;
  walletFallbackName: string;
  connecting: string;
  ledgerConnectOnDevice?: string;
  retrying: string;
  tryAgain: string;
  connectionCanceledTitle: string;
  requestRejected: string;
  connectionTimedOutTitle: string;
  requestTimedOut: string;
  walletUnavailable?: string;
  actionUnsupported?: string;
  networkMismatch?: string;
  switchWalletNetwork?: (network: string) => string;
  requestFailed?: string;
  connectionFailedTitle: string;
  helpScan: string;
  helpTryAgainNewRequest: string;
  pleaseTryAgain: string;
  waitingForWalletConnectUri: string;
  qrSrHint: string;
  generatingQr: string;
  copied: string;
  copyUri: string;
  openWallet: string;
  qrUriCopied: string;
  installed: string;
  recommended: string;
  recent: string;
  mobileWallet: string;
  extensionWallet: string;
  walletConnectWallet: string;
  xrplSnapWallet: string;
  hardwareWallet: string;
  embeddedWallet: string;
  webWallet?: string;
  copyAddress: string;
  addressQr: string;
  showAddressQr: string;
  copying: string;
  viewExplorer: string;
  recentTransactions: string;
  noRecentTransactions: string;
  transactionSubmitted: string;
  transactionConfirmed: string;
  transactionFailed: string;
  transactionUnknown: string;
  view: string;
  disconnect: string;
  disconnecting: string;
  notActivated: string;
  connectWalletAria: (walletName: string) => string;
  confirmOnDevice: (walletName: string) => string;
  openWalletAppApprove: (walletName: string) => string;
  approveBrowserWallet: () => string;
  clickConnectPopup: (walletName: string) => string;
  walletCount: (count: number) => string;
  moreWallets: (count: number) => string;
  accountNotActivated: (asset: string) => string;
}

export type WalletUiMessagesInput = Partial<WalletUiMessages>;
