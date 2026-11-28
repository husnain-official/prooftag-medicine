"use client";

import { CustodyWorkspace } from "@/components/CustodyWorkspace";
import { RoleGate } from "@/components/RoleGate";
import { shortenAddress } from "@/lib/wallet";

export default function PharmacyPage() {
  return (
    <RoleGate requiredRole="Pharmacy">
      {(roleState) => (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-semibold text-slate-900">
                  Pharmacy Portal
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  Verify medicine safety status and mark At Pharmacy packs as
                  Dispensed on Avalanche Fuji.
                </p>
              </div>
              <span className="rounded-full border border-teal-200 bg-teal-100 px-3 py-1 text-xs font-semibold text-teal-800">
                Pharmacy ·{" "}
                {roleState.address ? shortenAddress(roleState.address) : ""}
              </span>
            </div>
          </section>

          <CustodyWorkspace
            mode="pharmacy"
            connectedAddress={roleState.address}
            title="Dispense & Custody Check"
            subtitle="Scan a ProofTag QR or enter a Product ID to verify status and mark At Pharmacy stock as Dispensed."
          />
        </div>
      )}
    </RoleGate>
  );
}
