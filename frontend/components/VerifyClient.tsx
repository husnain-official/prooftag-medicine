"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PRODUCT_REGISTRY_ADDRESS } from "@/lib/contract";
import {
  CustodyStatus,
  decodeContractError,
  DecodedProductMetadata,
  fetchProduct,
  formatRegistryTimestamp,
  getCustodyStatusBadge,
  getOverallStatusBadge,
  getRecallStatusBadge,
  getRegistryStatusBadge,
  getRiskStatusBadge,
  parseMetadataURI,
  ProductRecord,
  RecallStatus,
  RegistryStatus,
  RiskStatus,
  validateProductId,
} from "@/lib/registry";
import { FUJI_EXPLORER_URL } from "@/lib/wallet";

const QR_READER_ELEMENT_ID = "prooftag-qr-reader";

const EXACT_DISCLAIMER =
  "Registered means a valid on-chain record exists. It does not by itself prove the physical medicine is authentic or safe.";

type LookupState =
  | { status: "idle" }
  | { status: "loading"; queryId: string }
  | { status: "not_found"; queryId: string }
  | { status: "found"; queryId: string; product: ProductRecord; metadata: DecodedProductMetadata }
  | { status: "error"; queryId: string; message: string };

/** Extracts ?id=... from scanned URLs or returns a raw product ID string. */
function extractProductId(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed, "https://prooftag.local");
    const idParam = parsed.searchParams.get("id");
    if (idParam && idParam.trim()) {
      return idParam.trim();
    }
  } catch {
    // Not a URL — treat as a raw product ID.
  }

  return trimmed;
}

function formatCameraError(err: unknown): string {
  const name =
    typeof err === "object" && err !== null && "name" in err
      ? String((err as { name: unknown }).name)
      : "";
  const msg = err instanceof Error ? err.message : String(err || "");
  const combined = `${name} ${msg}`.toLowerCase();

  if (
    combined.includes("notallowed") ||
    combined.includes("permission") ||
    combined.includes("denied")
  ) {
    return "Camera permission was denied. Allow camera access in your browser settings or type the Product ID manually.";
  }
  if (
    combined.includes("notfound") ||
    combined.includes("no camera") ||
    combined.includes("requested device not found") ||
    combined.includes("overconstrained")
  ) {
    return "No compatible camera was found on this device. Enter the Product ID manually instead.";
  }
  if (combined.includes("notreadable") || combined.includes("trackstart")) {
    return "Camera is currently in use by another app. Close it and try again, or enter the Product ID manually.";
  }
  if (
    combined.includes("mediadevices") ||
    combined.includes("insecure") ||
    combined.includes("https")
  ) {
    return "Camera access requires HTTPS or localhost. Enter the Product ID manually instead.";
  }

  return msg || "Could not start camera scanner. Enter the Product ID manually.";
}

export function VerifyClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlId = searchParams.get("id")?.trim() || "";

  const [inputId, setInputId] = useState(urlId);
  const [lookup, setLookup] = useState<LookupState>({ status: "idle" });
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [imageLoadFailed, setImageLoadFailed] = useState(false);

  const lastAutoQueriedRef = useRef<string>("");

  const runVerification = useCallback(async (rawId: string) => {
    const cleanId = extractProductId(rawId);
    if (!cleanId) return;

    setInputId(cleanId);
    setImageLoadFailed(false);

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

  // Automatically verify when ?id= is present on load or changes.
  useEffect(() => {
    if (!urlId) return;
    if (lastAutoQueriedRef.current === urlId) return;
    lastAutoQueriedRef.current = urlId;
    void runVerification(urlId);
  }, [urlId, runVerification]);

  // Start/stop html5-qrcode camera cleanly on toggle or unmount.
  useEffect(() => {
    if (!scannerOpen) return;

    let cancelled = false;
    let instance: InstanceType<typeof import("html5-qrcode").Html5Qrcode> | null =
      null;
    let stopped = false;

    async function stopAndClear() {
      if (!instance || stopped) return;
      stopped = true;
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
      } catch {
        // Ignore stop errors if stream already closed.
      }
      try {
        instance.clear();
      } catch {
        // Ignore DOM cleanup errors.
      }
    }

    async function startScanner() {
      try {
        if (
          typeof navigator === "undefined" ||
          !navigator.mediaDevices?.getUserMedia
        ) {
          throw new Error("Camera mediaDevices API is unavailable in this browser/context.");
        }

        const { Html5Qrcode } = await import("html5-qrcode");
        if (cancelled) return;

        instance = new Html5Qrcode(QR_READER_ELEMENT_ID);

        let handledScan = false;
        await instance.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            if (handledScan || cancelled) return;
            const extracted = extractProductId(decodedText);
            if (!extracted) return;

            handledScan = true;
            setInputId(extracted);
            setLookup({ status: "loading", queryId: extracted });
            lastAutoQueriedRef.current = extracted;
            router.replace(`/?id=${encodeURIComponent(extracted)}`, {
              scroll: false,
            });
            void runVerification(extracted);
            void stopAndClear().finally(() => {
              if (!cancelled) {
                setScannerOpen(false);
              }
            });
          },
          () => {
            // Per-frame decode misses are expected while aiming the camera.
          }
        );

        if (cancelled) {
          await stopAndClear();
        }
      } catch (err) {
        await stopAndClear();
        if (!cancelled) {
          setScannerError(formatCameraError(err));
          setScannerOpen(false);
        }
      }
    }

    void startScanner();

    return () => {
      cancelled = true;
      void stopAndClear();
    };
  }, [scannerOpen, router, runVerification]);

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    const extracted = extractProductId(inputId);
    if (!extracted) return;

    lastAutoQueriedRef.current = extracted;
    router.replace(`/?id=${encodeURIComponent(extracted)}`, { scroll: false });
    void runVerification(extracted);
  }

  function handleToggleScanner() {
    setScannerError(null);
    setScannerOpen((prev) => !prev);
  }

  const foundProduct = lookup.status === "found" ? lookup.product : null;
  const overallBadge =
    lookup.status === "found"
      ? getOverallStatusBadge(true, lookup.product)
      : lookup.status === "not_found"
        ? getOverallStatusBadge(false, null)
        : null;

  const isSevereWarning =
    foundProduct !== null &&
    (foundProduct.recallStatus === RecallStatus.Recalled ||
      foundProduct.registryStatus === RegistryStatus.Revoked);

  const isCautionWarning =
    foundProduct !== null &&
    !isSevereWarning &&
    (foundProduct.riskStatus === RiskStatus.Flagged ||
      foundProduct.recallStatus === RecallStatus.UnderInvestigation);

  const contractExplorerUrl = `${FUJI_EXPLORER_URL}/address/${PRODUCT_REGISTRY_ADDRESS}`;

  return (
    <div className="space-y-6">
      {/* Search & QR Scan Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">
              Verify Medicine Record
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Scan a ProofTag QR code or enter a Product ID to inspect its
              public record on Avalanche Fuji. No wallet required.
            </p>
          </div>
          <a
            href={contractExplorerUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
          >
            Contract Explorer ↗
          </a>
        </div>

        <form onSubmit={handleFormSubmit} className="mt-5 flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={inputId}
            onChange={(e) => setInputId(e.target.value)}
            placeholder="Enter Product ID (e.g. AMOX-500MG-BATCH-XYZ-001)"
            aria-label="Product ID"
            className="w-full flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={!inputId.trim() || lookup.status === "loading"}
              className="flex-1 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 sm:flex-none"
            >
              {lookup.status === "loading" ? "Checking..." : "Verify"}
            </button>
            <button
              type="button"
              onClick={handleToggleScanner}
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
          <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {scannerError}
          </div>
        )}

        {scannerOpen && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-900 p-4 text-white">
            <div className="mb-3 flex items-center justify-between text-xs text-slate-300">
              <span>Point your camera at a ProofTag QR code</span>
              <button
                type="button"
                onClick={() => setScannerOpen(false)}
                className="rounded bg-slate-800 px-2.5 py-1 font-medium text-white hover:bg-slate-700"
              >
                Close
              </button>
            </div>
            <div
              id={QR_READER_ELEMENT_ID}
              className="mx-auto max-w-sm overflow-hidden rounded-lg bg-black"
            />
          </div>
        )}
      </section>

      {/* Verification Results Region */}
      <div
        aria-live="polite"
        aria-busy={lookup.status === "loading"}
        className="space-y-6"
      >
      {/* Loading State */}
      {lookup.status === "loading" && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <p className="text-sm font-medium text-slate-700">
            Querying Avalanche Fuji registry for{" "}
            <span className="font-mono font-semibold text-slate-900">
              {lookup.queryId}
            </span>
            ...
          </p>
        </section>
      )}

      {/* RPC Error State */}
      {lookup.status === "error" && (
        <section className="rounded-xl border border-red-300 bg-red-50 p-5 text-sm text-red-900 shadow-sm">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-semibold">Verification Lookup Failed</h2>
              <p className="mt-1">{lookup.message}</p>
            </div>
            <button
              type="button"
              onClick={() => void runVerification(lookup.queryId)}
              className="shrink-0 rounded-lg border border-red-300 bg-white px-4 py-2 text-xs font-semibold text-red-800 hover:bg-red-100"
            >
              Retry Lookup
            </button>
          </div>
        </section>
      )}

      {/* Not Found State */}
      {lookup.status === "not_found" && overallBadge && (
        <section className="space-y-4 rounded-xl border border-slate-300 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Product ID
              </p>
              <p className="mt-0.5 break-all font-mono text-base font-semibold text-slate-900">
                {lookup.queryId}
              </p>
            </div>
            <span
              className={`inline-flex items-center rounded-full border px-3.5 py-1 text-sm font-semibold ${overallBadge.className}`}
            >
              {overallBadge.label}
            </span>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
            No registration record exists on <span className="font-mono">ProductRegistry</span>{" "}
            for this ID. Verify that the ID was entered accurately or treat the
            pack as unverified.
          </div>

          {/* Four Separate Status Dimensions */}
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            <div className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="font-medium text-slate-600">Registry</span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${overallBadge.className}`}
              >
                Not found
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="font-medium text-slate-600">Risk / Review</span>
              <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                N/A
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="font-medium text-slate-600">Recall / Safety</span>
              <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                N/A
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="font-medium text-slate-600">Custody</span>
              <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                N/A
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Found Product State */}
      {lookup.status === "found" && overallBadge && (
        <section className="space-y-5">
          {/* Prominent High-Contrast Warning Banner for Recalled / Revoked / Flagged / Diverted */}
          {isSevereWarning && (
            <div
              role="alert"
              className="rounded-xl border-2 border-red-600 bg-red-600 p-5 text-white shadow-sm"
            >
              <p className="text-base font-bold uppercase tracking-wide">
                {lookup.product.recallStatus === RecallStatus.Recalled
                  ? "WARNING: PRODUCT RECALLED"
                  : "WARNING: REGISTRATION REVOKED"}
              </p>
              <p className="mt-1 text-sm text-red-50">
                {lookup.product.recallStatus === RecallStatus.Recalled
                  ? "This product has been marked RECALLED on the registry. Do not dispense or consume; follow official recall guidance immediately."
                  : "This product registration has been REVOKED by the registry administrator. Do not treat this record as active."}
              </p>
            </div>
          )}

          {lookup.product.custodyStatus === CustodyStatus.FlaggedDiverted && (
            <div
              role="alert"
              className="rounded-xl border-2 border-red-600 bg-red-600 p-5 text-white shadow-sm"
            >
              <p className="text-base font-bold uppercase tracking-wide">
                WARNING: FLAGGED / DIVERTED SUPPLY STAGE
              </p>
              <p className="mt-1 text-sm text-red-50">
                This product has been flagged as DIVERTED outside its authorized
                supply chain. Do not dispense or purchase; report to the
                manufacturer or regulator immediately.
              </p>
            </div>
          )}

          {isCautionWarning && (
            <div
              role="alert"
              className="rounded-xl border-2 border-amber-500 bg-amber-100 p-5 text-amber-950 shadow-sm"
            >
              <p className="text-base font-bold uppercase tracking-wide">
                {lookup.product.recallStatus === RecallStatus.UnderInvestigation
                  ? "CAUTION: UNDER INVESTIGATION"
                  : "CAUTION: PRODUCT FLAGGED FOR REVIEW"}
              </p>
              <p className="mt-1 text-sm text-amber-900">
                {lookup.product.recallStatus === RecallStatus.UnderInvestigation
                  ? "This product batch is currently marked Under Investigation by the registry administrator. Exercise caution before dispensing."
                  : "This product record has been Flagged for suspicious activity or review. Verify with the manufacturer or regulator before dispensing."}
              </p>
            </div>
          )}

          {/* Main Product Details Card */}
          <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Product ID
                </p>
                <p className="mt-0.5 break-all font-mono text-base font-semibold text-slate-900">
                  {lookup.product.productId}
                </p>
              </div>
              <span
                className={`inline-flex items-center rounded-full border px-3.5 py-1 text-sm font-semibold ${overallBadge.className}`}
              >
                {overallBadge.label}
              </span>
            </div>

            {/* Four Separate Status Dimensions */}
            <div>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                On-Chain Status Dimensions
              </h2>
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {(
                  [
                    {
                      dimension: "Registry",
                      badge: getRegistryStatusBadge(lookup.product.registryStatus),
                    },
                    {
                      dimension: "Risk / Review",
                      badge: getRiskStatusBadge(lookup.product.riskStatus),
                    },
                    {
                      dimension: "Recall / Safety",
                      badge: getRecallStatusBadge(lookup.product.recallStatus),
                    },
                    {
                      dimension: "Custody",
                      badge: getCustodyStatusBadge(lookup.product.custodyStatus),
                    },
                  ] as const
                ).map((row) => (
                  <div
                    key={row.dimension}
                    className="flex items-center justify-between px-4 py-3 text-sm"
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

              {/* Section 3.3 Declared Supply Stage Notice */}
              <div
                className={`mt-3 rounded-lg border p-3.5 text-xs leading-relaxed sm:text-sm ${
                  lookup.product.custodyStatus === CustodyStatus.FlaggedDiverted
                    ? "border-red-200 bg-red-50 text-red-900"
                    : lookup.product.custodyStatus === CustodyStatus.InWarehouse ||
                        lookup.product.custodyStatus === CustodyStatus.InTransit
                      ? "border-amber-200 bg-amber-50 text-amber-950"
                      : "border-slate-200 bg-slate-50 text-slate-700"
                }`}
              >
                Current declared supply stage:{" "}
                <strong className="font-semibold">
                  {getCustodyStatusBadge(lookup.product.custodyStatus).label}
                </strong>
                . This is the stage last declared by an authorized party. If
                this product is being offered for sale while still marked In
                Warehouse or In Transit, treat it as a potential diversion risk.
              </div>
            </div>

            {/* Decoded Metadata Details */}
            {(lookup.metadata.drugName ||
              lookup.metadata.strength ||
              lookup.metadata.batch ||
              lookup.metadata.expiry ||
              lookup.metadata.image ||
              lookup.metadata.rawFallback) && (
              <div>
                <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Product Metadata
                </h2>
                {lookup.metadata.rawFallback ? (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">
                    {lookup.metadata.rawFallback.startsWith("http://") ||
                    lookup.metadata.rawFallback.startsWith("https://") ? (
                      <a
                        href={lookup.metadata.rawFallback}
                        target="_blank"
                        rel="noreferrer"
                        className="break-all font-mono text-xs text-emerald-700 underline hover:text-emerald-900"
                      >
                        {lookup.metadata.rawFallback}
                      </a>
                    ) : (
                      <p className="break-all font-mono text-xs">
                        {lookup.metadata.rawFallback}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
                    <div>
                      <p className="text-xs text-slate-500">Drug Name</p>
                      <p className="text-sm font-semibold text-slate-900">
                        {lookup.metadata.drugName || "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Strength</p>
                      <p className="text-sm font-semibold text-slate-900">
                        {lookup.metadata.strength || "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Batch Number</p>
                      <p className="font-mono text-sm font-semibold text-slate-900">
                        {lookup.metadata.batch || "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Expiry Date</p>
                      <p className="text-sm font-semibold text-slate-900">
                        {lookup.metadata.expiry || "—"}
                      </p>
                    </div>
                    {lookup.metadata.image && (
                      <div className="sm:col-span-2">
                        <p className="text-xs text-slate-500">
                          Reference Image / Metadata URL
                        </p>
                        <a
                          href={lookup.metadata.image}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-0.5 inline-block break-all font-mono text-xs text-emerald-700 underline hover:text-emerald-900"
                        >
                          {lookup.metadata.image}
                        </a>
                        {(lookup.metadata.image.startsWith("https://") ||
                          lookup.metadata.image.startsWith("http://")) &&
                          (imageLoadFailed ? (
                            <p className="mt-2 text-xs italic text-slate-500">
                              Image unavailable
                            </p>
                          ) : (
                            <div className="mt-2">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={lookup.metadata.image}
                                alt={lookup.metadata.drugName || "Product image"}
                                onError={() => setImageLoadFailed(true)}
                                className="max-h-40 rounded-lg border border-slate-200 bg-white object-contain p-1"
                              />
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* On-chain Provenance */}
            <div className="grid gap-3 rounded-lg border border-slate-200 p-4 text-sm sm:grid-cols-2">
              <div>
                <p className="text-xs text-slate-500">Manufacturer Wallet</p>
                <a
                  href={`${FUJI_EXPLORER_URL}/address/${lookup.product.manufacturer}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-0.5 inline-block break-all font-mono text-xs font-medium text-slate-800 underline hover:text-emerald-700"
                >
                  {lookup.product.manufacturer}
                </a>
              </div>
              <div>
                <p className="text-xs text-slate-500">Registered At</p>
                <p className="mt-0.5 text-sm font-medium text-slate-900">
                  {formatRegistryTimestamp(lookup.product.registeredAt)}
                </p>
              </div>
            </div>
          </div>
        </section>
      )}
      </div>

      {/* Always-visible Honest Disclaimer (§4B / §12 / §13) */}
      <aside className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        <p className="font-semibold">Verification Scope Disclaimer</p>
        <p className="mt-1">{EXACT_DISCLAIMER}</p>
        <p className="mt-2 text-xs text-amber-900">
          Verified against{" "}
          <a
            href={contractExplorerUrl}
            target="_blank"
            rel="noreferrer"
            className="break-all font-mono underline hover:text-amber-950"
          >
            {PRODUCT_REGISTRY_ADDRESS}
          </a>{" "}
          on Avalanche Fuji C-Chain.
        </p>
      </aside>
    </div>
  );
}
