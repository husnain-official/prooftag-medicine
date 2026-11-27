import { Suspense } from "react";
import { VerifyClient } from "@/components/VerifyClient";

export default function VerifyPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
          Loading verification tool...
        </div>
      }
    >
      <VerifyClient />
    </Suspense>
  );
}
