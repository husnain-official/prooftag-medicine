"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { WalletGuardBanner } from "@/components/WalletGuardBanner";
import {
  decodeContractError,
  formatRegistryTimestamp,
  getWriteContract,
} from "@/lib/registry";
import {
  decodeRequestMetadataURI,
  fetchRequestsByCreatorAddress,
  getRequestStatusBadge,
  getRequestTypeBadge,
  RequestRecord,
  RequestStatus,
} from "@/lib/requests";
import { useRole } from "@/lib/useRole";
import { FUJI_EXPLORER_URL, shortenAddress } from "@/lib/wallet";

type CancelTxState =
  | { status: "idle" }
  | { status: "signing"; requestId: number }
  | { status: "mining"; requestId: number; txHash: string }
  | { status: "confirmed"; requestId: number; txHash: string }
  | { status: "error"; requestId: number; message: string; txHash?: string };

export default function MyRequestsPage() {
  const {
    address,
    loading: roleLoading,
    walletInstalled,
    chainId,
    isWrongNetwork,
    connecting,
    switching,
    error: walletError,
    connect,
    switchToFuji,
  } = useRole();

  const [requests, setRequests] = useState<RequestRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [cancelTx, setCancelTx] = useState<CancelTxState>({ status: "idle" });

  const loadMyRequests = useCallback(async (targetAddress: string | null) => {
    if (!targetAddress) {
      setRequests([]);
      setListError(null);
      return;
    }

    setLoadingList(true);
    setListError(null);
    try {
      const items = await fetchRequestsByCreatorAddress(targetAddress);
      setRequests(items);
    } catch (err) {
      setListError(decodeContractError(err));
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void loadMyRequests(address);
  }, [address, loadMyRequests]);

  async function handleCancelRequest(requestId: number) {
    if (!address || isWrongNetwork) return;
    let submittedHash: string | undefined;

    try {
      setCancelTx({ status: "signing", requestId });
      const { contract } = await getWriteContract();
      const tx = await contract.cancelRequest(requestId);
      submittedHash = tx.hash;

      setCancelTx({ status: "mining", requestId, txHash: tx.hash });
      const receipt = await tx.wait();

      setCancelTx({
        status: "confirmed",
        requestId,
        txHash: receipt?.hash || tx.hash,
      });

      await loadMyRequests(address);
    } catch (err) {
      setCancelTx({
        status: "error",
        requestId,
        message: decodeContractError(err),
        txHash: submittedHash,
      });
    }
  }

  const isCancelBusy =
    cancelTx.status === "signing" || cancelTx.status === "mining";

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">
              My Requests
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Track requests and reports submitted by your connected wallet.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/requests/new"
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700"
            >
              + New Request
            </Link>
            {!address && (
              <button
                type="button"
                onClick={() => void connect()}
                disabled={connecting || walletInstalled === false}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
              >
                {walletInstalled === false
                  ? "MetaMask Not Detected"
                  : connecting
                    ? "Connecting..."
                    : "Connect Wallet"}
              </button>
            )}
          </div>
        </div>

        <WalletGuardBanner
          walletInstalled={walletInstalled}
          isWrongNetwork={isWrongNetwork}
          chainId={chainId}
          switching={switching}
          onSwitchToFuji={() => void switchToFuji()}
          walletError={walletError}
        />

        {address && (
          <p className="mt-3 text-xs text-slate-500">
            Showing requests created by{" "}
            <span className="font-mono font-medium text-slate-800">
              {shortenAddress(address)}
            </span>
          </p>
        )}
      </section>

      {cancelTx.status === "signing" && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          Waiting for wallet signature to cancel Request #{cancelTx.requestId}...
        </div>
      )}

      {cancelTx.status === "mining" && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          <p className="font-medium">
            Cancelling Request #{cancelTx.requestId} — waiting for confirmation...
          </p>
          <a
            href={`${FUJI_EXPLORER_URL}/tx/${cancelTx.txHash}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-block break-all font-mono text-xs underline"
          >
            {cancelTx.txHash}
          </a>
        </div>
      )}

      {cancelTx.status === "confirmed" && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <p className="font-semibold">
            Request #{cancelTx.requestId} cancelled.
          </p>
          <a
            href={`${FUJI_EXPLORER_URL}/tx/${cancelTx.txHash}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-block break-all font-mono text-xs underline"
          >
            View transaction on Fuji Explorer →
          </a>
        </div>
      )}

      {cancelTx.status === "error" && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <p className="font-semibold">
            Could not cancel Request #{cancelTx.requestId}
          </p>
          <p className="mt-1">{cancelTx.message}</p>
        </div>
      )}

      {roleLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
          Checking connected wallet...
        </div>
      ) : !address ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
          Connect your wallet to list requests you submitted, or view any request
          directly by ID at <code className="rounded bg-slate-100 px-1 py-0.5">/requests/[id]</code>.
        </div>
      ) : listError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-900">
          {listError}
        </div>
      ) : loadingList ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
          Loading requests from Avalanche Fuji...
        </div>
      ) : requests.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
          You have not submitted any requests yet.{" "}
          <Link
            href="/requests/new"
            className="font-medium text-emerald-700 underline"
          >
            Submit your first request →
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((req) => {
            const typeBadge = getRequestTypeBadge(req.requestType);
            const statusBadge = getRequestStatusBadge(req.status);
            const decoded = decodeRequestMetadataURI(req.metadataURI);
            const canCancel =
              req.status === RequestStatus.Open && !isWrongNetwork;

            return (
              <article
                key={req.id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-slate-900">
                      #{req.id}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${typeBadge.className}`}
                    >
                      {typeBadge.label}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadge.className}`}
                    >
                      {statusBadge.label}
                    </span>
                  </div>

                  <p className="truncate text-sm font-medium text-slate-900">
                    {decoded.ok ? decoded.data.title : decoded.fallback}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span>
                      Product ID:{" "}
                      {req.productId ? (
                        <Link
                          href={`/?id=${encodeURIComponent(req.productId)}`}
                          className="font-mono text-slate-700 underline hover:text-emerald-700"
                        >
                          {req.productId}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </span>
                    <span>
                      Submitted: {formatRegistryTimestamp(req.createdAt)}
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Link
                    href={`/requests/${req.id}`}
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
                  >
                    View Details
                  </Link>
                  {req.status === RequestStatus.Open && (
                    <button
                      type="button"
                      disabled={!canCancel || isCancelBusy}
                      onClick={() => void handleCancelRequest(req.id)}
                      className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-800 transition-colors hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
