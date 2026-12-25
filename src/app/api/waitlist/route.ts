import { NextRequest, NextResponse } from "next/server";
import { isSameWaitlistOrigin } from "@/lib/waitlistBoundary";
import { getWaitlistConfig, readSignup, persistSignup, WaitlistInputError } from "@/lib/waitlist";

export const runtime = "nodejs";

function result(status: number, body: { message?: string; error?: string }) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
export async function POST(request: NextRequest) {
  // This is defense-in-depth against browser cross-origin submissions, not a rate limiter.
  if (!isSameWaitlistOrigin(request, new URL(request.nextUrl.href))) return result(403, { error: "Use the VoxAssist waitlist page." });
  const config = getWaitlistConfig();
  if (!config) return result(503, { error: "The private waitlist is not accepting signups yet. No email was saved." });
  let signup;
  try {
    signup = await readSignup(request);
  } catch (error) {
    if (error instanceof WaitlistInputError) return result(error.status, { error: error.message });
    return result(400, { error: "Invalid signup details." });
  }
  const outcome = await persistSignup(config, signup);
  if (outcome !== "accepted") {
    return result(503, { error: "Signup could not be confirmed. Please try again later." });
  }
  // Identical confirmation for a durable new signup or an existing email.
  return result(200, { message: "You're on the waitlist. We'll email you when early access is available." });
}
