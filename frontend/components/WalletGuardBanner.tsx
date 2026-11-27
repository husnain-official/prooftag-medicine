"use client";

interface WalletGuardBannerProps {
  walletInstalled: boolean | null;
  isWrongNetwork: boolean;
  chainId: number | null;
  switching: boolean;
  onSwitchToFuji: () => void;
  walletError: string | null;
}

export function WalletGuardBanner({
  walletInstalled,
  isWrongNetwork,
  chainId,
  switching,
  onSwitchToFuji,
  walletError,
}: WalletGuardBannerProps) {
  return (
    <>
      {walletInstalled === false && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <p className="font-semibold">MetaMask not detected</p>
          <p className="mt-1 text-amber-900">
            No browser wallet was found. Install{" "}
            <a
              href="https://metamask.io/download/"
              target="_blank"
              rel="noreferrer"
              className="font-medium underline hover:text-amber-950"
            >
              MetaMask
            </a>{" "}
            or Core wallet to sign transactions on Avalanche Fuji. The public{" "}
            <span className="font-medium">Verify</span> page works without a
            wallet.
          </p>
        </div>
      )}

      {isWrongNetwork && (
        <div
          role="alert"
          className="mt-4 flex flex-col justify-between gap-3 rounded-lg border border-amber-400 bg-amber-50 p-4 text-sm text-amber-950 sm:flex-row sm:items-center"
        >
          <div>
            <p className="font-semibold">
              Wrong network detected (Chain ID {chainId}) — Switch to Fuji
            </p>
            <p className="mt-0.5 text-amber-900">
              Your wallet must be on Avalanche Fuji C-Chain (Chain ID 43113) to
              submit transactions.
            </p>
          </div>
          <button
            type="button"
            onClick={onSwitchToFuji}
            disabled={switching}
            className="shrink-0 rounded-lg bg-amber-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-800 disabled:opacity-60"
          >
            {switching ? "Switching..." : "Switch to Fuji"}
          </button>
        </div>
      )}

      {walletError && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {walletError}
        </div>
      )}
    </>
  );
}
