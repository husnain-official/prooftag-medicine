import { Contract, InterfaceAbi, JsonRpcProvider, Signer } from "ethers";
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

let readOnlyProvider: JsonRpcProvider | null = null;

/** Shared read-only Avalanche Fuji JSON-RPC provider (works without any wallet). */
export function getReadOnlyProvider(): JsonRpcProvider {
  if (!readOnlyProvider) {
    readOnlyProvider = new JsonRpcProvider(FUJI_RPC_URL, FUJI_CHAIN_ID, {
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

/** Maps ethers v6 / ProductRegistry revert errors into user-friendly messages. */
export function decodeContractError(err: unknown): string {
  const e = err as EthersErrorLike | undefined;
  if (!e) return "Transaction failed. Please try again.";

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

  return e.reason || e.shortMessage || e.message || "Transaction failed.";
}
