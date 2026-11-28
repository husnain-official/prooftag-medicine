"use client";

import { FormEvent, useCallback, useState } from "react";
import { QrScannerBox } from "@/components/QrScannerBox";
import {
  CUSTODY_STATUS_LABELS,
  CustodyStatus,
  decodeContractError,
  DecodedProductMetadata,
  extractProductId,
  fetchProduct,
  formatRegistryTimestamp,
  getCustodyStatusBadge,
  getOverallStatusBadge,
  getRecallStatusBadge,
  getRegistryStatusBadge,
  getRiskStatusBadge,
  getWriteContract,
  parseMetadataURI,
  ProductRecord,
  RecallStatus,
  RegistryStatus,
  RiskStatus,
  validateProductId,
} from "@/lib/registry";
import { FUJI_EXPLORER_URL, shortenAddress } from "@/lib/wallet";

export type CustodyRoleMode = "manufacturer" | "distributor" | "pharmacy";

interface CustodyWorkspaceProps {
  mode: CustodyRoleMode;
  connectedAddress: string | null;
  disabled?: boolean;
  title?: string;
  subtitle?: string;
}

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

type TxState =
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

interface TransitionEval {
  allowedTargets: CustodyStatus[];
  blockedReason: string | null;
  safetyWarning: {
    severity: "red" | "amber";
    title: string;
    body: string;
  } | null;
  disableActionsForSafety: boolean;
}

function evaluateRoleTransitions(
  mode: CustodyRoleMode,
  product: ProductRecord,
  connectedAddress: string | null
): TransitionEval {
  const stage = product.custodyStatus;
  const stageLabel = CUSTODY_STATUS_LABELS[stage] ?? "Unknown";

  const isDiverted = stage === CustodyStatus.FlaggedDiverted;
  const isRecalled = product.recallStatus === RecallStatus.Recalled;
  const isRevoked = product.registryStatus === RegistryStatus.Revoked;
  const isFlagged = product.riskStatus === RiskStatus.Flagged;

  if (mode === "manufacturer") {
    const isOwner =
      Boolean(connectedAddress) &&
      product.manufacturer.toLowerCase() === connectedAddress!.toLowerCase();

    if (!isOwner) {
      return {
        allowedTargets: [],
        blockedReason: `Only the manufacturer that registered this product (${shortenAddress(product.manufacturer)}) can move it out of Manufactured.`,
        safetyWarning: null,
        disableActionsForSafety: false,
      };
    }

    if (stage === CustodyStatus.Manufactured) {
      return {
        allowedTargets: [CustodyStatus.InWarehouse, CustodyStatus.InTransit],
        blockedReason: null,
        safetyWarning: null,
        disableActionsForSafety: false,
      };
    }

    return {
      allowedTargets: [],
      blockedReason: isDiverted
        ? "This product is marked Flagged/Diverted. Only the Admin can move a product out of Flagged/Diverted."
        : `Product is currently at ${stageLabel}. A manufacturer can only move products out of Manufactured.`,
      safetyWarning: null,
      disableActionsForSafety: false,
    };
  }

  if (mode === "distributor") {
    if (stage === CustodyStatus.InWarehouse) {
      return {
        allowedTargets: [CustodyStatus.InTransit, CustodyStatus.AtPharmacy],
        blockedReason: null,
        safetyWarning: null,
        disableActionsForSafety: false,
      };
    }
    if (stage === CustodyStatus.InTransit) {
      return {
        allowedTargets: [CustodyStatus.AtPharmacy, CustodyStatus.InWarehouse],
        blockedReason: null,
        safetyWarning: null,
        disableActionsForSafety: false,
      };
    }

    const reasonByStage: Record<CustodyStatus, string> = {
      [CustodyStatus.Manufactured]:
        "Only the manufacturer can move a product out of Manufactured.",
      [CustodyStatus.InWarehouse]: "",
      [CustodyStatus.InTransit]: "",
      [CustodyStatus.AtPharmacy]:
        "This product is already At Pharmacy. Only an approved Pharmacy or Admin can mark it Dispensed.",
      [CustodyStatus.Dispensed]:
        "This product has already been Dispensed. No distributor transitions are allowed.",
      [CustodyStatus.FlaggedDiverted]:
        "This product is marked Flagged/Diverted. Only the Admin can move a product out of Flagged/Diverted.",
    };

    return {
      allowedTargets: [],
      blockedReason: reasonByStage[stage],
      safetyWarning: null,
      disableActionsForSafety: false,
    };
  }

  // Pharmacy mode
  let safetyWarning: TransitionEval["safetyWarning"] = null;
  let disableActionsForSafety = false;

  if (isDiverted || isRecalled || isRevoked) {
    const reasons = [
      isRecalled ? "Recalled" : null,
      isDiverted ? "Flagged/Diverted" : null,
      isRevoked ? "Revoked" : null,
    ].filter(Boolean);
    safetyWarning = {
      severity: "red",
      title: `DO NOT DISPENSE — Product marked ${reasons.join(" & ")}`,
      body: "This medicine has a critical safety or diversion alert on-chain. Do not dispense it to a patient; quarantine the pack and escalate to the regulator or admin.",
    };
    disableActionsForSafety = true;
  } else if (isFlagged) {
    safetyWarning = {
      severity: "amber",
      title: "CAUTION — Product is Flagged for Review",
      body: "This product has an active Flagged risk status. Dispensing is blocked in the pharmacy portal until reviewed and cleared by the Admin.",
    };
    disableActionsForSafety = true;
  }

  if (stage === CustodyStatus.AtPharmacy) {
    return {
      allowedTargets: [CustodyStatus.Dispensed],
      blockedReason: null,
      safetyWarning,
      disableActionsForSafety,
    };
  }

  const pharmacyReasonByStage: Record<CustodyStatus, string> = {
    [CustodyStatus.Manufactured]:
      "Only the manufacturer can move a product out of Manufactured. It must reach At Pharmacy before dispensing.",
    [CustodyStatus.InWarehouse]:
      "Product is still In Warehouse. A Distributor must advance it to At Pharmacy before a pharmacy can dispense it.",
    [CustodyStatus.InTransit]:
      "Product is currently In Transit. A Distributor must mark it At Pharmacy before a pharmacy can dispense it.",
    [CustodyStatus.AtPharmacy]: "",
    [CustodyStatus.Dispensed]:
      "This product has already been marked Dispensed.",
    [CustodyStatus.FlaggedDiverted]:
      "This product is marked Flagged/Diverted. Only the Admin can move a product out of Flagged/Diverted.",
  };

  return {
    allowedTargets: [],
    blockedReason: pharmacyReasonByStage[stage],
    safetyWarning,
    disableActionsForSafety,
  };
}

export function CustodyWorkspace({
  mode,
  connectedAddress,
  disabled = false,
  title = "Update Custody Stage",
  subtitle = "Look up a product by ID or QR scan to view its on-chain statuses and advance custody.",
}: CustodyWorkspaceProps) {
  const [inputId, setInputId] = useState("");
  const [lookup, setLookup] = useState<LookupState>({ status: "idle" });
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [txState, setTxState] = useState<TxState>({ status: "idle" });

  const runLookup = useCallback(async (rawId: string) => {
    const cleanId = extractProductId(rawId);
    if (!cleanId) return;

    setInputId(cleanId);
    const validationError = validateProductId(cleanId);
    if (validationError) {
      setLookup({
        status: "error",
        queryId: cleanId.slice(0, 64),
        message: validationError,
      });
      return;
    }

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

  const handleScanSuccess = useCallback(
    (extracted: string) => {
      setTxState({ status: "idle" });
      void runLookup(extracted);
    },
    [runLookup]
  );

  const handleCloseScanner = useCallback(() => {
    setScannerOpen(false);
  }, []);

  const handleScannerError = useCallback((message: string) => {
    setScannerError(message);
  }, []);

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    setTxState({ status: "idle" });
    void runLookup(inputId);
  }

  async function handleCustodyTransition(targetStage: CustodyStatus) {
    if (disabled || lookup.status !== "found") return;
    const targetId = lookup.product.productId;
    const targetLabel = CUSTODY_STATUS_LABELS[targetStage];
    const actionLabel = `Move Custody → ${targetLabel}`;
    let submittedHash: string | undefined;

    try {
      setTxState({ status: "signing", actionLabel });
      const { contract } = await getWriteContract();
      const tx = await contract.updateCustodyStatus(targetId, targetStage, 0);
      submittedHash = tx.hash;

      setTxState({ status: "mining", actionLabel, txHash: tx.hash });
      const receipt = await tx.wait();

      setTxState({
        status: "confirmed",
        actionLabel,
        txHash: receipt?.hash || tx.hash,
        blockNumber: receipt?.blockNumber,
      });

      await runLookup(targetId);
    } catch (err) {
      setTxState({
        status: "error",
        actionLabel,
        message: decodeContractError(err),
        txHash: submittedHash,
      });
    }
  }

  const isBusy = txState.status === "signing" || txState.status === "mining";
  const foundProduct = lookup.status === "found" ? lookup.product : null;
  const overallBadge =
    lookup.status === "found"
      ? getOverallStatusBadge(true, lookup.product)
      : lookup.status === "not_found"
        ? getOverallStatusBadge(false, null)
        : null;

  const evaluation = foundProduct
    ? evaluateRoleTransitions(mode, foundProduct, connectedAddress)
    : null;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      <p className="mt-1 text-xs text-slate-500 sm:text-sm">{subtitle}</p>

      <fieldset disabled={disabled} className="mt-4 space-y-5 disabled:opacity-60">
        <form onSubmit={handleFormSubmit} className="flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={inputId}
            onChange={(e) => setInputId(e.target.value)}
            placeholder="Enter Product ID or paste verify URL"
            aria-label="Product ID"
            className="w-full flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={disabled || !inputId.trim() || lookup.status === "loading"}
              className="flex-1 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300 sm:flex-none"
            >
              {lookup.status === "loading" ? "Looking up..." : "Look up"}
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setScannerError(null);
                setScannerOpen((prev) => !prev);
              }}
              className={`flex-1 rounded-lg border px-4 py-2.5 text-sm font-semibold transition-colors sm:flex-none ${
                scannerOpen
                  ? "border-red-300 bg-red-50 text-red-700 hover:bg-red-100"
                  : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
              }`}
            >
              {scannerOpen ? "Cancel Scan" : "Scan QR"}
            </button>
          </div>
        </form>

        {scannerError && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {scannerError}
          </div>
        )}

        <QrScannerBox
          open={scannerOpen}
          elementId={`prooftag-qr-reader-${mode}`}
          onScanSuccess={handleScanSuccess}
          onClose={handleCloseScanner}
          onError={handleScannerError}
        />

        {lookup.status === "error" && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
            {lookup.message}
          </div>
        )}

        {lookup.status === "not_found" && overallBadge && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-300 bg-slate-50 p-4 text-sm">
            <div>
              <p className="font-semibold text-slate-900">Product not found</p>
              <p className="mt-0.5 break-all font-mono text-xs text-slate-600">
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

        {lookup.status === "found" && foundProduct && overallBadge && evaluation && (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
            {evaluation.safetyWarning && (
              <div
                role="alert"
                className={`rounded-xl border-2 p-4 ${
                  evaluation.safetyWarning.severity === "red"
                    ? "border-red-600 bg-red-600 text-white"
                    : "border-amber-500 bg-amber-100 text-amber-950"
                }`}
              >
                <p className="text-sm font-bold uppercase tracking-wide">
                  {evaluation.safetyWarning.title}
                </p>
                <p
                  className={`mt-1 text-xs sm:text-sm ${
                    evaluation.safetyWarning.severity === "red"
                      ? "text-red-50"
                      : "text-amber-900"
                  }`}
                >
                  {evaluation.safetyWarning.body}
                </p>
              </div>
            )}

            {/* Header Summary */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Product ID
                </p>
                <p className="mt-0.5 break-all font-mono text-sm font-semibold text-slate-900 sm:text-base">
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
                className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${overallBadge.className}`}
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

            {/* Role Custody Transition Actions */}
            <div className="space-y-2 border-t border-slate-200 pt-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Available Custody Actions
              </p>

              {evaluation.blockedReason ? (
                <p className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-700 sm:text-sm">
                  {evaluation.blockedReason}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2.5">
                  {evaluation.allowedTargets.map((targetStage) => (
                    <button
                      key={targetStage}
                      type="button"
                      disabled={
                        disabled || isBusy || evaluation.disableActionsForSafety
                      }
                      onClick={() => void handleCustodyTransition(targetStage)}
                      className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 sm:text-sm"
                    >
                      Mark {CUSTODY_STATUS_LABELS[targetStage]}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Transaction Feedback */}
        {txState.status === "signing" && (
          <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
            Waiting for wallet signature ({txState.actionLabel})...
          </div>
        )}

        {txState.status === "mining" && (
          <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
            <p className="font-medium">
              {txState.actionLabel} submitted — waiting for Fuji confirmation...
            </p>
            <a
              href={`${FUJI_EXPLORER_URL}/tx/${txState.txHash}`}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-block break-all font-mono text-xs underline"
            >
              {txState.txHash}
            </a>
          </div>
        )}

        {txState.status === "confirmed" && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <p className="font-semibold">
              {txState.actionLabel} confirmed on Avalanche Fuji
              {txState.blockNumber !== undefined
                ? ` (Block #${txState.blockNumber})`
                : ""}
            </p>
            <a
              href={`${FUJI_EXPLORER_URL}/tx/${txState.txHash}`}
              target="_blank"
              rel="noreferrer"
              className="mt-1.5 inline-block break-all font-mono text-xs font-medium text-emerald-800 underline hover:text-emerald-950"
            >
              View transaction on Fuji Explorer →
            </a>
          </div>
        )}

        {txState.status === "error" && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
            <p className="font-semibold">{txState.actionLabel} failed</p>
            <p className="mt-1">{txState.message}</p>
            {txState.txHash && (
              <a
                href={`${FUJI_EXPLORER_URL}/tx/${txState.txHash}`}
                target="_blank"
                rel="noreferrer"
                className="mt-1.5 inline-block break-all font-mono text-xs underline"
              >
                View failed tx on Fuji Explorer →
              </a>
            )}
          </div>
        )}
      </fieldset>
    </section>
  );
}
