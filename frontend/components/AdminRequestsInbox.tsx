"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ActionTxState,
  executeTrackedTx,
  TxFeedbackBanner,
} from "@/components/TxFeedbackBanner";
import {
  decodeContractError,
  fetchWalletRoles,
  formatRegistryTimestamp,
  getWriteContract,
  WalletRoles,
} from "@/lib/registry";
import {
  decodeDecisionNote,
  decodeRequestMetadataURI,
  encodeDecisionNoteURI,
  fetchAllRequests,
  getRequestStatusBadge,
  getRequestTypeBadge,
  isEmptyReviewer,
  isHttpUrl,
  notifyRequestsUpdated,
  REQUEST_TYPE_LABELS,
  RequestRecord,
  RequestStatus,
  RequestType,
} from "@/lib/requests";
import { shortenAddress } from "@/lib/wallet";

export interface AppliedProductChangeInfo {
  txHash: string;
  actionLabel: string;
  blockNumber?: number;
}

export interface RoleMutationResult {
  ok: boolean;
  txHash?: string;
  blockNumber?: number;
  error?: string;
}

export interface AdminRequestsInboxProps {
  isAdmin: boolean;
  linkedRequestId: number | null;
  appliedProductChanges: Record<number, AppliedProductChangeInfo>;
  onApplyProductRequest: (req: RequestRecord) => void;
  onApproveManufacturer: (creatorAddress: string) => Promise<RoleMutationResult>;
  isRoleBusy: boolean;
  refreshSignal: number;
}

type StatusTabValue =
  | "ALL"
  | RequestStatus.Open
  | RequestStatus.UnderReview
  | RequestStatus.Approved
  | RequestStatus.Executed
  | RequestStatus.Rejected;

const STATUS_TABS: ReadonlyArray<{ label: string; value: StatusTabValue }> = [
  { label: "All", value: "ALL" },
  { label: "Open", value: RequestStatus.Open },
  { label: "Under Review", value: RequestStatus.UnderReview },
  { label: "Approved", value: RequestStatus.Approved },
  { label: "Executed", value: RequestStatus.Executed },
  { label: "Rejected", value: RequestStatus.Rejected },
];

const ALL_REQUEST_TYPES: ReadonlyArray<RequestType> = [
  RequestType.StatusChange,
  RequestType.CustodyUpdate,
  RequestType.DiversionReport,
  RequestType.GeneralComplaint,
  RequestType.ManufacturerApproval,
  RequestType.EmergencyRecall,
];

const PRODUCT_CHANGE_TYPES = new Set<RequestType>([
  RequestType.StatusChange,
  RequestType.CustodyUpdate,
  RequestType.DiversionReport,
  RequestType.EmergencyRecall,
]);

export function AdminRequestsInbox({
  isAdmin,
  linkedRequestId,
  appliedProductChanges,
  onApplyProductRequest,
  onApproveManufacturer,
  isRoleBusy,
  refreshSignal,
}: AdminRequestsInboxProps) {
  const [requests, setRequests] = useState<RequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusTabValue>("ALL");
  const [typeFilter, setTypeFilter] = useState<"ALL" | RequestType>("ALL");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [decisionNote, setDecisionNote] = useState("");
  const [requestTx, setRequestTx] = useState<ActionTxState>({ status: "idle" });
  const [mfgTx, setMfgTx] = useState<ActionTxState>({ status: "idle" });

  // Cache on-chain roles for creators of ManufacturerApproval requests.
  const [creatorRolesByKey, setCreatorRolesByKey] = useState<
    Record<string, WalletRoles>
  >({});
  const [checkingCreatorKey, setCheckingCreatorKey] = useState<string | null>(
    null
  );
  const [creatorRoleError, setCreatorRoleError] = useState<string | null>(null);

  const detailRef = useRef<HTMLDivElement | null>(null);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const items = await fetchAllRequests(10);
      setRequests(items);
    } catch (err) {
      setLoadError(decodeContractError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests, refreshSignal]);

  // Filter by type first so status tab counts reflect the active type slice.
  const typeMatchedRequests = useMemo(() => {
    if (typeFilter === "ALL") return requests;
    return requests.filter((req) => req.requestType === typeFilter);
  }, [requests, typeFilter]);

  const statusTabCounts = useMemo(() => {
    const counts: Record<StatusTabValue, number> = {
      ALL: typeMatchedRequests.length,
      [RequestStatus.Open]: 0,
      [RequestStatus.UnderReview]: 0,
      [RequestStatus.Approved]: 0,
      [RequestStatus.Executed]: 0,
      [RequestStatus.Rejected]: 0,
    };
    for (const req of typeMatchedRequests) {
      if (req.status in counts) {
        counts[req.status as StatusTabValue] += 1;
      }
    }
    return counts;
  }, [typeMatchedRequests]);

  const filteredRequests = useMemo(() => {
    if (statusFilter === "ALL") return typeMatchedRequests;
    return typeMatchedRequests.filter((req) => req.status === statusFilter);
  }, [typeMatchedRequests, statusFilter]);

  const selectedRequest = useMemo(() => {
    if (filteredRequests.length === 0) return null;
    return (
      filteredRequests.find((r) => r.id === selectedId) ?? filteredRequests[0]
    );
  }, [filteredRequests, selectedId]);

  // Automatically inspect the creator's roles when viewing a ManufacturerApproval request.
  useEffect(() => {
    if (
      !selectedRequest ||
      selectedRequest.requestType !== RequestType.ManufacturerApproval
    ) {
      setCreatorRoleError(null);
      return;
    }

    const key = selectedRequest.creator.toLowerCase();
    if (creatorRolesByKey[key]) {
      setCreatorRoleError(null);
      return;
    }

    let cancelled = false;
    async function loadCreatorRole() {
      setCheckingCreatorKey(key);
      setCreatorRoleError(null);
      try {
        const roles = await fetchWalletRoles(selectedRequest!.creator);
        if (!cancelled) {
          setCreatorRolesByKey((prev) => ({ ...prev, [key]: roles }));
        }
      } catch (err) {
        if (!cancelled) {
          setCreatorRoleError(decodeContractError(err));
        }
      } finally {
        if (!cancelled) {
          setCheckingCreatorKey((prev) => (prev === key ? null : prev));
        }
      }
    }

    void loadCreatorRole();
    return () => {
      cancelled = true;
    };
  }, [selectedRequest, creatorRolesByKey]);

  const isRequestTxBusy =
    requestTx.status === "signing" || requestTx.status === "mining";
  const isMfgTxBusy =
    mfgTx.status === "signing" || mfgTx.status === "mining" || isRoleBusy;

  function handleSelectRequest(req: RequestRecord) {
    setSelectedId(req.id);
    setDecisionNote("");
    setRequestTx({ status: "idle" });
    setMfgTx({ status: "idle" });

    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      detailRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  async function handleStatusTransition(
    req: RequestRecord,
    newStatus: RequestStatus,
    actionLabel: string,
    includeOptionalNote: boolean
  ) {
    if (!isAdmin || isRequestTxBusy) return;

    const result = await executeTrackedTx(actionLabel, setRequestTx, async () => {
      let noteURI = "";
      if (includeOptionalNote) {
        noteURI = decisionNote.trim() ? encodeDecisionNoteURI(decisionNote) : "";
      } else if (newStatus === RequestStatus.Executed) {
        // Contract overwrites decisionNoteURI on every setRequestStatus call;
        // preserve any approval note unless the admin entered a new one.
        noteURI = decisionNote.trim()
          ? encodeDecisionNoteURI(decisionNote)
          : req.decisionNoteURI;
      }

      const { contract } = await getWriteContract();
      return contract.setRequestStatus(req.id, newStatus, noteURI);
    });

    if (result.ok) {
      setDecisionNote("");
      await loadRequests();
      notifyRequestsUpdated();
    }
  }

  async function handleApproveManufacturerForRequest(req: RequestRecord) {
    if (!isAdmin || isMfgTxBusy) return;

    const actionLabel = `Approve Manufacturer (${shortenAddress(req.creator)})`;
    setMfgTx({ status: "signing", actionLabel });
    const res = await onApproveManufacturer(req.creator);

    if (!res.ok) {
      setMfgTx({
        status: "error",
        actionLabel,
        message: res.error || "Manufacturer approval failed.",
        txHash: res.txHash,
      });
      return;
    }

    setMfgTx({
      status: "confirmed",
      actionLabel,
      txHash: res.txHash || "",
      blockNumber: res.blockNumber,
    });

    try {
      const updated = await fetchWalletRoles(req.creator);
      setCreatorRolesByKey((prev) => ({
        ...prev,
        [req.creator.toLowerCase()]: updated,
      }));
    } catch {
      // Role Management already refreshed; ignore transient secondary read error.
    }
  }

  const openTotalCount = requests.filter(
    (r) => r.status === RequestStatus.Open
  ).length;

  return (
    <section
      id="requests-inbox"
      className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-lg font-semibold text-slate-900">
              Requests Inbox
            </h2>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                openTotalCount > 0
                  ? "border-blue-200 bg-blue-100 text-blue-800"
                  : "border-slate-200 bg-slate-100 text-slate-700"
              }`}
            >
              {openTotalCount} Open
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            All on-chain requests ordered newest first. Review submissions,
            apply approved changes with{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5">
              relatedRequestId
            </code>
            , and mark requests executed.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadRequests()}
          disabled={loading}
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "Refreshing..." : "Refresh Inbox"}
        </button>
      </div>

      {/* Filters Row: Status Tabs + Type Filter */}
      <div className="mt-4 flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="flex flex-wrap gap-1.5"
          role="tablist"
          aria-label="Filter requests by status"
        >
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.value;
            return (
              <button
                key={String(tab.value)}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(tab.value)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] leading-none ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-white text-slate-600"
                  }`}
                >
                  {statusTabCounts[tab.value]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="inbox-type-filter"
            className="shrink-0 text-xs font-medium text-slate-600"
          >
            Type:
          </label>
          <select
            id="inbox-type-filter"
            value={typeFilter === "ALL" ? "ALL" : String(typeFilter)}
            onChange={(e) => {
              const val = e.target.value;
              setTypeFilter(val === "ALL" ? "ALL" : (Number(val) as RequestType));
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600 sm:w-auto"
          >
            <option value="ALL">All types</option>
            {ALL_REQUEST_TYPES.map((typeVal) => (
              <option key={typeVal} value={String(typeVal)}>
                {REQUEST_TYPE_LABELS[typeVal]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Persistent tx feedback even if a status filter removes the updated item */}
      {requestTx.status !== "idle" && (
        <div className="mt-4">
          <TxFeedbackBanner tx={requestTx} />
        </div>
      )}

      {loadError && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          Could not load requests: {loadError}
        </div>
      )}

      {loading && requests.length === 0 ? (
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
          Loading requests from Avalanche Fuji...
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
          {requests.length === 0
            ? "No requests have been submitted yet."
            : "No requests match the selected status and type filters."}
        </div>
      ) : (
        <div className="mt-5 grid gap-5 lg:grid-cols-12">
          {/* Request List (left / top on mobile) */}
          <div className="space-y-2.5 lg:col-span-5">
            <ul className="max-h-[34rem] space-y-2 overflow-y-auto pr-0.5">
              {filteredRequests.map((req) => {
                const decoded = decodeRequestMetadataURI(req.metadataURI);
                const statusBadge = getRequestStatusBadge(req.status);
                const typeBadge = getRequestTypeBadge(req.requestType);
                const isSelected = selectedRequest?.id === req.id;

                return (
                  <li key={req.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectRequest(req)}
                      className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                        isSelected
                          ? "border-emerald-500 bg-emerald-50/50 ring-1 ring-emerald-500"
                          : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-mono text-xs font-bold text-slate-900">
                          #{req.id}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${typeBadge.className}`}
                          >
                            {typeBadge.label}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusBadge.className}`}
                          >
                            {statusBadge.label}
                          </span>
                        </div>
                      </div>

                      <p
                        className={`mt-1.5 line-clamp-2 text-sm font-semibold ${
                          decoded.ok ? "text-slate-900" : "italic text-slate-500"
                        }`}
                      >
                        {decoded.ok ? decoded.data.title : decoded.fallback}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="font-mono">
                          By {shortenAddress(req.creator)}
                        </span>
                        {req.productId && (
                          <span className="max-w-[11rem] truncate rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700">
                            {req.productId}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {formatRegistryTimestamp(req.createdAt)}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Detail & Admin Actions Panel */}
          <div ref={detailRef} className="lg:col-span-7">
            {selectedRequest && (
              <RequestDetailPanel
                req={selectedRequest}
                isAdmin={isAdmin}
                isRequestTxBusy={isRequestTxBusy}
                isMfgTxBusy={isMfgTxBusy}
                linkedRequestId={linkedRequestId}
                appliedChange={appliedProductChanges[selectedRequest.id]}
                decisionNote={decisionNote}
                onDecisionNoteChange={setDecisionNote}
                creatorRoles={
                  creatorRolesByKey[selectedRequest.creator.toLowerCase()]
                }
                checkingCreatorRole={
                  checkingCreatorKey === selectedRequest.creator.toLowerCase()
                }
                creatorRoleError={creatorRoleError}
                mfgTx={mfgTx}
                onApplyProductRequest={onApplyProductRequest}
                onApproveManufacturer={() =>
                  void handleApproveManufacturerForRequest(selectedRequest)
                }
                onTransition={(newStatus, label, withNote) =>
                  void handleStatusTransition(
                    selectedRequest,
                    newStatus,
                    label,
                    withNote
                  )
                }
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
}

interface RequestDetailPanelProps {
  req: RequestRecord;
  isAdmin: boolean;
  isRequestTxBusy: boolean;
  isMfgTxBusy: boolean;
  linkedRequestId: number | null;
  appliedChange?: AppliedProductChangeInfo;
  decisionNote: string;
  onDecisionNoteChange: (val: string) => void;
  creatorRoles?: WalletRoles;
  checkingCreatorRole: boolean;
  creatorRoleError: string | null;
  mfgTx: ActionTxState;
  onApplyProductRequest: (req: RequestRecord) => void;
  onApproveManufacturer: () => void;
  onTransition: (
    newStatus: RequestStatus,
    actionLabel: string,
    includeOptionalNote: boolean
  ) => void;
}

function RequestDetailPanel({
  req,
  isAdmin,
  isRequestTxBusy,
  isMfgTxBusy,
  linkedRequestId,
  appliedChange,
  decisionNote,
  onDecisionNoteChange,
  creatorRoles,
  checkingCreatorRole,
  creatorRoleError,
  mfgTx,
  onApplyProductRequest,
  onApproveManufacturer,
  onTransition,
}: RequestDetailPanelProps) {
  const statusBadge = getRequestStatusBadge(req.status);
  const typeBadge = getRequestTypeBadge(req.requestType);
  const decoded = decodeRequestMetadataURI(req.metadataURI);
  const existingDecisionNote = decodeDecisionNote(req.decisionNoteURI);

  const canReviewOrDecide =
    req.status === RequestStatus.Open ||
    req.status === RequestStatus.UnderReview;
  const isApproved = req.status === RequestStatus.Approved;
  const hasProductId = req.productId.trim().length > 0;
  const showApplyProductChange =
    isApproved && hasProductId && PRODUCT_CHANGE_TYPES.has(req.requestType);
  const isMfgRequest = req.requestType === RequestType.ManufacturerApproval;
  const isCreatorAlreadyMfg = Boolean(creatorRoles?.isManufacturer);
  const showMfgSection =
    isMfgRequest && (canReviewOrDecide || isApproved);

  return (
    <div className="space-y-5 rounded-xl border border-slate-200 bg-slate-50 p-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-bold text-slate-900">
              Request #{req.id}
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
          <h3
            className={`mt-2 text-base font-semibold ${
              decoded.ok ? "text-slate-900" : "italic text-slate-500"
            }`}
          >
            {decoded.ok ? decoded.data.title : decoded.fallback}
          </h3>
        </div>

        <Link
          href={`/requests/${req.id}`}
          className="shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          Full view ↗
        </Link>
      </div>

      {/* Decoded Metadata Body (plain text only) */}
      {decoded.ok ? (
        <div className="space-y-3 text-sm">
          {decoded.data.requestedChange && (
            <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-indigo-950">
              <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                Requested Change
              </p>
              <p className="mt-0.5 break-words font-medium">
                {decoded.data.requestedChange}
              </p>
            </div>
          )}

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Description
            </p>
            <p className="mt-1 whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-white p-3 text-slate-800">
              {decoded.data.description}
            </p>
          </div>

          {(decoded.data.locationHint || decoded.data.contact) && (
            <div className="grid gap-3 sm:grid-cols-2">
              {decoded.data.locationHint && (
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Location Hint
                  </p>
                  <p className="mt-0.5 break-words text-xs text-slate-800">
                    {decoded.data.locationHint}
                  </p>
                </div>
              )}
              {decoded.data.contact && (
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Contact
                  </p>
                  <p className="mt-0.5 break-words text-xs text-slate-800">
                    {decoded.data.contact}
                  </p>
                </div>
              )}
            </div>
          )}

          {decoded.data.evidence.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Evidence Links
              </p>
              <ul className="mt-1 space-y-1">
                {decoded.data.evidence.map((entry, idx) => (
                  <li key={`${idx}-${entry}`} className="text-xs">
                    {isHttpUrl(entry) ? (
                      <a
                        href={entry}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="break-all font-mono text-emerald-700 underline hover:text-emerald-900"
                      >
                        {entry}
                      </a>
                    ) : (
                      <span className="break-all font-mono text-slate-600">
                        {entry} (invalid URL)
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          {decoded.fallback} — metadata URI could not be parsed as JSON.
        </div>
      )}

      {/* On-chain Metadata */}
      <dl className="grid gap-2.5 rounded-lg border border-slate-200 bg-white p-3.5 text-xs sm:grid-cols-2">
        <div>
          <dt className="font-medium text-slate-500">Product ID</dt>
          <dd className="mt-0.5 break-all font-mono text-slate-900">
            {hasProductId ? (
              <Link
                href={`/?id=${encodeURIComponent(req.productId)}`}
                className="text-emerald-700 underline hover:text-emerald-900"
              >
                {req.productId}
              </Link>
            ) : (
              <span className="font-sans text-slate-400">None</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Creator</dt>
          <dd className="mt-0.5 break-all font-mono text-slate-900">
            {req.creator}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Reviewer</dt>
          <dd className="mt-0.5 font-mono text-slate-900">
            {isEmptyReviewer(req.reviewer)
              ? "Unassigned"
              : shortenAddress(req.reviewer)}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Created / Updated</dt>
          <dd className="mt-0.5 text-slate-800">
            {formatRegistryTimestamp(req.createdAt)} · Updated{" "}
            {formatRegistryTimestamp(req.updatedAt)}
          </dd>
        </div>
        {existingDecisionNote && (
          <div className="sm:col-span-2">
            <dt className="font-medium text-slate-500">Decision Note</dt>
            <dd className="mt-0.5 whitespace-pre-wrap break-words rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800">
              {existingDecisionNote}
            </dd>
          </div>
        )}
      </dl>

      {/* Execute Flow: Product Status / Custody Change */}
      {showApplyProductChange && (
        <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                Apply change
              </p>
              <p className="mt-0.5 text-xs text-emerald-900">
                Opens Product Status Management below prefilled with{" "}
                <span className="font-mono font-semibold">{req.productId}</span>{" "}
                and passes{" "}
                <code className="rounded bg-white/80 px-1 py-0.5">
                  relatedRequestId = {req.id}
                </code>{" "}
                instead of 0.
              </p>
            </div>
            <button
              type="button"
              disabled={!isAdmin || isRequestTxBusy}
              onClick={() => onApplyProductRequest(req)}
              className="shrink-0 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {linkedRequestId === req.id
                ? "Loaded in Product Controls ↓"
                : "Apply change ↓"}
            </button>
          </div>

          {appliedChange && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-white px-3 py-2.5 text-xs text-emerald-900">
              <span>
                Confirmed product update ({appliedChange.actionLabel}) with{" "}
                <span className="font-mono">relatedRequestId = {req.id}</span>.
              </span>
              <button
                type="button"
                disabled={!isAdmin || isRequestTxBusy}
                onClick={() =>
                  onTransition(
                    RequestStatus.Executed,
                    `Mark Request #${req.id} Executed`,
                    false
                  )
                }
                className="rounded-lg bg-purple-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-purple-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Mark request as Executed
              </button>
            </div>
          )}
        </div>
      )}

      {/* Execute Flow: Manufacturer Approval */}
      {showMfgSection && (
        <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                Manufacturer Role Action
              </p>
              <p className="mt-0.5 text-xs text-emerald-900">
                Creator{" "}
                <span className="font-mono font-semibold">
                  {shortenAddress(req.creator)}
                </span>{" "}
                status:{" "}
                {checkingCreatorRole
                  ? "checking..."
                  : creatorRoleError
                    ? creatorRoleError
                    : isCreatorAlreadyMfg
                      ? "Approved Manufacturer on-chain"
                      : "Not yet a Manufacturer"}
              </p>
            </div>

            <button
              type="button"
              disabled={!isAdmin || isMfgTxBusy || isCreatorAlreadyMfg}
              onClick={onApproveManufacturer}
              className="shrink-0 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isCreatorAlreadyMfg
                ? "Already Approved Manufacturer"
                : mfgTx.status === "signing" || mfgTx.status === "mining"
                  ? "Approving..."
                  : "Approve as Manufacturer"}
            </button>
          </div>

          <TxFeedbackBanner tx={mfgTx} />

          {isApproved && isCreatorAlreadyMfg && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-white px-3 py-2.5 text-xs text-emerald-900">
              <span>
                Manufacturer role is active for {shortenAddress(req.creator)}.
              </span>
              <button
                type="button"
                disabled={!isAdmin || isRequestTxBusy}
                onClick={() =>
                  onTransition(
                    RequestStatus.Executed,
                    `Mark Request #${req.id} Executed`,
                    false
                  )
                }
                className="rounded-lg bg-purple-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-purple-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Mark request as Executed
              </button>
            </div>
          )}

          {canReviewOrDecide && (
            <p className="text-[11px] text-emerald-900">
              Approve this request below first before marking it Executed.
            </p>
          )}
        </div>
      )}

      {/* Admin Lifecycle Status Controls */}
      {(canReviewOrDecide || isApproved) && (
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Admin Actions
          </p>

          <div>
            <label
              htmlFor={`decision-note-${req.id}`}
              className="block text-xs font-medium text-slate-700"
            >
              Optional Decision Note{" "}
              <span className="font-normal text-slate-500">
                (stored as JSON data URI in{" "}
                <code className="rounded bg-white px-1">decisionNoteURI</code>{" "}
                on Approve / Reject)
              </span>
            </label>
            <textarea
              id={`decision-note-${req.id}`}
              rows={2}
              value={decisionNote}
              onChange={(e) => onDecisionNoteChange(e.target.value)}
              disabled={!isAdmin || isRequestTxBusy}
              placeholder={
                isApproved
                  ? "Optional execution note (leave blank to preserve approval note)..."
                  : "Optional reason or review notes..."
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600 disabled:cursor-not-allowed disabled:bg-slate-100"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {req.status === RequestStatus.Open && (
              <button
                type="button"
                disabled={!isAdmin || isRequestTxBusy}
                onClick={() =>
                  onTransition(
                    RequestStatus.UnderReview,
                    `Mark Request #${req.id} Under Review`,
                    false
                  )
                }
                className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-45"
              >
                Mark Under Review
              </button>
            )}

            {canReviewOrDecide && (
              <>
                <button
                  type="button"
                  disabled={!isAdmin || isRequestTxBusy}
                  onClick={() =>
                    onTransition(
                      RequestStatus.Approved,
                      `Approve Request #${req.id}`,
                      true
                    )
                  }
                  className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Approve
                </button>
                <button
                  type="button"
                  disabled={!isAdmin || isRequestTxBusy}
                  onClick={() =>
                    onTransition(
                      RequestStatus.Rejected,
                      `Reject Request #${req.id}`,
                      true
                    )
                  }
                  className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Reject
                </button>
              </>
            )}

            {isApproved && (
              <button
                type="button"
                disabled={!isAdmin || isRequestTxBusy}
                onClick={() =>
                  onTransition(
                    RequestStatus.Executed,
                    `Mark Request #${req.id} Executed`,
                    false
                  )
                }
                className="rounded-lg bg-purple-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-purple-800 disabled:cursor-not-allowed disabled:opacity-45"
              >
                Mark Executed
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
