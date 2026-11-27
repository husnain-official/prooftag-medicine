import type { Metadata } from "next";
import "./globals.css";
import { Header } from "@/components/Header";
import { PRODUCT_REGISTRY_ADDRESS } from "@/lib/contract";
import { FUJI_EXPLORER_URL } from "@/lib/wallet";

export const metadata: Metadata = {
  title: "ProofTag Medicine — Pharmaceutical Verification Registry",
  description:
    "Shared on-chain pharmaceutical product identity and status registry on Avalanche Fuji C-Chain.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col">
        <Header />

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
          {children}
        </main>

        <footer className="border-t border-slate-200 bg-white">
          <div className="mx-auto flex max-w-5xl flex-col items-start justify-between gap-2 px-4 py-4 text-xs text-slate-500 sm:flex-row sm:items-center">
            <p>
              ProofTag Medicine · Digital record verification only — does not
              alone prove physical authenticity.
            </p>
            <a
              href={`${FUJI_EXPLORER_URL}/address/${PRODUCT_REGISTRY_ADDRESS}`}
              target="_blank"
              rel="noreferrer"
              className="font-mono text-slate-600 underline hover:text-slate-900"
            >
              Contract: {PRODUCT_REGISTRY_ADDRESS.slice(0, 8)}...
              {PRODUCT_REGISTRY_ADDRESS.slice(-6)}
            </a>
          </div>
        </footer>
      </body>
    </html>
  );
}
