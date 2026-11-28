import { ContractTransactionReceipt, EventLog, ZeroAddress } from "ethers";
import { getReadOnlyContract } from "./registry";

export enum RequestType {
  StatusChange = 0,
  CustodyUpdate = 1,
  DiversionReport = 2,
  GeneralComplaint = 3,
  ManufacturerApproval = 4,
  EmergencyRecall = 5,
}

export enum RequestStatus {
  Open = 0,
  UnderReview = 1,
  Approved = 2,
  Rejected = 3,
  Executed = 4,
  Cancelled = 5,
}

export const REQUEST_TYPE_LABELS = [
  "Status Change",
  "Custody Update",
  "Diversion Report",
  "General Complaint",
  "Manufacturer Approval",
  "Emergency Recall",
] as const;

export const REQUEST_STATUS_LABELS = [
  "Open",
  "Under Review",
  "Approved",
  "Rejected",
  "Executed",
  "Cancelled",
] as const;

export type RequestTypeLabel = (typeof REQUEST_TYPE_LABELS)[number];
export type RequestStatusLabel = (typeof REQUEST_STATUS_LABELS)[number];

const REQUEST_STATUS_CLASSES: Record<RequestStatusLabel, string> = {
  Open: "border-blue-200 bg-blue-100 text-blue-800",
  "Under Review": "border-amber-200 bg-amber-100 text-amber-800",
  Approved: "border-emerald-200 bg-emerald-100 text-emerald-800",
  Rejected: "border-red-200 bg-red-100 text-red-800",
  Executed: "border-purple-200 bg-purple-100 text-purple-800",
  Cancelled: "border-slate-300 bg-slate-100 text-slate-700",
};

const REQUEST_TYPE_CLASSES: Record<RequestTypeLabel, string> = {
  "Status Change": "border-indigo-200 bg-indigo-50 text-indigo-800",
  "Custody Update": "border-sky-200 bg-sky-50 text-sky-800",
  "Diversion Report": "border-red-200 bg-red-50 text-red-800",
  "General Complaint": "border-amber-200 bg-amber-50 text-amber-800",
  "Manufacturer Approval": "border-emerald-200 bg-emerald-50 text-emerald-800",
  "Emergency Recall": "border-red-300 bg-red-100 text-red-900",
};

export interface RequestRecord {
  id: number;
  creator: string;
  requestType: RequestType;
  productId: string;
  metadataURI: string;
  status: RequestStatus;
  reviewer: string;
  createdAt: number;
  updatedAt: number;
  decisionNoteURI: string;
}

export interface RequestMetadataPayload {
  version: string;
  title: string;
  description: string;
  evidence: string[];
  locationHint?: string;
  contact?: string;
  requestedChange?: string;
}

export type DecodedRequestMetadata =
  | { ok: true; data: RequestMetadataPayload }
  | { ok: false; fallback: "details unavailable" };

export function getRequestStatusBadge(status: RequestStatus): {
  label: RequestStatusLabel;
  className: string;
} {
  const label = REQUEST_STATUS_LABELS[status] ?? "Open";
  return { label, className: REQUEST_STATUS_CLASSES[label] };
}

export function getRequestTypeBadge(requestType: RequestType): {
  label: RequestTypeLabel;
  className: string;
} {
  const label = REQUEST_TYPE_LABELS[requestType] ?? "General Complaint";
  return { label, className: REQUEST_TYPE_CLASSES[label] };
}

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

const MAX_REQUEST_URI_LENGTH = 4096;
export const REQUESTS_UPDATED_EVENT = "prooftag:requests-updated";

export function notifyRequestsUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(REQUESTS_UPDATED_EVENT));
  }
}

function encodeJsonDataURI(payload: Record<string, unknown>): string {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:application/json;base64,${btoa(binary)}`;
}

/** Encodes structured request metadata into a UTF-8 safe data:application/json;base64,... URI. */
export function encodeRequestMetadataURI(input: {
  title: string;
  description: string;
  evidence: string[];
  locationHint?: string;
  contact?: string;
  requestedChange?: string;
}): string {
  const payload: RequestMetadataPayload = {
    version: "1",
    title: input.title.trim(),
    description: input.description.trim(),
    evidence: input.evidence.map((e) => e.trim()).filter(Boolean),
  };

  if (input.locationHint?.trim()) {
    payload.locationHint = input.locationHint.trim();
  }
  if (input.contact?.trim()) {
    payload.contact = input.contact.trim();
  }
  if (input.requestedChange?.trim()) {
    payload.requestedChange = input.requestedChange.trim();
  }

  return encodeJsonDataURI(payload as unknown as Record<string, unknown>);
}

/** Encodes an optional admin decision note as a JSON data URI (empty string when blank). */
export function encodeDecisionNoteURI(note: string): string {
  const trimmed = note.trim();
  if (!trimmed) return "";

  const uri = encodeJsonDataURI({ version: "1", note: trimmed });
  if (new TextEncoder().encode(uri).length > MAX_REQUEST_URI_LENGTH) {
    throw new Error(
      `Decision note exceeds the ${MAX_REQUEST_URI_LENGTH}-byte on-chain URI limit.`
    );
  }
  return uri;
}

function decodeBase64Utf8(base64Str: string): string {
  const binary = atob(base64Str);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/** Safely parses a request metadataURI into plain-text fields or returns "details unavailable". */
export function decodeRequestMetadataURI(uri: string): DecodedRequestMetadata {
  const trimmed = uri.trim();
  if (!trimmed) {
    return { ok: false, fallback: "details unavailable" };
  }

  let jsonText: string | null = null;

  try {
    if (trimmed.startsWith("data:application/json")) {
      const commaIdx = trimmed.indexOf(",");
      if (commaIdx === -1) {
        return { ok: false, fallback: "details unavailable" };
      }
      const header = trimmed.slice(0, commaIdx).toLowerCase();
      const body = trimmed.slice(commaIdx + 1);
      jsonText = header.includes(";base64")
        ? decodeBase64Utf8(body)
        : decodeURIComponent(body);
    } else if (trimmed.startsWith("{")) {
      jsonText = trimmed;
    } else {
      return { ok: false, fallback: "details unavailable" };
    }

    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      typeof parsed.title !== "string" ||
      typeof parsed.description !== "string"
    ) {
      return { ok: false, fallback: "details unavailable" };
    }

    const evidence = Array.isArray(parsed.evidence)
      ? parsed.evidence.filter((v): v is string => typeof v === "string" && v.trim().length > 0)
      : [];

    return {
      ok: true,
      data: {
        version: typeof parsed.version === "string" ? parsed.version : "1",
        title: parsed.title,
        description: parsed.description,
        evidence,
        locationHint:
          typeof parsed.locationHint === "string" ? parsed.locationHint : undefined,
        contact: typeof parsed.contact === "string" ? parsed.contact : undefined,
        requestedChange:
          typeof parsed.requestedChange === "string"
            ? parsed.requestedChange
            : undefined,
      },
    };
  } catch {
    return { ok: false, fallback: "details unavailable" };
  }
}

/** Safely extracts plain text from an optional decisionNoteURI (supports JSON data URI or plain string). */
export function decodeDecisionNote(uri: string): string | null {
  const trimmed = uri.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("data:application/json")) {
    const commaIdx = trimmed.indexOf(",");
    if (commaIdx !== -1) {
      try {
        const header = trimmed.slice(0, commaIdx).toLowerCase();
        const body = trimmed.slice(commaIdx + 1);
        const text = header.includes(";base64")
          ? decodeBase64Utf8(body)
          : decodeURIComponent(body);
        const parsed = JSON.parse(text) as Record<string, unknown>;
        if (typeof parsed.note === "string") return parsed.note;
        if (typeof parsed.decisionNote === "string") return parsed.decisionNote;
        if (typeof parsed.reason === "string") return parsed.reason;
      } catch {
        return trimmed;
      }
    }
  }
  return trimmed;
}

function mapRawRequest(raw: {
  id: bigint | number;
  creator: string;
  requestType: bigint | number;
  productId: string;
  metadataURI: string;
  status: bigint | number;
  reviewer: string;
  createdAt: bigint | number;
  updatedAt: bigint | number;
  decisionNoteURI: string;
}): RequestRecord {
  return {
    id: Number(raw.id),
    creator: String(raw.creator),
    requestType: Number(raw.requestType) as RequestType,
    productId: String(raw.productId),
    metadataURI: String(raw.metadataURI),
    status: Number(raw.status) as RequestStatus,
    reviewer: String(raw.reviewer),
    createdAt: Number(raw.createdAt),
    updatedAt: Number(raw.updatedAt),
    decisionNoteURI: String(raw.decisionNoteURI),
  };
}

/** Fetches a single request by ID via public Fuji RPC (no wallet needed). */
export async function fetchRequestById(requestId: number): Promise<RequestRecord> {
  const contract = getReadOnlyContract();
  const raw = await contract.getRequest(requestId);
  return mapRawRequest(raw);
}

/** Fetches total request count via public Fuji RPC. */
export async function fetchRequestCount(): Promise<number> {
  const contract = getReadOnlyContract();
  return Number(await contract.getRequestCount());
}

/**
 * Fetches all on-chain requests newest-first by batching getRequest(id)
 * calls in parallel chunks so large inboxes do not saturate public RPC.
 */
export async function fetchAllRequests(batchSize = 10): Promise<RequestRecord[]> {
  const total = await fetchRequestCount();
  if (total <= 0) return [];

  const size = Math.max(1, batchSize);
  const descendingIds: number[] = [];
  for (let id = total; id >= 1; id--) {
    descendingIds.push(id);
  }

  const results: RequestRecord[] = [];
  for (let start = 0; start < descendingIds.length; start += size) {
    const chunk = descendingIds.slice(start, start + size);
    const batch = await Promise.all(chunk.map((id) => fetchRequestById(id)));
    results.push(...batch);
  }

  return results.sort((a, b) => b.id - a.id);
}

/** Counts currently Open requests using batched public RPC reads. */
export async function fetchOpenRequestCount(batchSize = 10): Promise<number> {
  const all = await fetchAllRequests(batchSize);
  return all.filter((req) => req.status === RequestStatus.Open).length;
}

/** Fetches all requests created by a wallet via getRequestsByCreator, newest first. */
export async function fetchRequestsByCreatorAddress(
  creator: string
): Promise<RequestRecord[]> {
  const contract = getReadOnlyContract();
  const list = (await contract.getRequestsByCreator(creator)) as Array<
    Parameters<typeof mapRawRequest>[0]
  >;
  return list.map(mapRawRequest).sort((a, b) => b.id - a.id);
}

/** Extracts the newly minted requestId from a createRequest transaction receipt. */
export function extractCreatedRequestId(
  receipt: ContractTransactionReceipt | null
): number | null {
  if (!receipt) return null;
  const contract = getReadOnlyContract();
  for (const log of receipt.logs) {
    if (log instanceof EventLog && log.eventName === "RequestCreated") {
      return Number(log.args.requestId);
    }
    try {
      const parsed = contract.interface.parseLog({
        topics: [...log.topics],
        data: log.data,
      });
      if (parsed?.name === "RequestCreated") {
        return Number(parsed.args.requestId);
      }
    } catch {
      // Ignore unrelated logs
    }
  }
  return null;
}

export function isEmptyReviewer(reviewer: string): boolean {
  return !reviewer || reviewer === ZeroAddress;
}
