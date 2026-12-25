"use client";

import { useEffect } from "react";
import { resetLegacyVoxCache } from "@/lib/privacyCache";

export function ServiceWorkerPrivacyReset() {
  useEffect(() => {
    const reset = () => {
      void resetLegacyVoxCache(
        window.location.origin,
        "serviceWorker" in navigator ? navigator.serviceWorker : undefined,
        "caches" in window ? window.caches : undefined,
      );
    };
    reset();
    window.addEventListener("online", reset);
    return () => window.removeEventListener("online", reset);
  }, []);
  return null;
}
