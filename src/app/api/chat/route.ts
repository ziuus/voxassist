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
  } catch (error: any) {
    const unavailable = storageFailure(error);
    if (unavailable) return unavailable;
    console.error("[POST /api/chat] Error:", error);
    return NextResponse.json(
      {
        role: "assistant",
        content:
          "Dr. Vox encountered an unexpected error processing your query. Please verify that your system is running and try again.",
        sources: [],
        provider: "local-deterministic",
        error: error?.message || "Internal error",
      },
      { status: 200 } // Gracefully return 200 with fallback content so chat UI never crashes!
    );
  }
}

export const POST = withRecordingAccess(handlePOST, "demo-only");
