"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  decodeContractError,
  formatRegistryTimestamp,
  getWriteContract,
} from "@/lib/registry";
import {
  decodeDecisionNote,
  decodeRequestMetadataURI,
  fetchRequestById,
  getRequestStatusBadge,
  getRequestTypeBadge,
  isEmptyReviewer,
  isHttpUrl,
  RequestRecord,
  RequestStatus,
} from "@/lib/requests";
import { useRole } from "@/lib/useRole";
import { FUJI_EXPLORER_URL } from "@/lib/wallet";

type DetailState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; request: RequestRecord };

type CancelTxState =
  | { status: "idle" }
  | { status: "signing" }
  | { status: "mining"; txHash: string }
  | { status: "confirmed"; txHash: string }
  | { status: "error"; message: string; txHash?: string };

export default function RequestDetailPage() {
  const params = useParams<{ id: string }>();
  const rawId = params?.id;
  const numericId = Number(rawId);
  const validId = Number.isInteger(numericId) && numericId > 0;

  const { address, isWrongNetwork } = useRole();

  const [detail, setDetail] = useState<DetailState>({ status: "loading" });
  const [cancelTx, setCancelTx] = useState<CancelTxState>({ status: "idle" });

  const loadDetail = useCallback(async () => {
    if (!validId) {
      setDetail({ status: "error", message: "Invalid Request ID." });
      return;
    }

    setDetail({ status: "loading" });
    try {
      const request = await fetchRequestById(numericId);
      setDetail({ status: "loaded", request });
    } catch (err) {
      setDetail({ status: "error", message: decodeContractError(err) });
    }
  }, [numericId, validId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  async function handleCancel() {
    if (detail.status !== "loaded" || !address || isWrongNetwork) return;
    let submittedHash: string | undefined;

    try {
      setCancelTx({ status: "signing" });
      const { contract } = await getWriteContract();
      const tx = await contract.cancelRequest(detail.request.id);
      submittedHash = tx.hash;

      setCancelTx({ status: "mining", txHash: tx.hash });
      const receipt = await tx.wait();

      setCancelTx({
        status: "confirmed",
        txHash: receipt?.hash || tx.hash,
      });

      await loadDetail();
    } catch (err) {
      setCancelTx({
        status: "error",
        message: decodeContractError(err),
        txHash: submittedHash,
      });
    }
  }

  if (detail.status === "loading") {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
        Loading Request #{rawId} from Avalanche Fuji...
      </div>
    );
  }

  if (detail.status === "error") {
    return (
      <div className="space-y-4 rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-900 shadow-sm">
        <p className="font-semibold">Could not load request</p>
        <p>{detail.message}</p>
        <Link href="/" className="inline-block font-medium underline">
          Return to Public Verify page →
        </Link>
      </div>
    );
  }

  const req = detail.request;
  const typeBadge = getRequestTypeBadge(req.requestType);
  const statusBadge = getRequestStatusBadge(req.status);
  const decoded = decodeRequestMetadataURI(req.metadataURI);
  const decisionNote = decodeDecisionNote(req.decisionNoteURI);

  const isCreator =
    Boolean(address) &&
    address!.toLowerCase() === req.creator.toLowerCase();
  const canCancel = isCreator && req.status === RequestStatus.Open;
  const isCancelBusy =
    cancelTx.status === "signing" || cancelTx.status === "mining";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <Link href="/requests" className="font-medium underline hover:text-slate-900">
          ← Back to My Requests
        </Link>
        <span>Public read-only record (no wallet needed to view)</span>
      </div>

      <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        {/* Header Badges */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-xl font-semibold text-slate-900">
                Request #{req.id}
              </h1>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${typeBadge.className}`}
              >
                {typeBadge.label}
              </span>
            </div>
            <p className="text-base font-semibold text-slate-900">
              {decoded.ok ? decoded.data.title : decoded.fallback}
            </p>
          </div>

          <span
            className={`rounded-full border px-3.5 py-1 text-xs font-semibold ${statusBadge.className}`}
          >
            {statusBadge.label}
          </span>
        </div>

        {/* Decoded Metadata Body (strictly plain text) */}
        <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
          {decoded.ok ? (
            <>
              {decoded.data.requestedChange && (
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Requested Status Change
                  </p>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {decoded.data.requestedChange}
                  </p>
                </div>
              )}

              <div>
                <p className="text-xs font-medium text-slate-500">Description</p>
                <p className="mt-0.5 whitespace-pre-wrap text-slate-800">
                  {decoded.data.description}
                </p>
              </div>

              {(decoded.data.locationHint || decoded.data.contact) && (
                <div className="grid gap-3 pt-1 sm:grid-cols-2">
                  {decoded.data.locationHint && (
                    <div>
                      <p className="text-xs font-medium text-slate-500">
                        Location Hint
                      </p>
                      <p className="mt-0.5 text-slate-800">
                        {decoded.data.locationHint}
                      </p>
                    </div>
                  )}
                  {decoded.data.contact && (
                    <div>
                      <p className="text-xs font-medium text-slate-500">
                        Contact
                      </p>
                      <p className="mt-0.5 break-all text-slate-800">
                        {decoded.data.contact}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {decoded.data.evidence.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Evidence Links
                  </p>
                  <ul className="mt-1 space-y-1">
                    {decoded.data.evidence.map((ev, idx) => (
                      <li key={idx} className="break-all text-xs">
                        {isHttpUrl(ev) ? (
                          <a
                            href={ev}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono text-emerald-700 underline hover:text-emerald-900"
                          >
                            {ev}
                          </a>
                        ) : (
                          <span className="font-mono text-slate-700">{ev}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <p className="italic text-slate-600">{decoded.fallback}</p>
          )}
        </div>

        {/* On-Chain Fields */}
        <div className="grid gap-4 rounded-lg border border-slate-200 p-4 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs text-slate-500">Product ID</p>
            {req.productId ? (
              <Link
                href={`/?id=${encodeURIComponent(req.productId)}`}
                className="mt-0.5 inline-block break-all font-mono text-xs font-semibold text-emerald-700 underline hover:text-emerald-900"
              >
                {req.productId} →
              </Link>
            ) : (
              <p className="mt-0.5 text-slate-700">—</p>
            )}
          </div>

          <div>
            <p className="text-xs text-slate-500">Creator</p>
            <a
              href={`${FUJI_EXPLORER_URL}/address/${req.creator}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-0.5 inline-block break-all font-mono text-xs text-slate-800 underline hover:text-emerald-700"
            >
              {req.creator}
            </a>
          </div>

          <div>
            <p className="text-xs text-slate-500">Reviewer</p>
            {isEmptyReviewer(req.reviewer) ? (
              <p className="mt-0.5 text-xs text-slate-600">Pending review</p>
            ) : (
              <a
                href={`${FUJI_EXPLORER_URL}/address/${req.reviewer}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-0.5 inline-block break-all font-mono text-xs text-slate-800 underline hover:text-emerald-700"
              >
                {req.reviewer}
              </a>
            )}
          </div>

          <div>
            <p className="text-xs text-slate-500">Created / Updated</p>
            <p className="mt-0.5 text-xs text-slate-800">
              Created: {formatRegistryTimestamp(req.createdAt)}
            </p>
            <p className="text-xs text-slate-600">
              Updated: {formatRegistryTimestamp(req.updatedAt)}
            </p>
          </div>
        </div>

        {/* Decision Note if present */}
        {decisionNote && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Admin Decision Note
            </p>
            {isHttpUrl(decisionNote) ? (
              <a
                href={decisionNote}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-block break-all font-mono text-xs text-emerald-700 underline hover:text-emerald-900"
              >
                {decisionNote}
              </a>
            ) : (
              <p className="mt-1 whitespace-pre-wrap text-slate-800">
                {decisionNote}
              </p>
            )}
          </div>
        )}

        {/* Creator Cancel Action (only while Open) */}
        {canCancel && (
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={isCancelBusy || isWrongNetwork}
              onClick={() => void handleCancel()}
              className="rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm font-semibold text-red-800 transition-colors hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {cancelTx.status === "signing"
                ? "Confirm Cancel in Wallet..."
                : cancelTx.status === "mining"
                  ? "Cancelling Request..."
                  : "Cancel Request"}
            </button>
            {isWrongNetwork && (
              <p className="text-xs text-amber-800">
                Switch your wallet to Avalanche Fuji in the header to cancel
                this request.
              </p>
            )}
          </div>
        )}

        {cancelTx.status === "confirmed" && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <p className="font-semibold">Request #{req.id} cancelled.</p>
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
            <p className="font-semibold">Cancellation failed</p>
            <p className="mt-1">{cancelTx.message}</p>
          </div>
        )}
      </section>
    </div>
  );
}
