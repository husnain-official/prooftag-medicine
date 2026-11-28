"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { WalletGuardBanner } from "@/components/WalletGuardBanner";
import { useRole, UserRole } from "@/lib/useRole";
import { shortenAddress } from "@/lib/wallet";

const ROLE_ROUTES: Partial<Record<UserRole, string>> = {
  Admin: "/admin",
  Manufacturer: "/manufacturer",
  Distributor: "/distributor",
  Pharmacy: "/pharmacy",
};

export default function DashboardPage() {
  const router = useRouter();
  const {
    address,
    role,
    loading,
    walletInstalled,
    chainId,
    isWrongNetwork,
    connecting,
    switching,
    error,
    connect,
    switchToFuji,
  } = useRole();

  const targetRoute =
    address && !loading && !isWrongNetwork ? ROLE_ROUTES[role] : undefined;

  useEffect(() => {
    if (targetRoute) {
      router.replace(targetRoute);
    }
  }, [targetRoute, router]);

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
        Detecting connected wallet and on-chain role on Avalanche Fuji...
      </div>
    );
  }

  if (!address) {
    return (
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            Role Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Connect your MetaMask / Core wallet on Avalanche Fuji to open your
            Admin, Manufacturer, Distributor, or Pharmacy portal.
          </p>
        </div>

        <WalletGuardBanner
          walletInstalled={walletInstalled}
          isWrongNetwork={isWrongNetwork}
          chainId={chainId}
          switching={switching}
          onSwitchToFuji={() => void switchToFuji()}
          walletError={error}
        />

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void connect()}
            disabled={connecting || walletInstalled === false}
            className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {walletInstalled === false
              ? "MetaMask Not Detected"
              : connecting
                ? "Connecting to Fuji..."
                : "Connect Wallet"}
          </button>

          <Link
            href="/"
            className="text-sm font-medium text-emerald-700 underline hover:text-emerald-900"
          >
            Public Verify page (no wallet needed) →
          </Link>
        </div>
      </div>
    );
  }

  if (isWrongNetwork) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-900">
          Role Dashboard
        </h1>
        <WalletGuardBanner
          walletInstalled={walletInstalled}
          isWrongNetwork={isWrongNetwork}
          chainId={chainId}
          switching={switching}
          onSwitchToFuji={() => void switchToFuji()}
          walletError={error}
        />
      </div>
    );
  }

  if (targetRoute) {
    return (
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-sm font-medium text-slate-800">
          Detected role: <span className="font-semibold">{role}</span> —
          redirecting to{" "}
          <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
            {targetRoute}
          </code>
          ...
        </p>
        <Link
          href={targetRoute}
          className="inline-block text-sm font-medium text-emerald-700 underline hover:text-emerald-900"
        >
          Continue to {role} Portal →
        </Link>
      </div>
    );
  }

  // Wallet connected, but holds no Admin/Manufacturer/Distributor/Pharmacy role.
  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold text-slate-900">
          Role Dashboard
        </h1>
        <span className="rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
          No role
        </span>
      </div>

      <p className="text-sm text-slate-700">
        Your connected wallet (
        <span className="font-mono font-medium text-slate-900">
          {shortenAddress(address)}
        </span>
        ) has no assigned Admin, Manufacturer, Distributor, or Pharmacy role on{" "}
        <span className="font-mono">ProductRegistry</span>.
      </p>

      <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
        <p className="font-semibold">No wallet needed to verify medicines</p>
        <p className="mt-1 text-emerald-900">
          Patients, pharmacists, and the general public can verify any medicine
          pack on the public Verify page without a wallet or role.
        </p>
        <Link
          href="/"
          className="mt-3 inline-block rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800"
        >
          Go to Public Verify Page →
        </Link>
      </div>
    </div>
  );
}
