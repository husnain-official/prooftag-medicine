import {
  Contract,
  FetchRequest,
  InterfaceAbi,
  JsonRpcProvider,
  Signer,
} from "ethers";
import {
  FUJI_CHAIN_ID,
  PRODUCT_REGISTRY_ABI,
  PRODUCT_REGISTRY_ADDRESS,
} from "./contract";
import { connectWallet, FUJI_RPC_URL } from "./wallet";

/** Mirrors ProductRegistry.sol status enums (Section 5 of spec). */
export enum RegistryStatus {
  Registered = 0,
  Revoked = 1,
}

export enum RiskStatus {
  None = 0,
  Flagged = 1,
  Cleared = 2,
}

export enum RecallStatus {
  None = 0,
  Recalled = 1,
  UnderInvestigation = 2,
}

/** Exact enum-index label tuples matching contracts/ProductRegistry.sol. */
export const REGISTRY_STATUS_LABELS = ["Registered", "Revoked"] as const;
export const RISK_STATUS_LABELS = ["None", "Flagged", "Cleared"] as const;
export const RECALL_STATUS_LABELS = [
  "None",
  "Recalled",
  "Under Investigation",
] as const;

export type StatusLabel =
  | (typeof REGISTRY_STATUS_LABELS)[number]
  | (typeof RISK_STATUS_LABELS)[number]
  | (typeof RECALL_STATUS_LABELS)[number]
  | "Not found";

const STATUS_BADGE_CLASSES: Record<StatusLabel, string> = {
  Registered: "border-emerald-200 bg-emerald-100 text-emerald-800",
  Cleared: "border-emerald-200 bg-emerald-100 text-emerald-800",
  Flagged: "border-amber-200 bg-amber-100 text-amber-800",
  "Under Investigation": "border-amber-200 bg-amber-100 text-amber-800",
  Recalled: "border-red-200 bg-red-100 text-red-800",
  Revoked: "border-red-200 bg-red-100 text-red-800",
  None: "border-slate-200 bg-slate-100 text-slate-700",
  "Not found": "border-slate-300 bg-slate-100 text-slate-700",
};

export interface StatusBadge {
  label: StatusLabel;
  className: string;
}

/** Shared status-to-badge-color helper for consistent badges across all pages. */
export function getStatusBadge(label: StatusLabel): StatusBadge {
  return {
    label,
    className: STATUS_BADGE_CLASSES[label],
  };
}

export function getRegistryStatusBadge(status: RegistryStatus): StatusBadge {
  const label = REGISTRY_STATUS_LABELS[status] ?? "Revoked";
  return getStatusBadge(label);
}

export function getRiskStatusBadge(status: RiskStatus): StatusBadge {
  const label = RISK_STATUS_LABELS[status] ?? "None";
  return getStatusBadge(label);
}

export function getRecallStatusBadge(status: RecallStatus): StatusBadge {
  const label = RECALL_STATUS_LABELS[status] ?? "None";
  return getStatusBadge(label);
}

/** Computes the primary summary badge for a verification lookup result. */
export function getOverallStatusBadge(
  exists: boolean,
  product: ProductRecord | null
): StatusBadge {
  if (!exists || !product) {
    return getStatusBadge("Not found");
  }
  if (product.recallStatus === RecallStatus.Recalled) {
    return getStatusBadge("Recalled");
  }
  if (product.registryStatus === RegistryStatus.Revoked) {
    return getStatusBadge("Revoked");
  }
  if (product.recallStatus === RecallStatus.UnderInvestigation) {
    return getStatusBadge("Under Investigation");
  }
  if (product.riskStatus === RiskStatus.Flagged) {
    return getStatusBadge("Flagged");
  }
  return getStatusBadge("Registered");
}

export interface ProductRecord {
  productId: string;
  manufacturer: string;
  metadataURI: string;
  registeredAt: number;
  registryStatus: RegistryStatus;
  riskStatus: RiskStatus;
  recallStatus: RecallStatus;
}

const CONTRACT_ABI = PRODUCT_REGISTRY_ABI as unknown as InterfaceAbi;

const READ_ONLY_RPC_TIMEOUT_MS = 12_000;

let readOnlyProvider: JsonRpcProvider | null = null;

/** Shared read-only Avalanche Fuji JSON-RPC provider with a 12s timeout (works without any wallet). */
export function getReadOnlyProvider(): JsonRpcProvider {
  if (!readOnlyProvider) {
    const req = new FetchRequest(FUJI_RPC_URL);
    req.timeout = READ_ONLY_RPC_TIMEOUT_MS;
    readOnlyProvider = new JsonRpcProvider(req, FUJI_CHAIN_ID, {
      staticNetwork: true,
    });
  }
  return readOnlyProvider;
}

/** Read-only ProductRegistry contract instance backed by the public Fuji RPC. */
export function getReadOnlyContract(): Contract {
  return new Contract(
    PRODUCT_REGISTRY_ADDRESS,
    CONTRACT_ABI,
    getReadOnlyProvider()
  );
}

/**
 * Signer-backed ProductRegistry contract instance for write transactions.
 * If no signer is supplied, connects MetaMask and forces a switch to Avalanche Fuji.
 */
export async function getWriteContract(signer?: Signer): Promise<{
  contract: Contract;
  signer: Signer;
  address: string;
}> {
  if (signer) {
    const address = await signer.getAddress();
    return {
      contract: new Contract(PRODUCT_REGISTRY_ADDRESS, CONTRACT_ABI, signer),
      signer,
      address,
    };
  }

  const connection = await connectWallet();
  return {
    contract: new Contract(
      PRODUCT_REGISTRY_ADDRESS,
      CONTRACT_ABI,
      connection.signer
    ),
    signer: connection.signer,
    address: connection.address,
  };
}

/** Convenience typed wrapper around ProductRegistry.getProduct(productId). */
export async function fetchProduct(productId: string): Promise<{
  exists: boolean;
  product: ProductRecord | null;
}> {
  const contract = getReadOnlyContract();
  const [exists, raw] = await contract.getProduct(productId);

  if (!exists) {
    return { exists: false, product: null };
  }

  return {
    exists: true,
    product: {
      productId: String(raw.productId),
      manufacturer: String(raw.manufacturer),
      metadataURI: String(raw.metadataURI),
      registeredAt: Number(raw.registeredAt),
      registryStatus: Number(raw.registryStatus) as RegistryStatus,
      riskStatus: Number(raw.riskStatus) as RiskStatus,
      recallStatus: Number(raw.recallStatus) as RecallStatus,
    },
  };
}

/** Checks on-chain via public Fuji RPC whether an address is an approved manufacturer. */
export async function isManufacturerApproved(address: string): Promise<boolean> {
  const contract = getReadOnlyContract();
  return Boolean(await contract.isApprovedManufacturer(address));
}

/** Fetches the contract's admin address via the read-only Fuji RPC provider. */
export async function getContractAdmin(): Promise<string> {
  const contract = getReadOnlyContract();
  return String(await contract.admin());
}

export interface DecodedProductMetadata {
  drugName?: string;
  strength?: string;
  batch?: string;
  expiry?: string;
  image?: string;
  version?: string;
  rawFallback?: string;
}

/** Decodes data:application/json URIs, raw JSON strings, or falls back to raw URI/text. */
export function parseMetadataURI(uri: string): DecodedProductMetadata {
  const trimmed = uri.trim();
  if (!trimmed) return {};

  let jsonText: string | null = null;

  if (trimmed.startsWith("data:application/json")) {
    const commaIdx = trimmed.indexOf(",");
    if (commaIdx !== -1) {
      const header = trimmed.slice(0, commaIdx).toLowerCase();
      const body = trimmed.slice(commaIdx + 1);
      try {
        jsonText = header.includes(";base64")
          ? atob(body)
          : decodeURIComponent(body);
      } catch {
        jsonText = null;
      }
    }
  } else if (trimmed.startsWith("{")) {
    jsonText = trimmed;
  }

  if (jsonText) {
    try {
      const parsed = JSON.parse(jsonText) as Record<string, unknown>;
      return {
        version: typeof parsed.version === "string" ? parsed.version : undefined,
        drugName: typeof parsed.drugName === "string" ? parsed.drugName : undefined,
        strength: typeof parsed.strength === "string" ? parsed.strength : undefined,
        batch: typeof parsed.batch === "string" ? parsed.batch : undefined,
        expiry: typeof parsed.expiry === "string" ? parsed.expiry : undefined,
        image: typeof parsed.image === "string" ? parsed.image : undefined,
      };
    } catch {
      return { rawFallback: trimmed };
    }
  }

  return { rawFallback: trimmed };
}

/** Formats an on-chain Unix seconds timestamp into a human-readable local date string. */
export function formatRegistryTimestamp(unixSeconds: number): string {
  if (!unixSeconds) return "—";
  return new Date(unixSeconds * 1000).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

interface EthersErrorLike {
  code?: string | number;
  reason?: string;
  shortMessage?: string;
  message?: string;
  info?: {
    error?: {
      code?: number;
      message?: string;
    };
  };
}

function sanitizeFallbackMessage(raw: string): string {
  // Strip ethers v6 verbose "(action=..., data=..., version=...)" diagnostic tail
  const trimmed = raw.split(/\s*\((?:action|argument|code|data|info|transaction|version)=/i)[0].trim();
  if (!trimmed || trimmed.includes("0x") && trimmed.length > 140) {
    return "Request failed due to a network or contract error. Please try again.";
  }
  return trimmed.length > 180 ? `${trimmed.slice(0, 177)}...` : trimmed;
}

/** Maps ethers v6, RPC timeout, wallet, and ProductRegistry revert errors into friendly messages. */
export function decodeContractError(err: unknown): string {
  const e = err as EthersErrorLike | undefined;
  if (!e) return "Request failed. Please try again.";

  // Preserve explicit friendly wallet/network messages thrown by lib/wallet.ts
  if (
    err instanceof Error &&
    (err.message.startsWith("MetaMask not detected") ||
      err.message.startsWith("Network switch") ||
      err.message.startsWith("Adding Avalanche Fuji") ||
      err.message.startsWith("Wallet is not on Avalanche Fuji") ||
      err.message.startsWith("Wallet connection request") ||
      err.message.startsWith("Unable to switch network"))
  ) {
    return err.message;
  }

  if (e.code === "ACTION_REJECTED" || e.code === 4001 || e.info?.error?.code === 4001) {
    return "Transaction signature was rejected in your wallet.";
  }

  const rawText = [
    e.reason,
    e.shortMessage,
    e.info?.error?.message,
    e.message,
  ]
    .filter(Boolean)
    .join(" | ");
  const lower = rawText.toLowerCase();

  if (lower.includes("already registered")) {
    return "Duplicate Product ID: this ID is already registered on-chain. ProductRegistry permanently rejects duplicate registrations.";
  }
  if (lower.includes("not an approved manufacturer")) {
    return "Unauthorized wallet: your connected address is not an approved manufacturer on ProductRegistry.";
  }
  if (lower.includes("caller is not admin")) {
    return "Unauthorized wallet: only the contract admin wallet can perform this action.";
  }
  if (lower.includes("zero address")) {
    return "Invalid address: the zero address (0x000...000) cannot be approved.";
  }
  if (lower.includes("empty productid")) {
    return "Product ID cannot be empty.";
  }
  if (lower.includes("product not found")) {
    return "Product ID was not found in the registry.";
  }
  if (lower.includes("insufficient funds")) {
    return "Insufficient Fuji AVAX balance to cover gas fees. Fund your wallet from the Avalanche Fuji faucet.";
  }
  if (lower.includes("user rejected") || lower.includes("user denied")) {
    return "Transaction signature was rejected in your wallet.";
  }
  if (lower.includes("metamask not detected") || lower.includes("no evm wallet")) {
    return "MetaMask not detected. Install MetaMask or Core wallet to continue.";
  }
  if (
    e.code === "TIMEOUT" ||
    e.code === "NETWORK_ERROR" ||
    e.code === "SERVER_ERROR" ||
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    lower.includes("failed to fetch") ||
    lower.includes("network error") ||
    lower.includes("could not coalesce error") ||
    lower.includes("too many requests") ||
    lower.includes("429") ||
    lower.includes("502") ||
    lower.includes("503")
  ) {
    return "Unable to reach Avalanche Fuji RPC (network timeout or temporary RPC error). Please try again.";
  }

  const fallback = e.reason || e.shortMessage || e.message || "Request failed.";
  return sanitizeFallbackMessage(fallback);
}
