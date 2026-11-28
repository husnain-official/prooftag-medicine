"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { fetchOpenRequestCount, REQUESTS_UPDATED_EVENT } from "@/lib/requests";
import { useRole, UserRole } from "@/lib/useRole";
import { shortenAddress } from "@/lib/wallet";

const ROLE_BADGE_CLASSES: Record<UserRole, string> = {
  Admin: "border-purple-200 bg-purple-100 text-purple-800",
  Manufacturer: "border-emerald-200 bg-emerald-100 text-emerald-800",
  Distributor: "border-sky-200 bg-sky-100 text-sky-800",
  Pharmacy: "border-teal-200 bg-teal-100 text-teal-800",
  Public: "border-slate-200 bg-slate-100 text-slate-700",
};

export function Header() {
  const pathname = usePathname();
  const {
    address,
    role,
    isAdmin,
    isManufacturer,
    isDistributor,
    isPharmacy,
    loading,
    walletInstalled,
    isWrongNetwork,
    connecting,
    switching,
    error,
    connect,
    switchToFuji,
  } = useRole();

  const navItems = [
    { href: "/", label: "Verify", visible: true },
    { href: "/dashboard", label: "Dashboard", visible: true },
    { href: "/requests", label: "Requests", visible: Boolean(address) },
    { href: "/manufacturer", label: "Manufacturer", visible: isManufacturer },
    { href: "/distributor", label: "Distributor", visible: isDistributor },
    { href: "/pharmacy", label: "Pharmacy", visible: isPharmacy },
    { href: "/admin", label: "Admin", visible: isAdmin },
  ].filter((item) => item.visible);

  const roleBadgeLabel = loading
    ? "Checking..."
    : role === "Public"
      ? "No role"
      : role;

  const [openRequestCount, setOpenRequestCount] = useState<number | null>(null);

  useEffect(() => {
    if (!isAdmin) {
      setOpenRequestCount(null);
      return;
    }

    let cancelled = false;
    async function refreshOpenCount() {
      try {
        const count = await fetchOpenRequestCount();
        if (!cancelled) {
          setOpenRequestCount(count);
        }
      } catch {
        // Keep last known count on transient RPC errors.
      }
    }

    void refreshOpenCount();
    const handleRequestsUpdated = () => {
      void refreshOpenCount();
    };
    window.addEventListener(REQUESTS_UPDATED_EVENT, handleRequestsUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener(REQUESTS_UPDATED_EVENT, handleRequestsUpdated);
    };
  }, [isAdmin, pathname]);

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-3.5">
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-sm font-bold text-white">
              PT
            </span>
            <div>
              <span className="block text-base font-semibold leading-tight text-slate-900">
                ProofTag Medicine
              </span>
              <span className="block text-xs text-slate-500">
                Avalanche Fuji Registry
              </span>
            </div>
          </Link>

          <nav className="flex flex-wrap items-center gap-1" aria-label="Primary">
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-emerald-50 text-emerald-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  {item.label}
                  {item.href === "/admin" && openRequestCount !== null && (
                    <span
                      className={`ml-1.5 inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none ${
                        openRequestCount > 0
                          ? "bg-blue-600 text-white"
                          : "bg-slate-200 text-slate-700"
                      }`}
                      title={`${openRequestCount} Open request${openRequestCount === 1 ? "" : "s"}`}
                    >
                      {openRequestCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="hidden rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 sm:inline-block">
            Fuji · 43113
          </span>

          {isWrongNetwork && (
            <button
              type="button"
              onClick={() => void switchToFuji()}
              disabled={switching}
              className="rounded-lg border border-amber-300 bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-200 disabled:opacity-60"
            >
              {switching ? "Switching..." : "Switch to Fuji"}
            </button>
          )}

          {address && (
            <span
              className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${ROLE_BADGE_CLASSES[role]}`}
            >
              {roleBadgeLabel}
            </span>
          )}

          <button
            type="button"
            onClick={() => void connect()}
            disabled={connecting || walletInstalled === false}
            className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {walletInstalled === false
              ? "No Wallet"
              : connecting
                ? "Connecting..."
                : address
                  ? shortenAddress(address)
                  : "Connect Wallet"}
          </button>
        </div>
      </div>

      {error && (
        <div className="border-t border-red-200 bg-red-50 px-4 py-2 text-center text-xs text-red-700">
          {error}
        </div>
      )}
    </header>
  );
}
