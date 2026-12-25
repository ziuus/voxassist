import type { Metadata } from "next";
import { ServiceWorkerPrivacyReset } from "@/components/ServiceWorkerPrivacyReset";
import "./globals.css";

export const metadata: Metadata = {
  title: "VoxAssist — Early access",
  description: "Help shape a voice-to-notes research prototype for routine clinic administration. Invite-only early access.",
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
