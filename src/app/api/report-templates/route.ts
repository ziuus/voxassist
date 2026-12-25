import { withRecordingAccess } from "@/lib/recordingAccess";
import { storageFailure } from "@/lib/storageResponse";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase";
import {
  getAllTemplates,
  createTemplate,
} from "@/lib/templateStorage";

async function getUserId(): Promise<string | null> {
  try {
    const session = await getServerSession(authOptions);
    if ((session?.user as any)?.id) {
      return (session?.user as any).id;
    }
  } catch {
    // NextAuth session resolution failed or not configured
  }

  try {
    const supabase = getSupabase();
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      if (data?.session?.user?.id) {
        return data.session.user.id;
      }
    }
  } catch {
    // Supabase auth not configured
  }

  return null;
}

// GET: List all templates (supports ?default=true)
async function handleGET(req: NextRequest) {
  try {
    const userId = await getUserId();
    const url = new URL(req.url);
    const onlyDefault = url.searchParams.get("default") === "true";

    const templates = await getAllTemplates({ userId, onlyDefault });
    return NextResponse.json(templates);
  } catch (error: any) {
    const unavailable = storageFailure(error);
    if (unavailable) return unavailable;
    console.error("[GET /api/report-templates] Error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to fetch report templates" },
      { status: 500 }
    );
  }
}

// POST: Create a new template
async function handlePOST(req: NextRequest) {
  try {
    const userId = await getUserId();
    const body = await req.json();
    const { name, fields, isDefault } = body;

    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json(
        { error: "Template name is required" },
        { status: 400 }
      );
    }

    if (!fields || !Array.isArray(fields) || fields.length === 0) {
      return NextResponse.json(
        { error: "Template must contain at least one field" },
        { status: 400 }
      );
    }

    const template = await createTemplate({
      name,
      fields,
      isDefault: !!isDefault,
      userId,
    });

    return NextResponse.json(template, { status: 201 });
  } catch (error: any) {
    const unavailable = storageFailure(error);
    if (unavailable) return unavailable;
    console.error("[POST /api/report-templates] Error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to create template" },
      { status: 400 }
    );
  }
}

export const GET = withRecordingAccess(handleGET, "demo-only");
export const POST = withRecordingAccess(handlePOST, "demo-only");
