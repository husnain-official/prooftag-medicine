"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { getAddress, isAddress } from "ethers";
import { WalletGuardBanner } from "@/components/WalletGuardBanner";
import {
  CUSTODY_STATUS_LABELS,
  CustodyStatus,
  decodeContractError,
  DecodedProductMetadata,
  fetchProduct,
  formatRegistryTimestamp,
  getContractAdmin,
  getCustodyStatusBadge,
  getOverallStatusBadge,
  getRecallStatusBadge,
  getRegistryStatusBadge,
  getRiskStatusBadge,
  getWriteContract,
  isManufacturerApproved,
  parseMetadataURI,
  ProductRecord,
  RecallStatus,
  RegistryStatus,
  RiskStatus,
} from "@/lib/registry";
import { useFujiWallet } from "@/lib/useFujiWallet";
import { FUJI_EXPLORER_URL, shortenAddress } from "@/lib/wallet";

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

type ActionTxState =
  | { status: "idle" }
  | { status: "signing"; actionLabel: string }
  | { status: "mining"; actionLabel: string; txHash: string }
  | {
      status: "confirmed";
      actionLabel: string;
      txHash: string;
      blockNumber?: number;
    }
  | {
      status: "error";
      actionLabel: string;
      message: string;
      txHash?: string;
    };

export default function AdminPage() {
  const [contractAdmin, setContractAdmin] = useState<string | null>(null);
  const [checkingAdmin, setCheckingAdmin] = useState(true);
  const [adminReadError, setAdminReadError] = useState<string | null>(null);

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

  // Manufacturer management state
  const [manufacturerInput, setManufacturerInput] = useState("");
  const [checkingMfg, setCheckingMfg] = useState(false);
  const [checkedMfg, setCheckedMfg] = useState<{
    address: string;
    approved: boolean;
  } | null>(null);
  const [mfgTx, setMfgTx] = useState<ActionTxState>({ status: "idle" });

  const handleAccountChange = useCallback(() => {
    setStatusTx({ status: "idle" });
    setMfgTx({ status: "idle" });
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

  useEffect(() => {
    void loadContractAdmin();
  }, [loadContractAdmin]);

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

  async function runStatusAction(
    actionLabel: string,
    callFn: (
      contract: Awaited<ReturnType<typeof getWriteContract>>["contract"],
      id: string
    ) => Promise<{ hash: string; wait: () => Promise<{ hash?: string; blockNumber?: number } | null> }>
  ) {
    if (!isAdmin || lookup.status !== "found") return;
    const targetId = lookup.product.productId;
    let submittedHash: string | undefined;

    try {
      setStatusTx({ status: "signing", actionLabel });
      const { contract } = await getWriteContract();
      const tx = await callFn(contract, targetId);
      submittedHash = tx.hash;

      setStatusTx({ status: "mining", actionLabel, txHash: tx.hash });
      const receipt = await tx.wait();

      setStatusTx({
        status: "confirmed",
        actionLabel,
        txHash: receipt?.hash || tx.hash,
        blockNumber: receipt?.blockNumber,
      });

      await fetchAndSetProduct(targetId);
    } catch (err) {
      setStatusTx({
        status: "error",
        actionLabel,
        message: decodeContractError(err),
        txHash: submittedHash,
      });
    }
  }

  // ── Manufacturer Management ────────────────────────────────────────────────

  function parseValidatedManufacturer(): string | null {
    const trimmed = manufacturerInput.trim();
    if (!trimmed || !isAddress(trimmed)) {
      return null;
    }
    return getAddress(trimmed);
  }

  async function handleCheckManufacturer() {
    if (!isAdmin) return;
    setMfgTx({ status: "idle" });

    const addr = parseValidatedManufacturer();
    if (!addr) {
      setMfgTx({
        status: "error",
        actionLabel: "Check status",
        message: "Enter a valid EVM wallet address (0x...).",
      });
      return;
    }

    setCheckingMfg(true);
    try {
      const approved = await isManufacturerApproved(addr);
      setCheckedMfg({ address: addr, approved });
    } catch (err) {
      setMfgTx({
        status: "error",
        actionLabel: "Check status",
        message: decodeContractError(err),
      });
    } finally {
      setCheckingMfg(false);
    }
  }

  async function handleManufacturerTx(mode: "approve" | "remove") {
    if (!isAdmin) return;
    const actionLabel =
      mode === "approve" ? "Approve Manufacturer" : "Remove Manufacturer";

    const addr = parseValidatedManufacturer();
    if (!addr) {
      setMfgTx({
        status: "error",
        actionLabel,
        message: "Enter a valid EVM wallet address (0x...).",
      });
      return;
    }

    let submittedHash: string | undefined;

    try {
      setMfgTx({ status: "signing", actionLabel });
      const { contract } = await getWriteContract();
      const tx =
        mode === "approve"
          ? await contract.approveManufacturer(addr)
          : await contract.removeManufacturer(addr);
      submittedHash = tx.hash;

      setMfgTx({ status: "mining", actionLabel, txHash: tx.hash });
      const receipt = await tx.wait();

      setMfgTx({
        status: "confirmed",
        actionLabel,
        txHash: receipt?.hash || tx.hash,
        blockNumber: receipt?.blockNumber,
      });

      const approved = await isManufacturerApproved(addr);
      setCheckedMfg({ address: addr, approved });
    } catch (err) {
      setMfgTx({
        status: "error",
        actionLabel,
        message: decodeContractError(err),
        txHash: submittedHash,
      });
    }
  }

  const foundProduct = lookup.status === "found" ? lookup.product : null;
  const isRevoked = foundProduct?.registryStatus === RegistryStatus.Revoked;
  const isStatusBusy =
    statusTx.status === "signing" || statusTx.status === "mining";
  const isMfgBusy = mfgTx.status === "signing" || mfgTx.status === "mining";

  const overallBadge =
    lookup.status === "found"
      ? getOverallStatusBadge(true, lookup.product)
      : lookup.status === "not_found"
        ? getOverallStatusBadge(false, null)
        : null;

  const validatedMfgPreview = parseValidatedManufacturer();
  const checkedMatchesCurrent =
    Boolean(validatedMfgPreview) &&
    Boolean(checkedMfg) &&
    checkedMfg!.address.toLowerCase() === validatedMfgPreview!.toLowerCase();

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

      {/* Product Lookup & Status Updates */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">
          Product Status Management
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Look up a registered Product ID to Flag, Clear, Mark Recalled, Mark
          Under Investigation, or Revoke it on-chain.
        </p>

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
                      void runStatusAction("Flag", (c, id) =>
                        c.updateRiskStatus(id, RiskStatus.Flagged, 0)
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
                      void runStatusAction("Clear flag", (c, id) =>
                        c.updateRiskStatus(id, RiskStatus.Cleared, 0)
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
                      void runStatusAction("Mark Recalled", (c, id) =>
                        c.updateRecallStatus(id, RecallStatus.Recalled, 0)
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
                        (c, id) =>
                          c.updateRecallStatus(
                            id,
                            RecallStatus.UnderInvestigation,
                            0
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
                      void runStatusAction("Clear Recall Status", (c, id) =>
                        c.updateRecallStatus(id, RecallStatus.None, 0)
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
                      void runStatusAction("Revoke", (c, id) =>
                        c.updateRegistryStatus(id, RegistryStatus.Revoked, 0)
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
                          void runStatusAction(`Custody → ${label}`, (c, id) =>
                            c.updateCustodyStatus(id, targetStage, 0)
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
          <div ref={statusTxRef}>
            <TxFeedbackBanner tx={statusTx} />
          </div>
        </fieldset>
      </section>

      {/* Manufacturer Management Section */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">
          Manufacturer Authorization
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Inspect approval status via{" "}
          <code className="rounded bg-slate-100 px-1 py-0.5">
            isApprovedManufacturer
          </code>{" "}
          and approve or remove manufacturer wallets.
        </p>

        <fieldset disabled={!isAdmin} className="mt-4 space-y-4 disabled:opacity-60">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              value={manufacturerInput}
              onChange={(e) => {
                setManufacturerInput(e.target.value);
                setMfgTx({ status: "idle" });
              }}
              placeholder="Manufacturer wallet address (0x...)"
              aria-label="Manufacturer wallet address"
              className="w-full flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
            />
            <button
              type="button"
              onClick={() => void handleCheckManufacturer()}
              disabled={!isAdmin || checkingMfg || isMfgBusy}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {checkingMfg ? "Checking..." : "Check Status"}
            </button>
          </div>

          {checkedMatchesCurrent && checkedMfg && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
              <span className="break-all font-mono text-xs text-slate-700">
                {checkedMfg.address}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                  checkedMfg.approved
                    ? "border-emerald-200 bg-emerald-100 text-emerald-800"
                    : "border-slate-300 bg-slate-100 text-slate-700"
                }`}
              >
                {checkedMfg.approved ? "Approved" : "Not Approved"}
              </span>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void handleManufacturerTx("approve")}
              disabled={
                !isAdmin ||
                isMfgBusy ||
                (checkedMatchesCurrent && checkedMfg?.approved === true)
              }
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              Approve Manufacturer
            </button>
            <button
              type="button"
              onClick={() => void handleManufacturerTx("remove")}
              disabled={
                !isAdmin ||
                isMfgBusy ||
                (checkedMatchesCurrent && checkedMfg?.approved === false)
              }
              className="rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm font-semibold text-red-800 transition-colors hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Remove Manufacturer
            </button>
          </div>

          <TxFeedbackBanner tx={mfgTx} />
        </fieldset>
      </section>
    </div>
  );
}

function TxFeedbackBanner({ tx }: { tx: ActionTxState }) {
  if (tx.status === "idle") return null;

  if (tx.status === "signing") {
    return (
      <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        Waiting for wallet signature ({tx.actionLabel})...
      </div>
    );
  }

  if (tx.status === "mining") {
    return (
      <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        <p className="font-medium">
          {tx.actionLabel} submitted — waiting for Fuji confirmation...
        </p>
        <a
          href={`${FUJI_EXPLORER_URL}/tx/${tx.txHash}`}
          target="_blank"
          rel="noreferrer"
          className="mt-1 inline-block break-all font-mono text-xs underline"
        >
          {tx.txHash}
        </a>
      </div>
    );
  }

  if (tx.status === "confirmed") {
    return (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
        <p className="font-semibold">
          {tx.actionLabel} confirmed on Avalanche Fuji
          {tx.blockNumber !== undefined ? ` (Block #${tx.blockNumber})` : ""}
        </p>
        <a
          href={`${FUJI_EXPLORER_URL}/tx/${tx.txHash}`}
          target="_blank"
          rel="noreferrer"
          className="mt-1.5 inline-block break-all font-mono text-xs font-medium text-emerald-800 underline hover:text-emerald-950"
        >
          View transaction on Fuji Explorer →
        </a>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
      <p className="font-semibold">{tx.actionLabel} failed</p>
      <p className="mt-1">{tx.message}</p>
      {tx.txHash && (
        <a
          href={`${FUJI_EXPLORER_URL}/tx/${tx.txHash}`}
          target="_blank"
          rel="noreferrer"
          className="mt-1.5 inline-block break-all font-mono text-xs underline"
        >
          View failed tx on Fuji Explorer →
        </a>
      )}
    </div>
  );
}
