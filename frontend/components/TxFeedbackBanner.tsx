"use client";

import { decodeContractError } from "@/lib/registry";
import { FUJI_EXPLORER_URL } from "@/lib/wallet";

export type ActionTxState =
  | { status: "idle" }
  | { status: "signing"; actionLabel: string }
  | { status: "mining"; actionLabel: string; txHash: string }
  | {
      status: "confirmed";
      actionLabel: string;
      txHash: string;
      blockNumber?: number;
    }
  | {
      status: "error";
      actionLabel: string;
      message: string;
      txHash?: string;
    };

export interface SubmittedTx {
  hash: string;
  wait: () => Promise<{ hash?: string; blockNumber?: number } | null>;
}

/** Runs a wallet transaction and tracks signing, mining, confirmed, and error UI state. */
export async function executeTrackedTx(
  actionLabel: string,
  setTxState: (state: ActionTxState) => void,
  submitFn: () => Promise<SubmittedTx>
): Promise<{
  ok: boolean;
  txHash?: string;
  blockNumber?: number;
  error?: string;
}> {
  let submittedHash: string | undefined;
  try {
    setTxState({ status: "signing", actionLabel });
    const tx = await submitFn();
    submittedHash = tx.hash;

    setTxState({ status: "mining", actionLabel, txHash: tx.hash });
    const receipt = await tx.wait();
    const finalHash = receipt?.hash || tx.hash;

    setTxState({
      status: "confirmed",
      actionLabel,
      txHash: finalHash,
      blockNumber: receipt?.blockNumber,
    });
    return { ok: true, txHash: finalHash, blockNumber: receipt?.blockNumber };
  } catch (err) {
    const message = decodeContractError(err);
    setTxState({
      status: "error",
      actionLabel,
      message,
      txHash: submittedHash,
    });
    return { ok: false, txHash: submittedHash, error: message };
  }
}

export function TxFeedbackBanner({ tx }: { tx: ActionTxState }) {
  if (tx.status === "idle") return null;

  if (tx.status === "signing") {
    return (
      <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        Waiting for wallet signature ({tx.actionLabel})...
      </div>
    );
  }

  if (tx.status === "mining") {
    return (
      <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        <p className="font-medium">
          {tx.actionLabel} submitted — waiting for Fuji confirmation...
        </p>
        <a
          href={`${FUJI_EXPLORER_URL}/tx/${tx.txHash}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-block break-all font-mono text-xs underline"
        >
          {tx.txHash}
        </a>
      </div>
    );
  }

  if (tx.status === "confirmed") {
    return (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
        <p className="font-semibold">
          {tx.actionLabel} confirmed on Avalanche Fuji
          {tx.blockNumber !== undefined ? ` (Block #${tx.blockNumber})` : ""}
        </p>
        <a
          href={`${FUJI_EXPLORER_URL}/tx/${tx.txHash}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1.5 inline-block break-all font-mono text-xs font-medium text-emerald-800 underline hover:text-emerald-950"
        >
          View transaction on Fuji Explorer →
        </a>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
      <p className="font-semibold">{tx.actionLabel} failed</p>
      <p className="mt-1">{tx.message}</p>
      {tx.txHash && (
        <a
          href={`${FUJI_EXPLORER_URL}/tx/${tx.txHash}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1.5 inline-block break-all font-mono text-xs underline"
        >
          View failed tx on Fuji Explorer →
        </a>
      )}
    </div>
  );
}
