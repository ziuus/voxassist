import { withRecordingAccess } from "@/lib/recordingAccess";
import { NextRequest, NextResponse } from "next/server";
import { storageFailure } from "@/lib/storageResponse";
import { executeChatTurn } from "@/lib/assistant";

async function handlePOST(req: NextRequest) {
  try {
    const body = await req.json();
    const messages = body.messages;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json(
        { error: "Valid messages array is required" },
        { status: 400 }
      );
    }

    const response = await executeChatTurn(messages);
    return NextResponse.json(response);
  } catch (error) {
    const unavailable = storageFailure(error);
    if (unavailable) return unavailable;
    console.error("[POST /api/chat] Unavailable");
    return NextResponse.json(
      {
        role: "assistant",
        content:
          "Dr. Vox encountered an unexpected error processing your query. Please verify that your system is running and try again.",
        sources: [],
        providerStatus: "unavailable",
        error: "Unable to complete chat request",
      },
      { status: 500 }
    );
  }
}

export const POST = withRecordingAccess(handlePOST, "demo-only");
