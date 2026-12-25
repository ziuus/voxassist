import type { Metadata } from "next";
import { ServiceWorkerPrivacyReset } from "@/components/ServiceWorkerPrivacyReset";
import "./globals.css";

export const metadata: Metadata = {
  title: "VoxAssist — Voice to structured notes",
  description: "Voice to structured notes for clinic staff. In early development, with invite-only early access.",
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
