"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  connectWallet,
  getAuthorizedAccount,
  shortenAddress,
} from "@/lib/wallet";

const NAV_ITEMS = [
  { href: "/", label: "Verify" },
  { href: "/manufacturer", label: "Manufacturer" },
  { href: "/admin", label: "Admin" },
];

export function Header() {
  const pathname = usePathname();
  const isWalletRoute =
    pathname.startsWith("/manufacturer") || pathname.startsWith("/admin");

  const [account, setAccount] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isWalletRoute) {
      setError(null);
      return;
    }

    getAuthorizedAccount()
      .then((addr) => setAccount(addr))
      .catch(() => {});

    if (typeof window === "undefined" || !window.ethereum?.on) return;

    const handleAccountsChanged = (accounts: unknown) => {
      const list = Array.isArray(accounts) ? (accounts as string[]) : [];
      setAccount(list.length > 0 ? list[0] : null);
    };

    window.ethereum.on("accountsChanged", handleAccountsChanged);
    return () => {
      window.ethereum?.removeListener?.("accountsChanged", handleAccountsChanged);
    };
  }, [isWalletRoute]);

  async function handleConnect() {
    setError(null);
    setConnecting(true);
    try {
      const conn = await connectWallet();
      setAccount(conn.address);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to connect wallet");
    } finally {
      setConnecting(false);
    }
  }

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-3.5">
        <div className="flex items-center gap-6">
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

          <nav className="flex items-center gap-1" aria-label="Primary">
            {NAV_ITEMS.map((item) => {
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
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 sm:inline-block">
            Fuji · 43113
          </span>
          {isWalletRoute && (
            <button
              type="button"
              onClick={handleConnect}
              disabled={connecting}
              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
            >
              {connecting
                ? "Connecting..."
                : account
                  ? shortenAddress(account)
                  : "Connect Wallet"}
            </button>
          )}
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
