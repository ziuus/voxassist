import type { Metadata } from "next";
import { ServiceWorkerPrivacyReset } from "@/components/ServiceWorkerPrivacyReset";
import "./globals.css";
import "./clinical-example.css";

export const metadata: Metadata = {
  title: "VoxAssist — Clinical conversations to draft notes",
  description: "Clinical documentation drafts for clinician review. In development; invite-only early access requests.",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ServiceWorkerPrivacyReset />
        {children}
      </body>
    </html>
  );
}
