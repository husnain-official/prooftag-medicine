export default function ManufacturerPage() {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h1 className="text-2xl font-semibold text-slate-900">
        Manufacturer Dashboard
      </h1>
      <p className="mt-2 text-sm text-slate-600">
        Placeholder for approved manufacturers to connect MetaMask/Core on
        Avalanche Fuji, register unique medicine packs/batches, and generate
        verification QR codes via{" "}
        <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
          qrcode.react
        </code>
        .
      </p>
    </div>
  );
}
