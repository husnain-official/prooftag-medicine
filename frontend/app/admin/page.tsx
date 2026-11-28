"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { getAddress, isAddress, ZeroAddress } from "ethers";
import {
  AdminRequestsInbox,
  AppliedProductChangeInfo,
  RoleMutationResult,
} from "@/components/AdminRequestsInbox";
import {
  ActionTxState,
  executeTrackedTx,
  TxFeedbackBanner,
} from "@/components/TxFeedbackBanner";
import { WalletGuardBanner } from "@/components/WalletGuardBanner";
import {
  CUSTODY_STATUS_LABELS,
  CustodyStatus,
  decodeContractError,
  DecodedProductMetadata,
  fetchProduct,
  fetchRecentRoleChanges,
  fetchWalletRoles,
  formatRegistryTimestamp,
  getContractAdmin,
  getCustodyStatusBadge,
  getOverallStatusBadge,
  getRecallStatusBadge,
  getRegistryStatusBadge,
  getRiskStatusBadge,
  getWriteContract,
  ManagedRoleLabel,
  parseMetadataURI,
  ProductRecord,
  RecallStatus,
  RegistryStatus,
  RiskStatus,
  RoleChangeEvent,
  WalletRoles,
} from "@/lib/registry";
import {
  decodeRequestMetadataURI,
  notifyRequestsUpdated,
  REQUEST_TYPE_LABELS,
  RequestRecord,
  RequestStatus,
} from "@/lib/requests";
import { useFujiWallet } from "@/lib/useFujiWallet";
import { FUJI_EXPLORER_URL, shortenAddress } from "@/lib/wallet";

const MANAGED_ROLES: ReadonlyArray<{
  role: ManagedRoleLabel;
  flagKey: keyof Omit<WalletRoles, "isAdmin">;
  approveFn: "approveManufacturer" | "approveDistributor" | "approvePharmacy";
  removeFn: "removeManufacturer" | "removeDistributor" | "removePharmacy";
}> = [
  {
    role: "Manufacturer",
    flagKey: "isManufacturer",
    approveFn: "approveManufacturer",
    removeFn: "removeManufacturer",
  },
  {
    role: "Distributor",
    flagKey: "isDistributor",
    approveFn: "approveDistributor",
    removeFn: "removeDistributor",
  },
  {
    role: "Pharmacy",
    flagKey: "isPharmacy",
    approveFn: "approvePharmacy",
    removeFn: "removePharmacy",
  },
];

type LookupState =
  | { status: "idle" }
  | { status: "loading"; queryId: string }
  | { status: "not_found"; queryId: string }
  | {
      status: "found";
      queryId: string;
      product: ProductRecord;
      metadata: DecodedProductMetadata;
    }
  | { status: "error"; queryId: string; message: string };

export default function AdminPage() {
  const [contractAdmin, setContractAdmin] = useState<string | null>(null);
  const [checkingAdmin, setCheckingAdmin] = useState(true);
  const [adminReadError, setAdminReadError] = useState<string | null>(null);

  // Requests inbox linkage state
  const inboxSectionRef = useRef<HTMLDivElement | null>(null);
  const productSectionRef = useRef<HTMLElement | null>(null);
  const [linkedRequest, setLinkedRequest] = useState<RequestRecord | null>(null);
  const [appliedProductChanges, setAppliedProductChanges] = useState<
    Record<number, AppliedProductChangeInfo>
  >({});
  const [inboxRefreshSignal, setInboxRefreshSignal] = useState(0);
  const [linkedExecTx, setLinkedExecTx] = useState<ActionTxState>({
    status: "idle",
  });

  // Product lookup + status management state
  const [productIdInput, setProductIdInput] = useState("");
  const [lookup, setLookup] = useState<LookupState>({ status: "idle" });
  const [statusTx, setStatusTx] = useState<ActionTxState>({ status: "idle" });
  const statusTxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (statusTx.status === "confirmed") {
      statusTxRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [statusTx.status]);

  // Role management state (Manufacturer, Distributor, Pharmacy)
  const [roleAddressInput, setRoleAddressInput] = useState("");
  const [checkingRoles, setCheckingRoles] = useState(false);
  const [checkedRoles, setCheckedRoles] = useState<{
    address: string;
    roles: WalletRoles;
  } | null>(null);
  const [roleTx, setRoleTx] = useState<ActionTxState>({ status: "idle" });
  const [recentRoleChanges, setRecentRoleChanges] = useState<RoleChangeEvent[]>([]);
  const [loadingRoleEvents, setLoadingRoleEvents] = useState(false);
  const [roleEventsError, setRoleEventsError] = useState<string | null>(null);

  const handleAccountChange = useCallback(() => {
    setStatusTx({ status: "idle" });
    setRoleTx({ status: "idle" });
    setLinkedExecTx({ status: "idle" });
  }, []);

  const {
    walletInstalled,
    walletAddress,
    chainId,
    isWrongNetwork,
    connecting,
    switching,
    walletError,
    connect,
    switchToFuji,
  } = useFujiWallet({ onAccountChange: handleAccountChange });

  const loadContractAdmin = useCallback(async () => {
    setCheckingAdmin(true);
    setAdminReadError(null);
    try {
      const onChainAdmin = await getContractAdmin();
      setContractAdmin(onChainAdmin);
    } catch (err) {
      setAdminReadError(decodeContractError(err));
    } finally {
      setCheckingAdmin(false);
    }
  }, []);

  const loadRecentRoleEvents = useCallback(async () => {
    setLoadingRoleEvents(true);
    setRoleEventsError(null);
    try {
      const events = await fetchRecentRoleChanges(10);
      setRecentRoleChanges(events);
    } catch {
      setRoleEventsError("Unable to load recent role change events right now.");
    } finally {
      setLoadingRoleEvents(false);
    }
  }, []);

  useEffect(() => {
    void loadContractAdmin();
    void loadRecentRoleEvents();
  }, [loadContractAdmin, loadRecentRoleEvents]);

  async function handleConnectWallet() {
    await connect();
    if (!contractAdmin) {
      void loadContractAdmin();
    }
  }

  const isAdminWallet =
    Boolean(walletAddress) &&
    Boolean(contractAdmin) &&
    walletAddress!.toLowerCase() === contractAdmin!.toLowerCase();

  const isAdmin = isAdminWallet && !isWrongNetwork;

  // ── Product Lookup & Status Updates ────────────────────────────────────────

  const fetchAndSetProduct = useCallback(async (id: string) => {
    const cleanId = id.trim();
    if (!cleanId) return;

    setLookup({ status: "loading", queryId: cleanId });
    try {
      const { exists, product } = await fetchProduct(cleanId);
      if (!exists || !product) {
        setLookup({ status: "not_found", queryId: cleanId });
        return;
      }
      setLookup({
        status: "found",
        queryId: cleanId,
        product,
        metadata: parseMetadataURI(product.metadataURI),
      });
    } catch (err) {
      setLookup({
        status: "error",
        queryId: cleanId,
        message: decodeContractError(err),
      });
    }
  }, []);

  function handleLookupSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    setStatusTx({ status: "idle" });
    void fetchAndSetProduct(productIdInput);
  }

  function handleApplyProductRequest(req: RequestRecord) {
    setLinkedRequest(req);
    setProductIdInput(req.productId);
    setStatusTx({ status: "idle" });
    setLinkedExecTx({ status: "idle" });
    void fetchAndSetProduct(req.productId);
    productSectionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  async function handleMarkLinkedRequestExecuted() {
    if (!isAdmin || !linkedRequest || linkedRequest.status !== RequestStatus.Approved) {
      return;
    }

    const req = linkedRequest;
    const result = await executeTrackedTx(
      `Mark Request #${req.id} Executed`,
      setLinkedExecTx,
      async () => {
        const { contract } = await getWriteContract();
        return contract.setRequestStatus(
          req.id,
          RequestStatus.Executed,
          req.decisionNoteURI
        );
      }
    );

    if (result.ok) {
      setLinkedRequest((prev) =>
        prev && prev.id === req.id
          ? { ...prev, status: RequestStatus.Executed }
          : prev
      );
      setInboxRefreshSignal((n) => n + 1);
      notifyRequestsUpdated();
    }
  }

  function isRequestForProduct(
    req: RequestRecord | null,
    productId: string
  ): req is RequestRecord {
    return (
      Boolean(req) &&
      req!.productId.trim().toLowerCase() === productId.trim().toLowerCase()
    );
  }

  async function runStatusAction(
    actionLabel: string,
    callFn: (
      contract: Awaited<ReturnType<typeof getWriteContract>>["contract"],
      id: string,
      relatedRequestId: number
    ) => Promise<{ hash: string; wait: () => Promise<{ hash?: string; blockNumber?: number } | null> }>
  ) {
    if (!isAdmin || lookup.status !== "found") return;
    const targetId = lookup.product.productId;
    const matchingRequest = isRequestForProduct(linkedRequest, targetId)
      ? linkedRequest
      : null;
    const relatedRequestId = matchingRequest ? matchingRequest.id : 0;

    const result = await executeTrackedTx(actionLabel, setStatusTx, async () => {
      const { contract } = await getWriteContract();
      return callFn(contract, targetId, relatedRequestId);
    });

    if (result.ok && result.txHash) {
      if (matchingRequest) {
        setAppliedProductChanges((prev) => ({
          ...prev,
          [matchingRequest.id]: {
            txHash: result.txHash!,
            actionLabel,
            blockNumber: result.blockNumber,
          },
        }));
        setLinkedExecTx({ status: "idle" });
      }
      await fetchAndSetProduct(targetId);
    }
  }

  // ── Role Management (Manufacturer, Distributor, Pharmacy) ────────────────

  function parseValidatedRoleAddress(input = roleAddressInput): string | null {
    const trimmed = input.trim();
    if (!trimmed || !isAddress(trimmed)) {
      return null;
    }
    const normalized = getAddress(trimmed);
    if (normalized === ZeroAddress) {
      return null;
    }
    return normalized;
  }

  async function handleCheckRoles() {
    if (!isAdmin) return;
    setRoleTx({ status: "idle" });

    const addr = parseValidatedRoleAddress();
    if (!addr) {
      setRoleTx({
        status: "error",
        actionLabel: "Check roles",
        message: "Enter a valid non-zero EVM wallet address (0x...).",
      });
      return;
    }

    setCheckingRoles(true);
    try {
      const roles = await fetchWalletRoles(addr);
      setCheckedRoles({ address: addr, roles });
    } catch (err) {
      setRoleTx({
        status: "error",
        actionLabel: "Check roles",
        message: decodeContractError(err),
      });
    } finally {
      setCheckingRoles(false);
    }
  }

  async function handleRoleMutation(
    roleConfig: (typeof MANAGED_ROLES)[number],
    mode: "approve" | "remove",
    overrideAddress?: string
  ): Promise<RoleMutationResult> {
    if (!isAdmin) {
      return { ok: false, error: "Admin wallet not connected on Fuji." };
    }
    const actionLabel =
      mode === "approve"
        ? `Approve ${roleConfig.role}`
        : `Remove ${roleConfig.role}`;

    const addr = parseValidatedRoleAddress(overrideAddress ?? roleAddressInput);
    if (!addr) {
      const message = "Enter a valid non-zero EVM wallet address (0x...).";
      setRoleTx({ status: "error", actionLabel, message });
      return { ok: false, error: message };
    }

    if (overrideAddress) {
      setRoleAddressInput(addr);
    }

    const result = await executeTrackedTx(actionLabel, setRoleTx, async () => {
      const { contract } = await getWriteContract();
      const fnName =
        mode === "approve" ? roleConfig.approveFn : roleConfig.removeFn;
      return contract[fnName](addr);
    });

    if (result.ok) {
      try {
        const updatedRoles = await fetchWalletRoles(addr);
        setCheckedRoles({ address: addr, roles: updatedRoles });
      } catch {
        // Ignore secondary role-check failure after confirmed tx.
      }
      void loadRecentRoleEvents();
    }

    return result;
  }

  const foundProduct = lookup.status === "found" ? lookup.product : null;
  const isRevoked = foundProduct?.registryStatus === RegistryStatus.Revoked;
  const isStatusBusy =
    statusTx.status === "signing" || statusTx.status === "mining";
  const isRoleBusy =
    roleTx.status === "signing" || roleTx.status === "mining";

  const overallBadge =
    lookup.status === "found"
      ? getOverallStatusBadge(true, lookup.product)
      : lookup.status === "not_found"
        ? getOverallStatusBadge(false, null)
        : null;

  const validatedRolePreview = parseValidatedRoleAddress();
  const checkedMatchesCurrent =
    Boolean(validatedRolePreview) &&
    Boolean(checkedRoles) &&
    checkedRoles!.address.toLowerCase() === validatedRolePreview!.toLowerCase();

  return (
    <div className="space-y-6">
      {/* Header & Admin Wallet Authorization Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">
              Admin Registry Controls
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Update product Registry, Risk, and Recall statuses and manage
              approved manufacturer wallets on Avalanche Fuji.
            </p>
          </div>

          <button
            type="button"
            onClick={handleConnectWallet}
            disabled={connecting || walletInstalled === false}
            className="shrink-0 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {walletInstalled === false
              ? "MetaMask Not Detected"
              : connecting
                ? "Connecting to Fuji..."
                : walletAddress
                  ? `Connected: ${shortenAddress(walletAddress)}`
                  : "Connect Admin Wallet"}
          </button>
        </div>

        {/* Connected vs Contract Admin Details */}
        <div className="mt-4 grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-2 sm:text-sm">
          <div>
            <span className="block text-xs text-slate-500">
              Contract Admin (On-Chain)
            </span>
            <span className="mt-0.5 block break-all font-mono font-medium text-slate-800">
              {checkingAdmin
                ? "Loading from Fuji..."
                : contractAdmin || "Unavailable"}
            </span>
          </div>

          <div>
            <span className="block text-xs text-slate-500">
              Connected Wallet
            </span>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <span className="break-all font-mono font-medium text-slate-800">
                {walletAddress || "Not connected"}
              </span>
              {!checkingAdmin && walletAddress && (
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    isAdminWallet
                      ? "border-emerald-200 bg-emerald-100 text-emerald-800"
                      : "border-red-200 bg-red-100 text-red-800"
                  }`}
                >
                  {isAdminWallet ? "Admin Verified" : "Not Admin"}
                </span>
              )}
            </div>
          </div>
        </div>

        <WalletGuardBanner
          walletInstalled={walletInstalled}
          isWrongNetwork={isWrongNetwork}
          chainId={chainId}
          switching={switching}
          onSwitchToFuji={() => void switchToFuji()}
          walletError={walletError || adminReadError}
        />

        {/* Admin Only Banner when not connected as admin */}
        {!checkingAdmin && !isAdminWallet && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900"
          >
            <p className="font-semibold">
              Admin only — connected wallet is not authorized
            </p>
            <p className="mt-1 text-red-800">
              {walletAddress
                ? `Connected wallet (${shortenAddress(walletAddress)}) does not match the contract admin (${contractAdmin ? shortenAddress(contractAdmin) : "unknown"}).`
                : "Connect the contract deployer/admin wallet on Avalanche Fuji to unlock status and manufacturer controls."}{" "}
              All controls below are disabled.
            </p>
          </div>
        )}
      </section>

      {/* Requests Inbox */}
      <div ref={inboxSectionRef}>
        <AdminRequestsInbox
          isAdmin={isAdmin}
          linkedRequestId={linkedRequest?.id ?? null}
          appliedProductChanges={appliedProductChanges}
          onApplyProductRequest={handleApplyProductRequest}
          onApproveManufacturer={(creatorAddress) =>
            handleRoleMutation(MANAGED_ROLES[0], "approve", creatorAddress)
          }
          isRoleBusy={isRoleBusy}
          refreshSignal={inboxRefreshSignal}
        />
      </div>

      {/* Product Lookup & Status Updates */}
      <section
        ref={productSectionRef}
        className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <h2 className="text-lg font-semibold text-slate-900">
          Product Status Management
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Look up a registered Product ID to Flag, Clear, Mark Recalled, Mark
          Under Investigation, or Revoke it on-chain.
        </p>

        {linkedRequest && (
          <div className="mt-4 flex flex-wrap items-start justify-between gap-3 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-950">
            <div className="space-y-1">
              <p className="font-semibold">
                Applying Request #{linkedRequest.id} (
                {REQUEST_TYPE_LABELS[linkedRequest.requestType]}) —{" "}
                <span className="font-mono">{linkedRequest.productId}</span>
              </p>
              {(() => {
                const decoded = decodeRequestMetadataURI(linkedRequest.metadataURI);
                if (!decoded.ok) return null;
                return (
                  <p className="text-emerald-900">
                    {decoded.data.requestedChange || decoded.data.title}
                  </p>
                );
              })()}
              <p className="text-emerald-800">
                {foundProduct &&
                isRequestForProduct(linkedRequest, foundProduct.productId)
                  ? `Updates below will pass relatedRequestId = ${linkedRequest.id} instead of 0.`
                  : `Look up ${linkedRequest.productId} to pass relatedRequestId = ${linkedRequest.id} on updates.`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setLinkedRequest(null);
                setLinkedExecTx({ status: "idle" });
              }}
              className="rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-xs font-medium text-emerald-900 hover:bg-emerald-100"
            >
              Unlink request
            </button>
          </div>
        )}

        <fieldset disabled={!isAdmin} className="mt-4 space-y-5 disabled:opacity-60">
          <form onSubmit={handleLookupSubmit} className="flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              value={productIdInput}
              onChange={(e) => setProductIdInput(e.target.value)}
              placeholder="Enter Product ID (e.g. AMOX-500MG-BATCH-XYZ-001)"
              aria-label="Product ID to look up"
              className="w-full flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
            />
            <button
              type="submit"
              disabled={!isAdmin || !productIdInput.trim() || lookup.status === "loading"}
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {lookup.status === "loading" ? "Looking up..." : "Look up"}
            </button>
          </form>

          {lookup.status === "error" && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
              {lookup.message}
            </div>
          )}

          {lookup.status === "not_found" && overallBadge && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-300 bg-slate-50 p-4 text-sm">
              <div>
                <p className="font-semibold text-slate-900">Product not found</p>
                <p className="mt-0.5 font-mono text-xs text-slate-600">
                  {lookup.queryId}
                </p>
              </div>
              <span
                className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${overallBadge.className}`}
              >
                {overallBadge.label}
              </span>
            </div>
          )}

          {lookup.status === "found" && foundProduct && overallBadge && (
            <div className="space-y-5 rounded-xl border border-slate-200 bg-slate-50 p-5">
              {/* Product Summary Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Product ID
                  </p>
                  <p className="mt-0.5 break-all font-mono text-base font-semibold text-slate-900">
                    {foundProduct.productId}
                  </p>
                  {(lookup.metadata.drugName || lookup.metadata.batch) && (
                    <p className="mt-1 text-xs text-slate-600">
                      {[
                        lookup.metadata.drugName,
                        lookup.metadata.strength,
                        lookup.metadata.batch
                          ? `Batch: ${lookup.metadata.batch}`
                          : null,
                        lookup.metadata.expiry
                          ? `Exp: ${lookup.metadata.expiry}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                </div>

                <span
                  className={`rounded-full border px-3.5 py-1 text-xs font-semibold ${overallBadge.className}`}
                >
                  {overallBadge.label}
                </span>
              </div>

              {/* Four Separate Status Dimensions */}
              <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                {(
                  [
                    {
                      dimension: "Registry",
                      badge: getRegistryStatusBadge(foundProduct.registryStatus),
                    },
                    {
                      dimension: "Risk / Review",
                      badge: getRiskStatusBadge(foundProduct.riskStatus),
                    },
                    {
                      dimension: "Recall / Safety",
                      badge: getRecallStatusBadge(foundProduct.recallStatus),
                    },
                    {
                      dimension: "Custody",
                      badge: getCustodyStatusBadge(foundProduct.custodyStatus),
                    },
                  ] as const
                ).map((row) => (
                  <div
                    key={row.dimension}
                    className="flex items-center justify-between px-4 py-2.5 text-sm"
                  >
                    <span className="font-medium text-slate-700">
                      {row.dimension}
                    </span>
                    <span
                      className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${row.badge.className}`}
                    >
                      {row.badge.label}
                    </span>
                  </div>
                ))}
              </div>

              {/* Provenance */}
              <div className="grid gap-2 text-xs text-slate-600 sm:grid-cols-2">
                <div>
                  <span className="text-slate-500">Manufacturer: </span>
                  <a
                    href={`${FUJI_EXPLORER_URL}/address/${foundProduct.manufacturer}`}
                    target="_blank"
                    rel="noreferrer"
                    className="break-all font-mono underline hover:text-slate-900"
                  >
                    {foundProduct.manufacturer}
                  </a>
                </div>
                <div>
                  <span className="text-slate-500">Registered: </span>
                  <span className="font-medium text-slate-800">
                    {formatRegistryTimestamp(foundProduct.registeredAt)}
                  </span>
                </div>
              </div>

              {/* Status Action Buttons (calling ProductRegistry dimension methods) */}
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Status Actions
                </p>

                {isRevoked && (
                  <p className="text-xs font-medium text-red-700">
                    This registration is Revoked; status actions are disabled.
                  </p>
                )}

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={
                      !isAdmin ||
                      isStatusBusy ||
                      isRevoked ||
                      foundProduct.riskStatus === RiskStatus.Flagged
                    }
                    onClick={() =>
                      void runStatusAction("Flag", (c, id, reqId) =>
                        c.updateRiskStatus(id, RiskStatus.Flagged, reqId)
                      )
                    }
                    className="rounded-lg border border-amber-300 bg-amber-100 px-3.5 py-2 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Flag
                  </button>

                  <button
                    type="button"
                    disabled={
                      !isAdmin ||
                      isStatusBusy ||
                      isRevoked ||
                      foundProduct.riskStatus !== RiskStatus.Flagged
                    }
                    onClick={() =>
                      void runStatusAction("Clear flag", (c, id, reqId) =>
                        c.updateRiskStatus(id, RiskStatus.Cleared, reqId)
                      )
                    }
                    className="rounded-lg border border-emerald-300 bg-emerald-100 px-3.5 py-2 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-200 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Clear flag
                  </button>

                  <button
                    type="button"
                    disabled={
                      !isAdmin ||
                      isStatusBusy ||
                      isRevoked ||
                      foundProduct.recallStatus === RecallStatus.Recalled
                    }
                    onClick={() =>
                      void runStatusAction("Mark Recalled", (c, id, reqId) =>
                        c.updateRecallStatus(id, RecallStatus.Recalled, reqId)
                      )
                    }
                    className="rounded-lg border border-red-300 bg-red-100 px-3.5 py-2 text-xs font-semibold text-red-900 transition-colors hover:bg-red-200 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Mark Recalled
                  </button>

                  <button
                    type="button"
                    disabled={
                      !isAdmin ||
                      isStatusBusy ||
                      isRevoked ||
                      foundProduct.recallStatus ===
                        RecallStatus.UnderInvestigation
                    }
                    onClick={() =>
                      void runStatusAction(
                        "Mark Under Investigation",
                        (c, id, reqId) =>
                          c.updateRecallStatus(
                            id,
                            RecallStatus.UnderInvestigation,
                            reqId
                          )
                      )
                    }
                    className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Mark Under Investigation
                  </button>

                  <button
                    type="button"
                    disabled={
                      !isAdmin ||
                      isStatusBusy ||
                      isRevoked ||
                      foundProduct.recallStatus === RecallStatus.None
                    }
                    onClick={() =>
                      void runStatusAction(
                        "Clear Recall Status",
                        (c, id, reqId) =>
                          c.updateRecallStatus(id, RecallStatus.None, reqId)
                      )
                    }
                    className="rounded-lg border border-emerald-300 bg-emerald-100 px-3.5 py-2 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-200 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Clear Recall Status
                  </button>

                  <button
                    type="button"
                    disabled={!isAdmin || isStatusBusy || isRevoked}
                    onClick={() =>
                      void runStatusAction("Revoke", (c, id, reqId) =>
                        c.updateRegistryStatus(id, RegistryStatus.Revoked, reqId)
                      )
                    }
                    className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Revoke
                  </button>
                </div>
              </div>

              {/* Custody Stage Controls (Admin can set any stage except current) */}
              <div className="space-y-2 border-t border-slate-200 pt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Update Custody Stage
                </p>
                <div className="flex flex-wrap gap-2">
                  {CUSTODY_STATUS_LABELS.map((label, idx) => {
                    const targetStage = idx as CustodyStatus;
                    if (targetStage === foundProduct.custodyStatus) {
                      return null;
                    }
                    const isDivertedOption =
                      targetStage === CustodyStatus.FlaggedDiverted;
                    return (
                      <button
                        key={label}
                        type="button"
                        disabled={!isAdmin || isStatusBusy}
                        onClick={() =>
                          void runStatusAction(
                            `Custody → ${label}`,
                            (c, id, reqId) =>
                              c.updateCustodyStatus(id, targetStage, reqId)
                          )
                        }
                        className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                          isDivertedOption
                            ? "bg-red-600 text-white hover:bg-red-700"
                            : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
                        }`}
                      >
                        {isDivertedOption ? "Flag as Diverted" : label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Status Transaction Feedback */}
          <div ref={statusTxRef} className="space-y-3">
            <TxFeedbackBanner tx={statusTx} />

            {linkedRequest &&
              appliedProductChanges[linkedRequest.id] &&
              (linkedRequest.status === RequestStatus.Approved ||
                linkedExecTx.status !== "idle") && (
                <div className="space-y-3 rounded-lg border border-purple-200 bg-purple-50 p-4 text-xs text-purple-950">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Product update confirmed with{" "}
                      <code className="rounded bg-white px-1 py-0.5 font-mono">
                        relatedRequestId = {linkedRequest.id}
                      </code>
                      .
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {linkedRequest.status === RequestStatus.Approved && (
                        <button
                          type="button"
                          disabled={
                            !isAdmin ||
                            linkedExecTx.status === "signing" ||
                            linkedExecTx.status === "mining"
                          }
                          onClick={() => void handleMarkLinkedRequestExecuted()}
                          className="rounded-lg bg-purple-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-purple-800 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {linkedExecTx.status === "signing" ||
                          linkedExecTx.status === "mining"
                            ? "Marking Executed..."
                            : "Mark request as Executed"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          inboxSectionRef.current?.scrollIntoView({
                            behavior: "smooth",
                            block: "start",
                          })
                        }
                        className="rounded-lg border border-purple-300 bg-white px-3 py-1.5 text-xs font-medium text-purple-900 hover:bg-purple-100"
                      >
                        Back to Inbox ↑
                      </button>
                    </div>
                  </div>
                  <TxFeedbackBanner tx={linkedExecTx} />
                </div>
              )}
          </div>
        </fieldset>
      </section>

      {/* Role Management Section (Manufacturer, Distributor, Pharmacy) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">
          Role Management
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Inspect current roles via{" "}
          <code className="rounded bg-slate-100 px-1 py-0.5">getRoles</code>{" "}
          and approve or remove Manufacturer, Distributor, and Pharmacy wallets.
        </p>

        <fieldset disabled={!isAdmin} className="mt-4 space-y-4 disabled:opacity-60">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              value={roleAddressInput}
              onChange={(e) => {
                setRoleAddressInput(e.target.value);
                setRoleTx({ status: "idle" });
              }}
              placeholder="Wallet address (0x...)"
              aria-label="Wallet address for role management"
              className="w-full flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
            />
            <button
              type="button"
              onClick={() => void handleCheckRoles()}
              disabled={!isAdmin || checkingRoles || isRoleBusy}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {checkingRoles ? "Checking..." : "Check Roles"}
            </button>
          </div>

          {checkedMatchesCurrent && checkedRoles && (
            <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
              <span className="break-all font-mono text-xs text-slate-700">
                {checkedRoles.address}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {checkedRoles.roles.isAdmin && (
                  <span className="rounded-full border border-purple-200 bg-purple-100 px-2.5 py-0.5 text-xs font-semibold text-purple-800">
                    Admin
                  </span>
                )}
                {checkedRoles.roles.isManufacturer && (
                  <span className="rounded-full border border-emerald-200 bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                    Manufacturer
                  </span>
                )}
                {checkedRoles.roles.isDistributor && (
                  <span className="rounded-full border border-sky-200 bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-800">
                    Distributor
                  </span>
                )}
                {checkedRoles.roles.isPharmacy && (
                  <span className="rounded-full border border-teal-200 bg-teal-100 px-2.5 py-0.5 text-xs font-semibold text-teal-800">
                    Pharmacy
                  </span>
                )}
                {!checkedRoles.roles.isAdmin &&
                  !checkedRoles.roles.isManufacturer &&
                  !checkedRoles.roles.isDistributor &&
                  !checkedRoles.roles.isPharmacy && (
                    <span className="rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                      No roles
                    </span>
                  )}
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            {MANAGED_ROLES.map((cfg) => {
              const currentFlag =
                checkedMatchesCurrent && checkedRoles
                  ? checkedRoles.roles[cfg.flagKey]
                  : null;
              return (
                <div
                  key={cfg.role}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {cfg.role}
                    </span>
                    {currentFlag !== null && (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                          currentFlag
                            ? "border-emerald-200 bg-emerald-100 text-emerald-800"
                            : "border-slate-300 bg-white text-slate-600"
                        }`}
                      >
                        {currentFlag ? "Approved" : "Not Approved"}
                      </span>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleRoleMutation(cfg, "approve")}
                      disabled={
                        !isAdmin || isRoleBusy || currentFlag === true
                      }
                      className="flex-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRoleMutation(cfg, "remove")}
                      disabled={
                        !isAdmin || isRoleBusy || currentFlag === false
                      }
                      className="flex-1 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-800 transition-colors hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <TxFeedbackBanner tx={roleTx} />
        </fieldset>

        {/* Recent Role Changes from RoleUpdated Events */}
        <div className="mt-6 border-t border-slate-200 pt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Recent Role Changes
            </h3>
            <button
              type="button"
              onClick={() => void loadRecentRoleEvents()}
              disabled={loadingRoleEvents}
              className="text-xs font-medium text-slate-600 underline hover:text-slate-900 disabled:opacity-50"
            >
              {loadingRoleEvents ? "Refreshing..." : "Refresh"}
            </button>
          </div>

          {roleEventsError ? (
            <p className="mt-2 text-xs text-slate-500">{roleEventsError}</p>
          ) : loadingRoleEvents && recentRoleChanges.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">
              Loading RoleUpdated events from Fuji...
            </p>
          ) : recentRoleChanges.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">
              No recent RoleUpdated events found in the latest blocks.
            </p>
          ) : (
            <ul className="mt-2.5 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50">
              {recentRoleChanges.map((ev) => (
                <li
                  key={`${ev.txHash}-${ev.logIndex}`}
                  className="flex flex-col justify-between gap-2 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                        ev.enabled
                          ? "border-emerald-200 bg-emerald-100 text-emerald-800"
                          : "border-red-200 bg-red-100 text-red-800"
                      }`}
                    >
                      {ev.enabled ? "Approved" : "Removed"}
                    </span>
                    <span className="font-semibold text-slate-800">
                      {ev.role}
                    </span>
                    <span className="font-mono text-slate-700">
                      {shortenAddress(ev.account)}
                    </span>
                    <span className="text-slate-500">
                      by {shortenAddress(ev.actor)}
                    </span>
                  </div>
                  <a
                    href={`${FUJI_EXPLORER_URL}/tx/${ev.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 font-mono text-emerald-700 underline hover:text-emerald-900"
                  >
                    Block #{ev.blockNumber} ↗
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
