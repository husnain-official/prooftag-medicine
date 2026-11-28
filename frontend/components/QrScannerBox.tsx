"use client";

import { useEffect } from "react";
import { extractProductId } from "@/lib/registry";

interface QrScannerBoxProps {
  open: boolean;
  elementId?: string;
  onScanSuccess: (productId: string) => void;
  onClose: () => void;
  onError: (message: string) => void;
}

function formatCameraError(err: unknown): string {
  const name =
    typeof err === "object" && err !== null && "name" in err
      ? String((err as { name: unknown }).name)
      : "";
  const msg = err instanceof Error ? err.message : String(err || "");
  const combined = `${name} ${msg}`.toLowerCase();

  if (
    combined.includes("notallowed") ||
    combined.includes("permission") ||
    combined.includes("denied")
  ) {
    return "Camera permission was denied. Allow camera access in your browser settings or type the Product ID manually.";
  }
  if (
    combined.includes("notfound") ||
    combined.includes("no camera") ||
    combined.includes("requested device not found") ||
    combined.includes("overconstrained")
  ) {
    return "No compatible camera was found on this device. Enter the Product ID manually instead.";
  }
  if (combined.includes("notreadable") || combined.includes("trackstart")) {
    return "Camera is currently in use by another app. Close it and try again, or enter the Product ID manually.";
  }
  if (
    combined.includes("mediadevices") ||
    combined.includes("insecure") ||
    combined.includes("https")
  ) {
    return "Camera access requires HTTPS or localhost. Enter the Product ID manually instead.";
  }

  return msg || "Could not start camera scanner. Enter the Product ID manually.";
}

export function QrScannerBox({
  open,
  elementId = "prooftag-qr-reader",
  onScanSuccess,
  onClose,
  onError,
}: QrScannerBoxProps) {
  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let instance: InstanceType<typeof import("html5-qrcode").Html5Qrcode> | null =
      null;
    let stopped = false;

    async function stopAndClear() {
      if (!instance || stopped) return;
      stopped = true;
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
      } catch {
        // Ignore stop errors if stream already closed.
      }
      try {
        instance.clear();
      } catch {
        // Ignore DOM cleanup errors.
      }
    }

    async function startScanner() {
      try {
        if (
          typeof navigator === "undefined" ||
          !navigator.mediaDevices?.getUserMedia
        ) {
          throw new Error(
            "Camera mediaDevices API is unavailable in this browser/context."
          );
        }

        const { Html5Qrcode } = await import("html5-qrcode");
        if (cancelled) return;

        instance = new Html5Qrcode(elementId);

        let handledScan = false;
        await instance.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            if (handledScan || cancelled) return;
            const extracted = extractProductId(decodedText);
            if (!extracted) return;

            handledScan = true;
            onScanSuccess(extracted);
            void stopAndClear().finally(() => {
              if (!cancelled) {
                onClose();
              }
            });
          },
          () => {
            // Per-frame decode misses are expected while aiming the camera.
          }
        );

        if (cancelled) {
          await stopAndClear();
        }
      } catch (err) {
        await stopAndClear();
        if (!cancelled) {
          onError(formatCameraError(err));
          onClose();
        }
      }
    }

    void startScanner();

    return () => {
      cancelled = true;
      void stopAndClear();
    };
  }, [open, elementId, onScanSuccess, onClose, onError]);

  if (!open) return null;

  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-900 p-4 text-white">
      <div className="mb-3 flex items-center justify-between text-xs text-slate-300">
        <span>Point your camera at a ProofTag QR code</span>
        <button
          type="button"
          onClick={onClose}
          className="rounded bg-slate-800 px-2.5 py-1 font-medium text-white hover:bg-slate-700"
        >
          Close
        </button>
      </div>
      <div
        id={elementId}
        className="mx-auto max-w-sm overflow-hidden rounded-lg bg-black"
      />
    </div>
  );
}
