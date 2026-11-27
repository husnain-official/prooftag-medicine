"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { FUJI_CHAIN_ID } from "@/lib/contract";
import { decodeContractError } from "@/lib/registry";
import {
  connectWallet,
  getAuthorizedAccount,
  getCurrentChainId,
  hasInjectedWallet,
  parseChainId,
  shortenAddress,
  switchToFujiNetwork,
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

  const [walletInstalled, setWalletInstalled] = useState<boolean | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isWalletRoute) {
      setError(null);
      return;
    }

    const installed = hasInjectedWallet();
    setWalletInstalled(installed);
    if (!installed) return;

    Promise.all([getAuthorizedAccount(), getCurrentChainId()])
      .then(([addr, currentChain]) => {
        setAccount(addr);
        setChainId(currentChain);
      })
      .catch(() => {});

    const ethereum = window.ethereum;
    if (!ethereum?.on) return;

    const handleAccountsChanged = (accounts: unknown) => {
      const list = Array.isArray(accounts) ? (accounts as string[]) : [];
      setAccount(list.length > 0 ? list[0] : null);
      setError(null);
    };

    const handleChainChanged = (rawChainId: unknown) => {
      setChainId(parseChainId(rawChainId));
      setError(null);
    };

    ethereum.on("accountsChanged", handleAccountsChanged);
    ethereum.on("chainChanged", handleChainChanged);
    return () => {
      ethereum.removeListener?.("accountsChanged", handleAccountsChanged);
      ethereum.removeListener?.("chainChanged", handleChainChanged);
    };
  }, [isWalletRoute]);

  const isWrongNetwork =
    Boolean(account) && chainId !== null && chainId !== FUJI_CHAIN_ID;

  async function handleConnect() {
    setError(null);
    setConnecting(true);
    try {
      const conn = await connectWallet();
      setAccount(conn.address);
      setChainId(conn.chainId);
    } catch (err) {
      setError(decodeContractError(err));
    } finally {
      setConnecting(false);
    }
  }

  async function handleSwitchToFuji() {
    setError(null);
    setConnecting(true);
    try {
      const targetChain = await switchToFujiNetwork();
      setChainId(targetChain);
    } catch (err) {
      setError(decodeContractError(err));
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
            <>
              {isWrongNetwork && (
                <button
                  type="button"
                  onClick={handleSwitchToFuji}
                  disabled={connecting}
                  className="rounded-lg border border-amber-300 bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-200 disabled:opacity-60"
                >
                  Switch to Fuji
                </button>
              )}
              <button
                type="button"
                onClick={handleConnect}
                disabled={connecting || walletInstalled === false}
                className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
              >
                {walletInstalled === false
                  ? "No Wallet"
                  : connecting
                    ? "Connecting..."
                    : account
                      ? shortenAddress(account)
                      : "Connect Wallet"}
              </button>
            </>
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
