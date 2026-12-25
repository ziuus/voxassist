import { getAllRecordings } from "@/lib/storage";
import { getRuntimeConfig } from "@/lib/env";
import { StorageUnavailableError } from "@/lib/storageSafety";
import DashboardClient from "@/components/DashboardClient";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  if (!getRuntimeConfig().demoMode) return <p role="alert">The dashboard requires the unfinished authenticated storage integration. Use fictional local demo mode for testing.</p>;
  try {
    const recordings = await getAllRecordings();
    return <DashboardClient recordings={recordings} />;
  } catch (error) {
    if (!(error instanceof StorageUnavailableError)) throw error;
    return <p role="alert">Recordings storage is unavailable. Please try again later.</p>;
  }
}
