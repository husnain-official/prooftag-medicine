"use client";

import Link from "next/link";
import { FormEvent, useCallback, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { CustodyWorkspace } from "@/components/CustodyWorkspace";
import { WalletGuardBanner } from "@/components/WalletGuardBanner";
import {
  decodeContractError,
  getWriteContract,
  isManufacturerApproved,
  MAX_METADATA_URI_LENGTH,
  MAX_PRODUCT_ID_LENGTH,
  validateProductId,
} from "@/lib/registry";
import { useFujiWallet } from "@/lib/useFujiWallet";
import { FUJI_EXPLORER_URL, shortenAddress } from "@/lib/wallet";

type TxState =
  | { status: "idle" }
  | { status: "signing" }
  | { status: "mining"; txHash: string }
  | {
      status: "confirmed";
      txHash: string;
      blockNumber?: number;
      productId: string;
      verifyUrl: string;
    }
  | { status: "error"; message: string; txHash?: string };

export default function ManufacturerPage() {
  const [checkingAuth, setCheckingAuth] = useState(false);
  const [isApproved, setIsApproved] = useState<boolean | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const verifyApproval = useCallback(async (address: string | null) => {
    if (!address) {
      setIsApproved(null);
      setAuthError(null);
      return;
    }
    setCheckingAuth(true);
    setAuthError(null);
    try {
      const approved = await isManufacturerApproved(address);
      setIsApproved(approved);
    } catch (err) {
      setIsApproved(null);
      setAuthError(decodeContractError(err));
    } finally {
      setCheckingAuth(false);
    }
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
  } = useFujiWallet({ onAccountChange: verifyApproval });

  // Form fields (Section 4A)
  const [productId, setProductId] = useState("");
  const [drugName, setDrugName] = useState("");
  const [strength, setStrength] = useState("");
  const [batch, setBatch] = useState("");
  const [expiry, setExpiry] = useState("");
  const [imageUrl, setImageUrl] = useState("");

  const [txState, setTxState] = useState<TxState>({ status: "idle" });
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const qrContainerRef = useRef<HTMLDivElement | null>(null);

  async function handleConnectWallet() {
    await connect();
  }

  function buildVerifyUrl(id: string): string {
    const envBase = (process.env.NEXT_PUBLIC_BASE_URL || "").replace(/\/+$/, "");
    const origin =
      envBase || (typeof window !== "undefined" ? window.location.origin : "");
    return `${origin}/?id=${encodeURIComponent(id)}`;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!walletAddress || !isApproved) return;

    const trimmedId = productId.trim();
    const idError = validateProductId(trimmedId);
    if (idError) {
      setTxState({ status: "error", message: idError });
      return;
    }

    if (
      !drugName.trim() ||
      !strength.trim() ||
      !batch.trim() ||
      !expiry.trim()
    ) {
      setTxState({
        status: "error",
        message: "Drug name, strength, batch number, and expiry date are required.",
      });
      return;
    }

    const metadataPayload: Record<string, string> = {
      version: "1",
      productId: trimmedId,
      drugName: drugName.trim(),
      strength: strength.trim(),
      batch: batch.trim(),
      expiry: expiry.trim(),
    };
    if (imageUrl.trim()) {
      metadataPayload.image = imageUrl.trim();
    }

    const metadataURI = `data:application/json;utf8,${encodeURIComponent(
      JSON.stringify(metadataPayload)
    )}`;

    if (metadataURI.length > MAX_METADATA_URI_LENGTH) {
      setTxState({
        status: "error",
        message: `Metadata payload exceeds the ${MAX_METADATA_URI_LENGTH}-byte limit. Shorten the optional image URL or fields.`,
      });
      return;
    }

    let submittedHash: string | undefined;

    try {
      setTxState({ status: "signing" });
      const { contract } = await getWriteContract();
      const tx = await contract.registerProduct(trimmedId, metadataURI);
      submittedHash = tx.hash;

      setTxState({ status: "mining", txHash: tx.hash });
      const receipt = await tx.wait();

      const confirmedHash = receipt?.hash || tx.hash;
      setTxState({
        status: "confirmed",
        txHash: confirmedHash,
        blockNumber: receipt?.blockNumber,
        productId: trimmedId,
        verifyUrl: buildVerifyUrl(trimmedId),
      });
      setCopyStatus("idle");
    } catch (err) {
      setTxState({
        status: "error",
        message: decodeContractError(err),
        txHash: submittedHash,
      });
    }
  }

  function handleDownloadPng() {
    if (txState.status !== "confirmed") return;
    const canvas = qrContainerRef.current?.querySelector("canvas");
    if (!canvas) return;

    const dataUrl = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    const safeFileName = txState.productId.replace(/[^a-zA-Z0-9_-]/g, "_");
    link.href = dataUrl;
    link.download = `prooftag-${safeFileName}.png`;
    link.click();
  }

  async function handleCopyVerifyUrl() {
    if (txState.status !== "confirmed") return;
    if (!navigator.clipboard?.writeText) {
      setCopyStatus("failed");
      return;
    }
    try {
      await navigator.clipboard.writeText(txState.verifyUrl);
      setCopyStatus("copied");
      setTimeout(() => setCopyStatus("idle"), 2000);
    } catch {
      setCopyStatus("failed");
    }
  }

  function handleResetForm() {
    setProductId("");
    setDrugName("");
    setStrength("");
    setBatch("");
    setExpiry("");
    setImageUrl("");
    setCopyStatus("idle");
    setTxState({ status: "idle" });
  }

  const isBusy = txState.status === "signing" || txState.status === "mining";
  const formDisabled =
    !walletAddress || isWrongNetwork || !isApproved || checkingAuth || isBusy;

  return (
    <div className="space-y-6">
      {/* Page Title & Wallet Connection Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">
              Manufacturer Dashboard
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Register medicine packs and batches on Avalanche Fuji (Chain ID
              43113) and generate verification QR tags.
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
                  : "Connect MetaMask (Fuji)"}
          </button>
        </div>

        {/* Connected Address & Approval Status */}
        {walletAddress && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-slate-500">Wallet:</span>
              <span className="break-all font-mono text-xs font-medium text-slate-800 sm:text-sm">
                {walletAddress}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {checkingAuth ? (
                <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-medium text-slate-600">
                  Checking approval...
                </span>
              ) : isApproved === true ? (
                <span className="rounded-full border border-emerald-200 bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                  Approved Manufacturer
                </span>
              ) : isApproved === false ? (
                <span className="rounded-full border border-red-200 bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
                  Not Authorized
                </span>
              ) : null}

              <button
                type="button"
                onClick={() => void verifyApproval(walletAddress)}
                disabled={checkingAuth}
                className="text-xs font-medium text-slate-600 underline hover:text-slate-900 disabled:opacity-50"
              >
                Refresh
              </button>
            </div>
          </div>
        )}

        <WalletGuardBanner
          walletInstalled={walletInstalled}
          isWrongNetwork={isWrongNetwork}
          chainId={chainId}
          switching={switching}
          onSwitchToFuji={() => void switchToFuji()}
          walletError={walletError || authError}
        />

        {/* Not Authorized Banner */}
        {walletAddress && !checkingAuth && isApproved === false && (
          <div className="mt-4 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900">
            <p className="font-semibold">
              Not authorized — wallet is not an approved manufacturer
            </p>
            <p className="mt-1 text-red-800">
              This address (<span className="font-mono">{shortenAddress(walletAddress)}</span>)
              has not been approved by the registry admin. Switch to an approved
              manufacturer wallet or ask the admin to approve this address on{" "}
              <Link href="/admin" className="font-medium underline">
                /admin
              </Link>
              . Registration is disabled until approved.
            </p>
          </div>
        )}

        {walletInstalled !== false && !walletAddress && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Connect an approved manufacturer wallet on Avalanche Fuji to enable
            product registration.
          </div>
        )}
      </section>

      {/* Registration Form + QR Preview Grid */}
      <div className="grid gap-6 lg:grid-cols-5">
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-3">
          <h2 className="text-lg font-semibold text-slate-900">
            Register Medicine Pack / Batch
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Fields are packed into an on-chain JSON metadata URI linked to the
            unique Product ID. Duplicate IDs are rejected by the smart contract.
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <fieldset disabled={formDisabled} className="space-y-4 disabled:opacity-60">
              <div>
                <label
                  htmlFor="productId"
                  className="block text-sm font-medium text-slate-700"
                >
                  Unique Product ID <span className="text-red-600">*</span>
                </label>
                <input
                  id="productId"
                  type="text"
                  required
                  maxLength={MAX_PRODUCT_ID_LENGTH}
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  placeholder="e.g. AMOX-500MG-BATCH-XYZ-001"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                />
                <p className="mt-1 text-xs text-slate-500">
                  Combine drug, batch, and pack serial if registering individual
                  packs.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="drugName"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Drug Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="drugName"
                    type="text"
                    required
                    value={drugName}
                    onChange={(e) => setDrugName(e.target.value)}
                    placeholder="e.g. Amoxicillin"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="strength"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Strength <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="strength"
                    type="text"
                    required
                    value={strength}
                    onChange={(e) => setStrength(e.target.value)}
                    placeholder="e.g. 500mg"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="batch"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Batch Number <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="batch"
                    type="text"
                    required
                    value={batch}
                    onChange={(e) => setBatch(e.target.value)}
                    placeholder="e.g. BATCH-XYZ"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="expiry"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Expiry Date <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="expiry"
                    type="date"
                    required
                    value={expiry}
                    onChange={(e) => setExpiry(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="imageUrl"
                  className="block text-sm font-medium text-slate-700"
                >
                  Optional Image / Metadata URL
                </label>
                <input
                  id="imageUrl"
                  type="url"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://... or ipfs://..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                />
              </div>

              <button
                type="submit"
                disabled={formDisabled}
                className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {txState.status === "signing"
                  ? "Confirm in Wallet..."
                  : txState.status === "mining"
                    ? "Registering on Fuji..."
                    : "Register Product On-Chain"}
              </button>
            </fieldset>
          </form>

          {/* Transaction Status Feedback */}
          {txState.status === "signing" && (
            <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
              Waiting for wallet signature in MetaMask / Core...
            </div>
          )}

          {txState.status === "mining" && (
            <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
              <p className="font-medium">
                Transaction submitted — waiting for Fuji confirmation...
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
            <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">
                    Product registered on Avalanche Fuji
                  </p>
                  <p className="mt-1 text-xs text-emerald-800">
                    ID: <span className="font-mono font-semibold">{txState.productId}</span>
                    {txState.blockNumber !== undefined
                      ? ` · Block #${txState.blockNumber}`
                      : ""}
                  </p>
                  <a
                    href={`${FUJI_EXPLORER_URL}/tx/${txState.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-block break-all font-mono text-xs font-medium text-emerald-800 underline hover:text-emerald-950"
                  >
                    View transaction on Fuji Explorer →
                  </a>
                </div>
                <button
                  type="button"
                  onClick={handleResetForm}
                  className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100"
                >
                  Register Another Product
                </button>
              </div>
            </div>
          )}

          {txState.status === "error" && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
              <p className="font-semibold">Registration failed</p>
              <p className="mt-1">{txState.message}</p>
              {txState.txHash && (
                <a
                  href={`${FUJI_EXPLORER_URL}/tx/${txState.txHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block break-all font-mono text-xs underline"
                >
                  View failed tx on Fuji Explorer →
                </a>
              )}
            </div>
          )}
        </section>

        {/* QR Code Output Panel */}
        <section className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Product QR Tag
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Generated after on-chain confirmation. Points directly to the
              public verification page.
            </p>
          </div>

          {txState.status === "confirmed" ? (
            <div className="my-6 flex flex-col items-center gap-4">
              <div
                ref={qrContainerRef}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <QRCodeCanvas
                  value={txState.verifyUrl}
                  size={210}
                  level="M"
                  marginSize={2}
                />
              </div>

              <div className="w-full space-y-2 text-center">
                <p className="break-all rounded-md bg-slate-50 px-3 py-2 font-mono text-xs text-slate-600">
                  {txState.verifyUrl}
                </p>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={handleDownloadPng}
                    className="flex-1 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800"
                  >
                    Download QR as PNG
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyVerifyUrl}
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    {copyStatus === "copied" ? "Copied!" : "Copy URL"}
                  </button>
                </div>

                {copyStatus === "failed" && (
                  <p className="text-xs text-amber-700">
                    Clipboard access was unavailable — please copy the verification URL shown above manually.
                  </p>
                )}

                <Link
                  href={`/?id=${encodeURIComponent(txState.productId)}`}
                  className="inline-block pt-1 text-xs font-medium text-emerald-700 underline hover:text-emerald-900"
                >
                  Open public verify page for this ID →
                </Link>
              </div>
            </div>
          ) : (
            <div className="my-8 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
              <p className="text-sm font-medium text-slate-600">
                No QR generated yet
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Submit a medicine registration to generate a downloadable PNG QR
                code.
              </p>
            </div>
          )}

          <p className="text-xs text-slate-500">
            Note: A QR code links to the digital registry record and does not by
            itself prove physical pack authenticity.
          </p>
        </section>
      </div>

      {/* Custody Stage Section (Manufacturer moves own Manufactured -> InWarehouse / InTransit) */}
      <CustodyWorkspace
        mode="manufacturer"
        connectedAddress={walletAddress}
        disabled={!walletAddress || isWrongNetwork || !isApproved || checkingAuth}
        title="Update Supply-Chain Custody Stage"
        subtitle="For products registered by your connected manufacturer wallet, move stage from Manufactured to In Warehouse or In Transit."
      />
    </div>
  );
}
