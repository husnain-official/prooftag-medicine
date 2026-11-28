"use client";

import Link from "next/link";
import { ReactNode } from "react";
import { RestrictedRole, useRole, UseRoleResult } from "@/lib/useRole";
import { shortenAddress } from "@/lib/wallet";
import { WalletGuardBanner } from "./WalletGuardBanner";

interface RoleGateProps {
  requiredRole: RestrictedRole | RestrictedRole[];
  children: ReactNode | ((roleState: UseRoleResult) => ReactNode);
}

function matchesRequiredRole(
  roleState: UseRoleResult,
  required: RestrictedRole | RestrictedRole[]
): boolean {
  const allowed = Array.isArray(required) ? required : [required];
  return allowed.some((r) => {
    if (r === "Admin") return roleState.isAdmin;
    if (r === "Manufacturer") return roleState.isManufacturer;
    if (r === "Distributor") return roleState.isDistributor;
    if (r === "Pharmacy") return roleState.isPharmacy;
    return false;
  });
}

export function RoleGate({ requiredRole, children }: RoleGateProps) {
  const roleState = useRole();
  const requiredLabel = Array.isArray(requiredRole)
    ? requiredRole.join(" or ")
    : requiredRole;

  if (roleState.loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
        Checking wallet permissions on Avalanche Fuji...
      </div>
    );
  }

  if (!roleState.address) {
    return (
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            {requiredLabel} Access Required
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Connect a wallet with the{" "}
            <span className="font-semibold text-slate-900">{requiredLabel}</span>{" "}
            role on Avalanche Fuji to access this page.
          </p>
        </div>

        <WalletGuardBanner
          walletInstalled={roleState.walletInstalled}
          isWrongNetwork={roleState.isWrongNetwork}
          chainId={roleState.chainId}
          switching={roleState.switching}
          onSwitchToFuji={() => void roleState.switchToFuji()}
          walletError={roleState.error}
        />

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void roleState.connect()}
            disabled={roleState.connecting || roleState.walletInstalled === false}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {roleState.walletInstalled === false
              ? "MetaMask Not Detected"
              : roleState.connecting
                ? "Connecting..."
                : "Connect Wallet"}
          </button>
          <Link
            href="/"
            className="text-sm font-medium text-emerald-700 underline hover:text-emerald-900"
          >
            Go to public Verify page (no wallet needed) →
          </Link>
        </div>
      </div>
    );
  }

  if (roleState.isWrongNetwork) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold text-slate-900">
          Switch Network to Continue
        </h1>
        <WalletGuardBanner
          walletInstalled={roleState.walletInstalled}
          isWrongNetwork={roleState.isWrongNetwork}
          chainId={roleState.chainId}
          switching={roleState.switching}
          onSwitchToFuji={() => void roleState.switchToFuji()}
          walletError={roleState.error}
        />
      </div>
    );
  }

  if (!matchesRequiredRole(roleState, requiredRole)) {
    const currentRoleDisplay =
      roleState.role === "Public" ? "No role" : roleState.role;

    return (
      <div
        role="alert"
        className="space-y-4 rounded-xl border border-red-300 bg-red-50 p-6 text-sm text-red-900 shadow-sm"
      >
        <div>
          <h1 className="text-lg font-semibold text-red-950">Not authorized</h1>
          <p className="mt-1">
            Required role:{" "}
            <span className="font-semibold">{requiredLabel}</span>. Connected
            wallet (
            <span className="font-mono">{shortenAddress(roleState.address)}</span>
            ) currently has{" "}
            <span className="font-semibold">{currentRoleDisplay}</span>.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            href="/dashboard"
            className="rounded-lg border border-red-300 bg-white px-3.5 py-2 text-xs font-semibold text-red-900 hover:bg-red-100"
          >
            Open Role Dashboard
          </Link>
          <Link
            href="/"
            className="rounded-lg bg-red-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-900"
          >
            Public Verify Page
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
      {typeof children === "function" ? children(roleState) : children}
    </>
  );
}
