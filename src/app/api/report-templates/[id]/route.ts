import { withRecordingAccess } from "@/lib/recordingAccess";
import { storageFailure } from "@/lib/storageResponse";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase";
import {
  getTemplateById,
  updateTemplate,
  deleteTemplate,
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

type RouteContext = {
  params: Promise<{ id: string }>;
};

// GET: Retrieve a specific template
async function handleGET(req: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const template = await getTemplateById(id);

    if (!template) {
      return NextResponse.json({ error: "Template not found" }, { status: 404 });
    }

    return NextResponse.json(template);
  } catch (error: any) {
    const unavailable = storageFailure(error);
    if (unavailable) return unavailable;
    return NextResponse.json(
      { error: error?.message || "Failed to retrieve template" },
      { status: 500 }
    );
  }
}

// PATCH: Update a template
async function handlePATCH(req: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const userId = await getUserId();
    const body = await req.json();
    const { name, fields, isDefault } = body;

    const updated = await updateTemplate(
      id,
      {
        name,
        fields,
        isDefault,
      },
      userId
    );

    if (!updated) {
      return NextResponse.json(
        { error: "Template not found or update failed" },
        { status: 404 }
      );
    }

    return NextResponse.json(updated);
  } catch (error: any) {
    const unavailable = storageFailure(error);
    if (unavailable) return unavailable;
    console.error("[PATCH /api/report-templates/[id]] Error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update template" },
      { status: 400 }
    );
  }
}

// DELETE: Delete a template
async function handleDELETE(req: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const userId = await getUserId();

    const success = await deleteTemplate(id, userId);
    if (!success) {
      return NextResponse.json(
        { error: "Template not found or could not be deleted" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, id });
  } catch (error: any) {
    const unavailable = storageFailure(error);
    if (unavailable) return unavailable;
    console.error("[DELETE /api/report-templates/[id]] Error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to delete template" },
      { status: 400 }
    );
  }
}

export const GET = withRecordingAccess(handleGET, "demo-only");
export const PATCH = withRecordingAccess(handlePATCH, "demo-only");
export const DELETE = withRecordingAccess(handleDELETE, "demo-only");
