import { NextRequest, NextResponse } from "next/server";
import { isWaitlistRouteAllowed } from "@/lib/waitlistBoundary";

export function proxy(request: NextRequest) {
  if (isWaitlistRouteAllowed(request.nextUrl.pathname, request.method)) return NextResponse.next();
  return NextResponse.json({ error: "VoxAssist is invite-only. Only the public waitlist is available." }, {
    status: 404, headers: { "Cache-Control": "no-store" },
  });
}
export const config = { matcher: ["/:path*"] };
