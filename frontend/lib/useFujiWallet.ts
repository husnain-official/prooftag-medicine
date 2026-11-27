"use client";

import { useCallback, useEffect, useState } from "react";
import { FUJI_CHAIN_ID } from "./contract";
import { decodeContractError } from "./registry";
import {
  connectWallet,
  getAuthorizedAccount,
  getCurrentChainId,
  hasInjectedWallet,
  parseChainId,
  switchToFujiNetwork,
} from "./wallet";

export interface FujiWalletState {
  /** null until client mount, then true if window.ethereum exists. */
  walletInstalled: boolean | null;
  walletAddress: string | null;
  chainId: number | null;
  isWrongNetwork: boolean;
  connecting: boolean;
  switching: boolean;
  walletError: string | null;
  setWalletError: (msg: string | null) => void;
  connect: () => Promise<string | null>;
  switchToFuji: () => Promise<boolean>;
}

/**
 * Shared client wallet hook for /manufacturer and /admin.
 * Tracks wallet installation, connected account, and live Fuji (43113) network state.
 */
export function useFujiWallet(options?: {
  onAccountChange?: (nextAddress: string | null) => void;
}): FujiWalletState {
  const [walletInstalled, setWalletInstalled] = useState<boolean | null>(null);
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);

  const onAccountChange = options?.onAccountChange;

  useEffect(() => {
    const installed = hasInjectedWallet();
    setWalletInstalled(installed);
    if (!installed) return;

    Promise.all([getAuthorizedAccount(), getCurrentChainId()])
      .then(([addr, currentChain]) => {
        setWalletAddress(addr);
        setChainId(currentChain);
        onAccountChange?.(addr);
      })
      .catch(() => {});

    const ethereum = window.ethereum;
    if (!ethereum?.on) return;

    const handleAccountsChanged = (accounts: unknown) => {
      const list = Array.isArray(accounts) ? (accounts as string[]) : [];
      const nextAddr = list.length > 0 ? list[0] : null;
      setWalletAddress(nextAddr);
      setWalletError(null);
      onAccountChange?.(nextAddr);
    };

    const handleChainChanged = (rawChainId: unknown) => {
      const parsed = parseChainId(rawChainId);
      setChainId(parsed);
      setWalletError(null);
    };

    ethereum.on("accountsChanged", handleAccountsChanged);
    ethereum.on("chainChanged", handleChainChanged);

    return () => {
      ethereum.removeListener?.("accountsChanged", handleAccountsChanged);
      ethereum.removeListener?.("chainChanged", handleChainChanged);
    };
  }, [onAccountChange]);

  const connect = useCallback(async (): Promise<string | null> => {
    setWalletError(null);
    setConnecting(true);
    try {
      const conn = await connectWallet();
      setWalletInstalled(true);
      setWalletAddress(conn.address);
      setChainId(conn.chainId);
      onAccountChange?.(conn.address);
      return conn.address;
    } catch (err) {
      // Refresh actual account/chain in case account connected before user rejected network switch
      const [addr, currentChain] = await Promise.all([
        getAuthorizedAccount().catch(() => null),
        getCurrentChainId().catch(() => null),
      ]);
      if (addr) setWalletAddress(addr);
      if (currentChain !== null) setChainId(currentChain);
      setWalletError(decodeContractError(err));
      return null;
    } finally {
      setConnecting(false);
    }
  }, [onAccountChange]);

  const switchToFuji = useCallback(async (): Promise<boolean> => {
    setWalletError(null);
    setSwitching(true);
    try {
      const target = await switchToFujiNetwork();
      setChainId(target);
      return true;
    } catch (err) {
      const currentChain = await getCurrentChainId().catch(() => null);
      if (currentChain !== null) setChainId(currentChain);
      setWalletError(decodeContractError(err));
      return false;
    } finally {
      setSwitching(false);
    }
  }, []);

  const isWrongNetwork =
    Boolean(walletAddress) && chainId !== null && chainId !== FUJI_CHAIN_ID;

  return {
    walletInstalled,
    walletAddress,
    chainId,
    isWrongNetwork,
    connecting,
    switching,
    walletError,
    setWalletError,
    connect,
    switchToFuji,
  };
}
