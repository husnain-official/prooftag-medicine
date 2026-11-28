"use client";

import { CustodyWorkspace } from "@/components/CustodyWorkspace";
import { RoleGate } from "@/components/RoleGate";
import { shortenAddress } from "@/lib/wallet";

export default function DistributorPage() {
  return (
    <RoleGate requiredRole="Distributor">
      {(roleState) => (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-semibold text-slate-900">
                  Distributor Portal
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  Advance verified shipments between In Warehouse, In Transit,
                  and At Pharmacy on Avalanche Fuji.
                </p>
              </div>
              <span className="rounded-full border border-sky-200 bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-800">
                Distributor ·{" "}
                {roleState.address ? shortenAddress(roleState.address) : ""}
              </span>
            </div>
          </section>

          <CustodyWorkspace
            mode="distributor"
            connectedAddress={roleState.address}
            title="Lookup & Advance Shipment Custody"
            subtitle="Scan a ProofTag QR or enter a Product ID to move In Warehouse ↔ In Transit or mark At Pharmacy."
          />
        </div>
      )}
    </RoleGate>
  );
}
