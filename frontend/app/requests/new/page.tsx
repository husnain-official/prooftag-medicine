import { Suspense } from "react";
import { NewRequestClient } from "@/components/NewRequestClient";

export default function NewRequestPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
          Loading request form...
        </div>
      }
    >
      <NewRequestClient />
    </Suspense>
  );
}
