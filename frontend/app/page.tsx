import { PRODUCT_REGISTRY_ADDRESS } from "@/lib/contract";

export default function VerifyPage() {
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-900">
          Public Medicine Verification
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Placeholder for the public verification page (QR scanner via{" "}
          <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
            html5-qrcode
          </code>{" "}
          + manual product ID lookup via read-only Fuji RPC).
        </p>
        <p className="mt-3 text-xs text-slate-500">
          Registry Contract:{" "}
          <span className="font-mono">{PRODUCT_REGISTRY_ADDRESS}</span>
        </p>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <strong>Notice:</strong> Registered means a valid on-chain record
        exists. It does not by itself prove the physical medicine is authentic
        or safe.
      </div>
    </div>
  );
}
