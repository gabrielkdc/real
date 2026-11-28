import type { Metadata } from "next";
import { Suspense } from "react";
import { LiveEmergencyPage } from "@/features/live/components/live-emergency-page";

export const metadata: Metadata = {
  title: "Alerta en vivo",
  robots: { index: false, follow: false },
};

function LiveFallback() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-6 text-sm text-muted">
      Abriendo alerta en vivo…
    </main>
  );
}

// The token is runtime data (no generateStaticParams), so it is read inside Suspense.
export default function LivePage({ params }: PageProps<"/live/[token]">) {
  return (
    <Suspense fallback={<LiveFallback />}>
      {params.then(({ token }) => (
        <LiveEmergencyPage token={token} />
      ))}
    </Suspense>
  );
}
