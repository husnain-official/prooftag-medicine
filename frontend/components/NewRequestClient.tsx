"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { WalletGuardBanner } from "@/components/WalletGuardBanner";
import {
  decodeContractError,
  getWriteContract,
  MAX_METADATA_URI_LENGTH,
  MAX_PRODUCT_ID_LENGTH,
  validateProductId,
} from "@/lib/registry";
import {
  encodeRequestMetadataURI,
  extractCreatedRequestId,
  REQUEST_TYPE_LABELS,
  RequestType,
} from "@/lib/requests";
import { useRole } from "@/lib/useRole";
import { FUJI_EXPLORER_URL, shortenAddress } from "@/lib/wallet";

type SubmitState =
  | { status: "idle" }
  | { status: "signing" }
  | { status: "mining"; txHash: string }
  | {
      status: "confirmed";
      txHash: string;
      blockNumber?: number;
      requestId: number | null;
    }
  | { status: "error"; message: string; txHash?: string };

const TYPE_DESCRIPTIONS: Record<RequestType, string> = {
  [RequestType.StatusChange]:
    "Propose a Risk, Recall, or Registry status update for an existing product.",
  [RequestType.CustodyUpdate]:
    "Request an admin custody stage update or correction.",
  [RequestType.DiversionReport]:
    "Report suspected supply-chain diversion, unauthorized retail sale, or counterfeit risk.",
  [RequestType.GeneralComplaint]:
    "Submit a general quality, packaging, or safety observation.",
  [RequestType.ManufacturerApproval]:
    "Request onboarding approval as an authorized manufacturer or importer.",
  [RequestType.EmergencyRecall]:
    "Escalate an urgent safety recall request for immediate admin action.",
};

export function NewRequestClient() {
  const searchParams = useSearchParams();
  const initialIdParam = searchParams.get("id")?.trim() || "";
  const initialTypeParam = searchParams.get("type")?.trim() || "";

  const {
    address,
    role,
    isAdmin,
    isManufacturer,
    isDistributor,
    isPharmacy,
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

  const hasStaffRole =
    isAdmin || isManufacturer || isDistributor || isPharmacy;

  const allowedTypes = useMemo<RequestType[]>(() => {
    const types: RequestType[] = [
      RequestType.DiversionReport,
      RequestType.GeneralComplaint,
      RequestType.ManufacturerApproval,
    ];
    if (hasStaffRole) {
      types.push(RequestType.StatusChange, RequestType.CustodyUpdate);
    }
    if (isAdmin || isManufacturer) {
      types.push(RequestType.EmergencyRecall);
    }
    return types;
  }, [hasStaffRole, isAdmin, isManufacturer]);

  const [requestType, setRequestType] = useState<RequestType>(() => {
    if (initialTypeParam.toLowerCase() === "diversionreport") {
      return RequestType.DiversionReport;
    }
    return RequestType.DiversionReport;
  });
  const [productId, setProductId] = useState(initialIdParam);
  const [requestedChange, setRequestedChange] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [locationHint, setLocationHint] = useState("");
  const [evidenceUrls, setEvidenceUrls] = useState<string[]>([""]);
  const [contact, setContact] = useState("");
  const [submitState, setSubmitState] = useState<SubmitState>({ status: "idle" });

  // Sync URL query params and ensure selected type stays within wallet's allowed types
  useEffect(() => {
    if (initialIdParam) {
      setProductId(initialIdParam);
    }
    if (initialTypeParam.toLowerCase() === "diversionreport") {
      setRequestType(RequestType.DiversionReport);
    }
  }, [initialIdParam, initialTypeParam]);

  useEffect(() => {
    if (!allowedTypes.includes(requestType)) {
      setRequestType(RequestType.DiversionReport);
    }
  }, [allowedTypes, requestType]);

  const isProductIdRequired =
    requestType === RequestType.DiversionReport ||
    requestType === RequestType.StatusChange ||
    requestType === RequestType.CustodyUpdate ||
    requestType === RequestType.EmergencyRecall;

  const isStatusChange = requestType === RequestType.StatusChange;

  function handleAddEvidenceRow() {
    setEvidenceUrls((prev) => [...prev, ""]);
  }

  function handleRemoveEvidenceRow(index: number) {
    setEvidenceUrls((prev) =>
      prev.length <= 1 ? [""] : prev.filter((_, idx) => idx !== index)
    );
  }

  function handleEvidenceChange(index: number, value: string) {
    setEvidenceUrls((prev) =>
      prev.map((item, idx) => (idx === index ? value : item))
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!address || isWrongNetwork) return;

    const cleanProductId = productId.trim();
    if (isProductIdRequired || cleanProductId) {
      const idErr = validateProductId(cleanProductId);
      if (idErr) {
        setSubmitState({ status: "error", message: idErr });
        return;
      }
    }

    if (isStatusChange && !requestedChange.trim()) {
      setSubmitState({
        status: "error",
        message: "Specify what status change is being requested.",
      });
      return;
    }

    if (!title.trim() || !description.trim()) {
      setSubmitState({
        status: "error",
        message: "Title and description are required.",
      });
      return;
    }

    const metadataURI = encodeRequestMetadataURI({
      title,
      description,
      evidence: evidenceUrls,
      locationHint,
      contact,
      requestedChange: isStatusChange ? requestedChange : undefined,
    });

    if (metadataURI.length > MAX_METADATA_URI_LENGTH) {
      setSubmitState({
        status: "error",
        message: `Encoded request metadata exceeds the ${MAX_METADATA_URI_LENGTH}-byte on-chain limit. Shorten the description or evidence URLs.`,
      });
      return;
    }

    let submittedHash: string | undefined;

    try {
      setSubmitState({ status: "signing" });
      const { contract } = await getWriteContract();
      const tx = await contract.createRequest(
        requestType,
        cleanProductId,
        metadataURI
      );
      submittedHash = tx.hash;

      setSubmitState({ status: "mining", txHash: tx.hash });
      const receipt = await tx.wait();
      const createdId = extractCreatedRequestId(receipt);

      setSubmitState({
        status: "confirmed",
        txHash: receipt?.hash || tx.hash,
        blockNumber: receipt?.blockNumber,
        requestId: createdId,
      });
    } catch (err) {
      setSubmitState({
        status: "error",
        message: decodeContractError(err),
        txHash: submittedHash,
      });
    }
  }

  const isBusy =
    submitState.status === "signing" || submitState.status === "mining";
  const formDisabled = !address || isWrongNetwork || roleLoading || isBusy;

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">
              Submit Request / Report
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Create a transparent, auditable request on Avalanche Fuji. Requests
              are proposals — only Admin can modify product records.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {address ? (
              <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs font-medium text-slate-800">
                {shortenAddress(address)} ·{" "}
                {role === "Public" ? "No role" : role}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => void connect()}
                disabled={connecting || walletInstalled === false}
                className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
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

        {!address && walletInstalled !== false && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Connect any wallet on Avalanche Fuji to submit a report or request.
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <form onSubmit={handleSubmit} className="space-y-4">
          <fieldset
            disabled={formDisabled}
            className="space-y-4 disabled:opacity-60"
          >
            <div>
              <label
                htmlFor="requestType"
                className="block text-sm font-medium text-slate-700"
              >
                Request Type <span className="text-red-600">*</span>
              </label>
              <select
                id="requestType"
                value={requestType}
                onChange={(e) => setRequestType(Number(e.target.value) as RequestType)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
              >
                {allowedTypes.map((typeVal) => (
                  <option key={typeVal} value={typeVal}>
                    {REQUEST_TYPE_LABELS[typeVal]}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-slate-500">
                {TYPE_DESCRIPTIONS[requestType]}
              </p>
            </div>

            <div>
              <label
                htmlFor="productId"
                className="block text-sm font-medium text-slate-700"
              >
                Product ID{" "}
                {isProductIdRequired ? (
                  <span className="text-red-600">*</span>
                ) : (
                  <span className="text-xs font-normal text-slate-500">
                    (Optional)
                  </span>
                )}
              </label>
              <input
                id="productId"
                type="text"
                required={isProductIdRequired}
                maxLength={MAX_PRODUCT_ID_LENGTH}
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                placeholder="e.g. DEMO-AMOX-500-001"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
              />
            </div>

            {isStatusChange && (
              <div>
                <label
                  htmlFor="requestedChange"
                  className="block text-sm font-medium text-slate-700"
                >
                  Requested Status Change{" "}
                  <span className="text-red-600">*</span>
                </label>
                <input
                  id="requestedChange"
                  type="text"
                  required
                  value={requestedChange}
                  onChange={(e) => setRequestedChange(e.target.value)}
                  placeholder="e.g. Mark as Recalled / Flag for review"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="title"
                className="block text-sm font-medium text-slate-700"
              >
                Title <span className="text-red-600">*</span>
              </label>
              <input
                id="title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Short summary of the report or request"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label
                htmlFor="description"
                className="block text-sm font-medium text-slate-700"
              >
                Description <span className="text-red-600">*</span>
              </label>
              <textarea
                id="description"
                required
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what you observed, batch details, or the justification for this request..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="locationHint"
                  className="block text-sm font-medium text-slate-700"
                >
                  Location Hint{" "}
                  <span className="text-xs font-normal text-slate-500">
                    (Optional)
                  </span>
                </label>
                <input
                  id="locationHint"
                  type="text"
                  value={locationHint}
                  onChange={(e) => setLocationHint(e.target.value)}
                  placeholder="e.g. Lahore, Pakistan"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                />
              </div>

              <div>
                <label
                  htmlFor="contact"
                  className="block text-sm font-medium text-slate-700"
                >
                  Contact Info{" "}
                  <span className="text-xs font-normal text-slate-500">
                    (Optional)
                  </span>
                </label>
                <input
                  id="contact"
                  type="text"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="Optional work email or handle"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                />
                <p className="mt-1 text-xs text-slate-500">
                  Public on-chain metadata — never enter patient personal data.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="block text-sm font-medium text-slate-700">
                  Evidence URLs{" "}
                  <span className="text-xs font-normal text-slate-500">
                    (Optional)
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleAddEvidenceRow}
                  className="text-xs font-semibold text-emerald-700 underline hover:text-emerald-900"
                >
                  + Add Evidence Link
                </button>
              </div>

              <div className="space-y-2">
                {evidenceUrls.map((url, index) => (
                  <div key={index} className="flex gap-2">
                    <input
                      type="url"
                      value={url}
                      onChange={(e) =>
                        handleEvidenceChange(index, e.target.value)
                      }
                      placeholder="https://... or ipfs://..."
                      aria-label={`Evidence URL ${index + 1}`}
                      className="w-full flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveEvidenceRow(index)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={formDisabled}
              className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {submitState.status === "signing"
                ? "Confirm in Wallet..."
                : submitState.status === "mining"
                  ? "Submitting Request..."
                  : "Submit Request On-Chain"}
            </button>
          </fieldset>
        </form>

        {submitState.status === "signing" && (
          <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
            Waiting for wallet signature in MetaMask / Core...
          </div>
        )}

        {submitState.status === "mining" && (
          <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
            <p className="font-medium">
              Transaction submitted — waiting for Fuji confirmation...
            </p>
            <a
              href={`${FUJI_EXPLORER_URL}/tx/${submitState.txHash}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-block break-all font-mono text-xs underline"
            >
              {submitState.txHash}
            </a>
          </div>
        )}

        {submitState.status === "confirmed" && (
          <div className="mt-4 space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <p className="font-semibold">
              Request
              {submitState.requestId !== null
                ? ` #${submitState.requestId}`
                : ""}{" "}
              submitted on Avalanche Fuji
              {submitState.blockNumber !== undefined
                ? ` (Block #${submitState.blockNumber})`
                : ""}
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-1">
              {submitState.requestId !== null && (
                <Link
                  href={`/requests/${submitState.requestId}`}
                  className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  View Request #{submitState.requestId} →
                </Link>
              )}
              <Link
                href="/requests"
                className="text-xs font-semibold text-emerald-800 underline hover:text-emerald-950"
              >
                My Requests
              </Link>
              <a
                href={`${FUJI_EXPLORER_URL}/tx/${submitState.txHash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all font-mono text-xs underline"
              >
                View tx on Fuji Explorer ↗
              </a>
            </div>
          </div>
        )}

        {submitState.status === "error" && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
            <p className="font-semibold">Request submission failed</p>
            <p className="mt-1">{submitState.message}</p>
            {submitState.txHash && (
              <a
                href={`${FUJI_EXPLORER_URL}/tx/${submitState.txHash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-block break-all font-mono text-xs underline"
              >
                View failed tx on Fuji Explorer →
              </a>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
