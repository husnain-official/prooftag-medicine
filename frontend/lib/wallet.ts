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
  code?: number;
  message?: string;
  data?: {
    originalError?: {
      code?: number;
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

/** Returns the injected EIP-1193 wallet provider (MetaMask / Core) or throws. */
export function getEthereumProvider(): EthereumProvider {
  if (typeof window === "undefined" || !window.ethereum) {
    throw new Error(
      "No EVM wallet detected. Please install MetaMask or Core wallet to continue."
    );
  }
  return window.ethereum;
}

/** Forces the connected wallet onto Avalanche Fuji (chain 43113), adding it if missing. */
export async function ensureFujiNetwork(
  ethereum: EthereumProvider = getEthereumProvider()
): Promise<void> {
  const currentChainHex = (await ethereum.request({
    method: "eth_chainId",
  })) as string;

  if (parseInt(currentChainHex, 16) === FUJI_CHAIN_ID) {
    return;
  }

  try {
    await ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: FUJI_CHAIN_ID_HEX }],
    });
  } catch (err) {
    if (!isMissingChainError(err)) {
      throw err;
    }

    await ethereum.request({
      method: "wallet_addEthereumChain",
      params: [FUJI_NETWORK_PARAMS],
    });

    const updatedChainHex = (await ethereum.request({
      method: "eth_chainId",
    })) as string;

    if (parseInt(updatedChainHex, 16) !== FUJI_CHAIN_ID) {
      await ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: FUJI_CHAIN_ID_HEX }],
      });
    }
  }
}

/** Connects MetaMask/Core, switches to Avalanche Fuji, and returns provider, signer, and address. */
export async function connectWallet(): Promise<WalletConnection> {
  const ethereum = getEthereumProvider();

  await ethereum.request({ method: "eth_requestAccounts" });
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
