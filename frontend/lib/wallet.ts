import { BrowserProvider, Eip1193Provider, JsonRpcSigner } from "ethers";
import { FUJI_CHAIN_ID } from "./contract";

export const FUJI_RPC_URL =
  process.env.NEXT_PUBLIC_FUJI_RPC_URL ||
  "https://api.avax-test.network/ext/bc/C/rpc";

export const FUJI_EXPLORER_URL = "https://explorer-test.avax.network/c-chain";
export const FUJI_CHAIN_ID_HEX = `0x${FUJI_CHAIN_ID.toString(16)}`; // 0xa86a

export const FUJI_NETWORK_PARAMS = {
  chainId: FUJI_CHAIN_ID_HEX,
  chainName: "Avalanche Fuji C-Chain",
  nativeCurrency: {
    name: "Avalanche",
    symbol: "AVAX",
    decimals: 18,
  },
  rpcUrls: [FUJI_RPC_URL],
  blockExplorerUrls: [FUJI_EXPLORER_URL],
} as const;

export interface EthereumProvider extends Eip1193Provider {
  isMetaMask?: boolean;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
}

declare global {
  interface Window {
    ethereum?: EthereumProvider;
  }
}

export interface WalletConnection {
  provider: BrowserProvider;
  signer: JsonRpcSigner;
  address: string;
  chainId: number;
}

interface RpcErrorLike {
  code?: number | string;
  message?: string;
  data?: {
    originalError?: {
      code?: number | string;
    };
  };
}

function isMissingChainError(err: unknown): boolean {
  const rpcErr = err as RpcErrorLike | undefined;
  if (!rpcErr) return false;
  if (rpcErr.code === 4902 || rpcErr.data?.originalError?.code === 4902) {
    return true;
  }
  return (
    typeof rpcErr.message === "string" &&
    rpcErr.message.toLowerCase().includes("unrecognized chain")
  );
}

function isUserRejection(err: unknown): boolean {
  const rpcErr = err as RpcErrorLike | undefined;
  if (!rpcErr) return false;
  if (
    rpcErr.code === 4001 ||
    rpcErr.code === "ACTION_REJECTED" ||
    rpcErr.data?.originalError?.code === 4001
  ) {
    return true;
  }
  const msg = typeof rpcErr.message === "string" ? rpcErr.message.toLowerCase() : "";
  return msg.includes("user rejected") || msg.includes("user denied");
}

/** Returns true in browsers where an injected EIP-1193 wallet (MetaMask/Core) exists. */
export function hasInjectedWallet(): boolean {
  return typeof window !== "undefined" && Boolean(window.ethereum);
}

/** Parses hex ("0xa86a") or numeric chain ID values returned by EIP-1193 providers. */
export function parseChainId(rawChainId: unknown): number | null {
  if (typeof rawChainId === "number" && Number.isFinite(rawChainId)) {
    return rawChainId;
  }
  if (typeof rawChainId === "string" && rawChainId.trim()) {
    const trimmed = rawChainId.trim();
    const parsed = trimmed.startsWith("0x")
      ? parseInt(trimmed, 16)
      : Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** Returns the injected EIP-1193 wallet provider (MetaMask / Core) or throws. */
export function getEthereumProvider(): EthereumProvider {
  if (typeof window === "undefined" || !window.ethereum) {
    throw new Error(
      "MetaMask not detected. Install MetaMask or Core wallet to connect on Avalanche Fuji."
    );
  }
  return window.ethereum;
}

/** Reads the wallet's current chain ID without prompting the user. */
export async function getCurrentChainId(): Promise<number | null> {
  if (!hasInjectedWallet()) return null;
  try {
    const chainHex = await window.ethereum!.request({ method: "eth_chainId" });
    return parseChainId(chainHex);
  } catch {
    return null;
  }
}

/** Forces the connected wallet onto Avalanche Fuji (chain 43113), adding it if missing. */
export async function ensureFujiNetwork(
  ethereum: EthereumProvider = getEthereumProvider()
): Promise<void> {
  const currentChain = parseChainId(
    await ethereum.request({ method: "eth_chainId" })
  );

  if (currentChain === FUJI_CHAIN_ID) {
    return;
  }

  try {
    await ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: FUJI_CHAIN_ID_HEX }],
    });
  } catch (err) {
    if (isUserRejection(err)) {
      throw new Error(
        "Network switch was rejected. Switch your wallet to Avalanche Fuji (Chain ID 43113) to continue."
      );
    }

    if (!isMissingChainError(err)) {
      throw new Error(
        "Unable to switch network automatically. Please switch your wallet to Avalanche Fuji (Chain ID 43113)."
      );
    }

    try {
      await ethereum.request({
        method: "wallet_addEthereumChain",
        params: [FUJI_NETWORK_PARAMS],
      });
    } catch (addErr) {
      if (isUserRejection(addErr)) {
        throw new Error(
          "Adding Avalanche Fuji network was rejected. Please add or switch to Avalanche Fuji (Chain ID 43113) in your wallet."
        );
      }
      throw new Error(
        "Failed to add Avalanche Fuji network to your wallet. Please add Chain ID 43113 manually."
      );
    }
  }

  const verifiedChain = parseChainId(
    await ethereum.request({ method: "eth_chainId" })
  );
  if (verifiedChain !== FUJI_CHAIN_ID) {
    throw new Error(
      "Wallet is not on Avalanche Fuji (Chain ID 43113). Please switch to Fuji to continue."
    );
  }
}

/** Explicit helper for "Switch to Fuji" UI actions. */
export async function switchToFujiNetwork(): Promise<number> {
  const ethereum = getEthereumProvider();
  await ensureFujiNetwork(ethereum);
  return FUJI_CHAIN_ID;
}

/** Connects MetaMask/Core, switches to Avalanche Fuji, and returns provider, signer, and address. */
export async function connectWallet(): Promise<WalletConnection> {
  const ethereum = getEthereumProvider();

  try {
    await ethereum.request({ method: "eth_requestAccounts" });
  } catch (err) {
    if (isUserRejection(err)) {
      throw new Error("Wallet connection request was rejected in MetaMask.");
    }
    throw err;
  }

  await ensureFujiNetwork(ethereum);

  const provider = new BrowserProvider(ethereum);
  const signer = await provider.getSigner();
  const address = await signer.getAddress();

  return {
    provider,
    signer,
    address,
    chainId: FUJI_CHAIN_ID,
  };
}

/** Checks for an already-authorized wallet account without prompting the user. */
export async function getAuthorizedAccount(): Promise<string | null> {
  if (typeof window === "undefined" || !window.ethereum) {
    return null;
  }
  const accounts = (await window.ethereum.request({
    method: "eth_accounts",
  })) as string[];
  return accounts.length > 0 ? accounts[0] : null;
}

/** Formats an EVM address as 0x1234...abcd for display. */
export function shortenAddress(address: string): string {
  if (!address || address.length < 10) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}
