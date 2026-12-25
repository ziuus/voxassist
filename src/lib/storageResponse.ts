import { NextResponse } from "next/server";
import { StorageUnavailableError } from "./storageSafety";

export function storageFailure(error: unknown): NextResponse | undefined {
  if (error instanceof StorageUnavailableError) {
    return NextResponse.json({ error: "Storage unavailable; try again later." }, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}

export function withStorageResponse<Args extends unknown[]>(handler: (...args: Args) => Promise<NextResponse>) {
  return async (...args: Args): Promise<NextResponse> => {
    try {
      return await handler(...args);
    } catch (error) {
      const response = storageFailure(error);
      if (response) return response;
      throw error;
    }
  };
}
