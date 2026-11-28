"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FUJI_CHAIN_ID } from "./contract";
import { decodeContractError, fetchWalletRoles } from "./registry";
import {
  connectWallet,
  getAuthorizedAccount,
  getCurrentChainId,
  hasInjectedWallet,
  parseChainId,
  switchToFujiNetwork,
} from "./wallet";

export type UserRole =
  | "Admin"
  | "Manufacturer"
  | "Distributor"
  | "Pharmacy"
  | "Public";

export type RestrictedRole = Exclude<UserRole, "Public">;

export interface UseRoleResult {
  address: string | null;
  role: UserRole;
  isAdmin: boolean;
  isManufacturer: boolean;
  isDistributor: boolean;
  isPharmacy: boolean;
  loading: boolean;
  walletInstalled: boolean | null;
  chainId: number | null;
  isWrongNetwork: boolean;
  connecting: boolean;
  switching: boolean;
  error: string | null;
  connect: () => Promise<string | null>;
  switchToFuji: () => Promise<boolean>;
  refresh: () => Promise<void>;
}

/** Resolves display role using strict priority: Admin > Manufacturer > Distributor > Pharmacy > Public. */
export function resolvePrimaryRole(flags: {
  isAdmin: boolean;
  isManufacturer: boolean;
  isDistributor: boolean;
  isPharmacy: boolean;
}): UserRole {
  if (flags.isAdmin) return "Admin";
  if (flags.isManufacturer) return "Manufacturer";
  if (flags.isDistributor) return "Distributor";
  if (flags.isPharmacy) return "Pharmacy";
  return "Public";
}

const EMPTY_FLAGS = {
  isAdmin: false,
  isManufacturer: false,
  isDistributor: false,
  isPharmacy: false,
};

/**
 * Shared role-detection hook backed by ProductRegistry.getRoles(address).
 * Re-checks roles automatically on MetaMask accountsChanged and chainChanged events.
 */
export function useRole(): UseRoleResult {
  const [walletInstalled, setWalletInstalled] = useState<boolean | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [flags, setFlags] = useState(EMPTY_FLAGS);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestSeqRef = useRef(0);
  const addressRef = useRef<string | null>(null);
  addressRef.current = address;

  const loadRolesForAddress = useCallback(async (targetAddress: string | null) => {
    const seq = ++requestSeqRef.current;

    if (!targetAddress) {
      setFlags(EMPTY_FLAGS);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const nextFlags = await fetchWalletRoles(targetAddress);
      if (seq !== requestSeqRef.current) return;
      setFlags(nextFlags);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setFlags(EMPTY_FLAGS);
      setError(decodeContractError(err));
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    const installed = hasInjectedWallet();
    setWalletInstalled(installed);

    if (!installed) {
      setLoading(false);
      return;
    }

    Promise.all([getAuthorizedAccount(), getCurrentChainId()])
      .then(async ([addr, currentChain]) => {
        if (!active) return;
        setAddress(addr);
        setChainId(currentChain);
        await loadRolesForAddress(addr);
      })
      .catch(() => {
        if (active) setLoading(false);
      });

    const ethereum = window.ethereum;
    if (!ethereum?.on) {
      return () => {
        active = false;
      };
    }

    const handleAccountsChanged = (accounts: unknown) => {
      const list = Array.isArray(accounts) ? (accounts as string[]) : [];
      const nextAddr = list.length > 0 ? list[0] : null;
      setAddress(nextAddr);
      setError(null);
      void loadRolesForAddress(nextAddr);
    };

    const handleChainChanged = (rawChainId: unknown) => {
      setChainId(parseChainId(rawChainId));
      setError(null);
      void loadRolesForAddress(addressRef.current);
    };

    ethereum.on("accountsChanged", handleAccountsChanged);
    ethereum.on("chainChanged", handleChainChanged);

    return () => {
      active = false;
      ethereum.removeListener?.("accountsChanged", handleAccountsChanged);
      ethereum.removeListener?.("chainChanged", handleChainChanged);
    };
  }, [loadRolesForAddress]);

  const connect = useCallback(async (): Promise<string | null> => {
    setError(null);
    setConnecting(true);
    try {
      const conn = await connectWallet();
      setWalletInstalled(true);
      setAddress(conn.address);
      setChainId(conn.chainId);
      await loadRolesForAddress(conn.address);
      return conn.address;
    } catch (err) {
      const [addr, currentChain] = await Promise.all([
        getAuthorizedAccount().catch(() => null),
        getCurrentChainId().catch(() => null),
      ]);
      if (addr) {
        setAddress(addr);
        void loadRolesForAddress(addr);
      }
      if (currentChain !== null) setChainId(currentChain);
      setError(decodeContractError(err));
      return null;
    } finally {
      setConnecting(false);
    }
  }, [loadRolesForAddress]);

  const switchToFuji = useCallback(async (): Promise<boolean> => {
    setError(null);
    setSwitching(true);
    try {
      const target = await switchToFujiNetwork();
      setChainId(target);
      await loadRolesForAddress(addressRef.current);
      return true;
    } catch (err) {
      const currentChain = await getCurrentChainId().catch(() => null);
      if (currentChain !== null) setChainId(currentChain);
      setError(decodeContractError(err));
      return false;
    } finally {
      setSwitching(false);
    }
  }, [loadRolesForAddress]);

  const refresh = useCallback(async () => {
    await loadRolesForAddress(addressRef.current);
  }, [loadRolesForAddress]);

  const isWrongNetwork =
    Boolean(address) && chainId !== null && chainId !== FUJI_CHAIN_ID;

  return {
    address,
    role: resolvePrimaryRole(flags),
    isAdmin: flags.isAdmin,
    isManufacturer: flags.isManufacturer,
    isDistributor: flags.isDistributor,
    isPharmacy: flags.isPharmacy,
    loading,
    walletInstalled,
    chainId,
    isWrongNetwork,
    connecting,
    switching,
    error,
    connect,
    switchToFuji,
    refresh,
  };
}
