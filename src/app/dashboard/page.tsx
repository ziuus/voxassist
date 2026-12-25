import { getAllRecordings } from "@/lib/storage";
import { StorageUnavailableError } from "@/lib/storageSafety";
import DashboardClient from "@/components/DashboardClient";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  try {
    const recordings = await getAllRecordings();
    return <DashboardClient recordings={recordings} />;
  } catch (error) {
    if (!(error instanceof StorageUnavailableError)) throw error;
    return <p role="alert">Recordings storage is unavailable. Please try again later.</p>;
  }
}
