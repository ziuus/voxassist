import fs from "fs";
import path from "path";
import { ReportTemplate, CreateReportTemplateInput } from "./types";
import { getSupabase } from "./supabase";
import { getRuntimeConfig } from "./env";
import { requireDemoStorage, StorageUnavailableError } from "./storageSafety";

function templatesFile() {
  requireDemoStorage();
  return path.join(process.cwd(), "data", "demo", "templates.json");
}

const DEFAULT_SEEDED_TEMPLATES: ReportTemplate[] = [
  {
    id: "tpl_standard_consultation",
    userId: null,
    name: "Standard Clinical Consultation",
    fields: [
      "chiefComplaint",
      "symptoms",
      "medicalHistory",
      "examination",
      "assessment",
      "diagnosis",
      "treatmentPlan",
      "medications",
      "followUp",
    ],
    isDefault: true,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
  },
  {
    id: "tpl_soap_note",
    userId: null,
    name: "SOAP Progress Note",
    fields: [
      "subjective",
      "objective",
      "assessment",
      "plan",
      "billingCodes",
    ],
    isDefault: false,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
  },
  {
    id: "tpl_cardiology",
    userId: null,
    name: "Cardiology Assessment",
    fields: [
      "chiefComplaint",
      "cardiovascularExamination",
      "ecgFindings",
      "vitalSigns",
      "assessment",
      "diagnosis",
      "treatmentPlan",
      "medications",
      "followUp",
    ],
    isDefault: false,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
  },
  {
    id: "tpl_emergency_triage",
    userId: null,
    name: "Emergency Triage & Acute Care",
    fields: [
      "triageCategory",
      "primarySurvey",
      "vitalSigns",
      "acuteIntervention",
      "disposition",
    ],
    isDefault: false,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
  },
];

function ensureDir() {
  const directory = path.dirname(templatesFile());
  if (!fs.existsSync(directory)) {
    fs.mkdirSync(directory, { recursive: true });
  }
}

function readLocalTemplates(): ReportTemplate[] {
  ensureDir();
  try {
    if (!fs.existsSync(templatesFile())) {
      writeLocalTemplates(DEFAULT_SEEDED_TEMPLATES);
      return DEFAULT_SEEDED_TEMPLATES;
    }
    const raw = fs.readFileSync(templatesFile(), "utf-8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
    throw new StorageUnavailableError();
  } catch {
    throw new StorageUnavailableError();
  }
}

function writeLocalTemplates(templates: ReportTemplate[]) {
  ensureDir();
  fs.writeFileSync(templatesFile(), JSON.stringify(templates, null, 2), "utf-8");
}

function generateId(): string {
  return `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function useLocal(): boolean {
  const config = getRuntimeConfig();
  return config.demoMode;
}

function mapSupabaseTemplate(raw: any): ReportTemplate {
  return {
    id: raw.id,
    name: raw.name,
    fields: Array.isArray(raw.fields) ? raw.fields : [],
    isDefault: !!raw.is_default,
    userId: raw.user_id || null,
    createdAt: raw.created_at || new Date().toISOString(),
    updatedAt: raw.updated_at || new Date().toISOString(),
  };
}

export function validateTemplateFields(fields: any): string[] {
  if (!Array.isArray(fields) || fields.length === 0) {
    throw new Error("Template must contain at least one valid field.");
  }
  const cleanFields = fields
    .map((f) => (typeof f === "string" ? f.trim() : ""))
    .filter((f) => f.length > 0);
  
  if (cleanFields.length === 0) {
    throw new Error("Template must contain at least one non-empty field name.");
  }

  // Remove duplicates while preserving order
  return Array.from(new Set(cleanFields));
}

export function validateTemplateName(name: any): string {
  if (typeof name !== "string" || !name.trim()) {
    throw new Error("Template name is required.");
  }
  const trimmed = name.trim();
  if (trimmed.length > 100) {
    throw new Error("Template name must not exceed 100 characters.");
  }
  return trimmed;
}

export async function getAllTemplates(options?: {
  userId?: string | null;
  onlyDefault?: boolean;
}): Promise<ReportTemplate[]> {
  const userId = options?.userId;
  const onlyDefault = options?.onlyDefault;

  if (!useLocal()) {
    const supabase = getSupabase();
    if (supabase) {
      try {
        let query = supabase.from("report_templates").select("*");
        if (onlyDefault) {
          query = query.eq("is_default", true);
        } else if (!userId) {
          query = query.or("user_id.is.null,is_default.eq.true");
        }

        const { data, error } = await query.order("created_at", { ascending: false });
        if (!error && data) {
          return data.map(mapSupabaseTemplate);
        }
      } catch {
        throw new StorageUnavailableError();
      }
    }
  }

  if (!useLocal()) throw new StorageUnavailableError();

  // Local demo storage
  let templates = readLocalTemplates();
  if (onlyDefault) {
    templates = templates.filter((t) => t.isDefault);
    if (templates.length === 0) {
      return [DEFAULT_SEEDED_TEMPLATES[0]];
    }
    return templates;
  }

  if (userId) {
    templates = templates.filter((t) => !t.userId || t.userId === userId);
  }

  return templates;
}

export async function getTemplateById(id: string): Promise<ReportTemplate | null> {
  if (!useLocal()) {
    const supabase = getSupabase();
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from("report_templates")
          .select("*")
          .eq("id", id)
          .maybeSingle();
        if (!error) {
          return data ? mapSupabaseTemplate(data) : null;
        }
      } catch {
        throw new StorageUnavailableError();
      }
    }
  }

  if (!useLocal()) throw new StorageUnavailableError();
  const templates = readLocalTemplates();
  return templates.find((t) => t.id === id) || null;
}

export async function getDefaultTemplate(userId?: string | null): Promise<ReportTemplate> {
  const templates = await getAllTemplates({ userId, onlyDefault: true });
  if (templates.length > 0) {
    return templates[0];
  }
  return DEFAULT_SEEDED_TEMPLATES[0];
}

export async function createTemplate(input: CreateReportTemplateInput): Promise<ReportTemplate> {
  const name = validateTemplateName(input.name);
  const fields = validateTemplateFields(input.fields);
  const isDefault = !!input.isDefault;
  const userId = input.userId || null;
  const now = new Date().toISOString();

  if (!useLocal()) {
    const supabase = getSupabase();
    if (supabase) {
      try {
        if (isDefault) {
          if (userId) {
            await supabase
              .from("report_templates")
              .update({ is_default: false })
              .eq("user_id", userId)
              .eq("is_default", true);
          } else {
            await supabase
              .from("report_templates")
              .update({ is_default: false })
              .is("user_id", null)
              .eq("is_default", true);
          }
        }

        const { data, error } = await supabase
          .from("report_templates")
          .insert({
            user_id: userId,
            name,
            fields,
            is_default: isDefault,
          })
          .select()
          .single();

        if (!error && data) {
          return mapSupabaseTemplate(data);
        }
      } catch {
        throw new StorageUnavailableError();
      }
    }
  }

  // Local demo storage handling
  if (!useLocal()) throw new StorageUnavailableError();
  const templates = readLocalTemplates();
  if (isDefault) {
    for (const t of templates) {
      if (!userId || t.userId === userId || !t.userId) {
        t.isDefault = false;
      }
    }
  }

  const newTemplate: ReportTemplate = {
    id: generateId(),
    userId,
    name,
    fields,
    isDefault,
    createdAt: now,
    updatedAt: now,
  };

  templates.unshift(newTemplate);
  writeLocalTemplates(templates);
  return newTemplate;
}

export async function updateTemplate(
  id: string,
  updates: Partial<Omit<ReportTemplate, "id" | "createdAt">>,
  userId?: string | null
): Promise<ReportTemplate | null> {
  const name = updates.name !== undefined ? validateTemplateName(updates.name) : undefined;
  const fields = updates.fields !== undefined ? validateTemplateFields(updates.fields) : undefined;
  const isDefault = updates.isDefault !== undefined ? !!updates.isDefault : undefined;
  const now = new Date().toISOString();

  if (!useLocal()) {
    const supabase = getSupabase();
    if (supabase) {
      try {
        if (isDefault) {
          if (userId) {
            await supabase
              .from("report_templates")
              .update({ is_default: false })
              .eq("user_id", userId)
              .eq("is_default", true)
              .neq("id", id);
          } else {
            await supabase
              .from("report_templates")
              .update({ is_default: false })
              .is("user_id", null)
              .eq("is_default", true)
              .neq("id", id);
          }
        }

        const payload: any = { updated_at: now };
        if (name !== undefined) payload.name = name;
        if (fields !== undefined) payload.fields = fields;
        if (isDefault !== undefined) payload.is_default = isDefault;

        let query = supabase.from("report_templates").update(payload).eq("id", id);
        if (userId) query = query.eq("user_id", userId);

        const { data, error } = await query.select().single();
        if (!error && data) {
          return mapSupabaseTemplate(data);
        }
      } catch {
        throw new StorageUnavailableError();
      }
    }
  }

  // Local demo storage update
  if (!useLocal()) throw new StorageUnavailableError();
  const templates = readLocalTemplates();
  const index = templates.findIndex((t) => t.id === id);
  if (index === -1) {
    return null;
  }

  if (isDefault) {
    for (const t of templates) {
      if (t.id !== id && (!userId || t.userId === userId || !t.userId)) {
        t.isDefault = false;
      }
    }
  }

  templates[index] = {
    ...templates[index],
    ...(name !== undefined ? { name } : {}),
    ...(fields !== undefined ? { fields } : {}),
    ...(isDefault !== undefined ? { isDefault } : {}),
    updatedAt: now,
  };

  writeLocalTemplates(templates);
  return templates[index];
}

export async function deleteTemplate(id: string, userId?: string | null): Promise<boolean> {
  if (!useLocal()) {
    const supabase = getSupabase();
    if (supabase) {
      try {
        let query = supabase.from("report_templates").delete().eq("id", id);
        if (userId) query = query.eq("user_id", userId);
        const { error } = await query;
        if (!error) return true;
      } catch {
        throw new StorageUnavailableError();
      }
    }
  }

  if (!useLocal()) throw new StorageUnavailableError();
  const templates = readLocalTemplates();
  const index = templates.findIndex((t) => t.id === id);
  if (index === -1) return false;

  const wasDefault = templates[index].isDefault;
  templates.splice(index, 1);

  // If deleted template was default, make another one default if available
  if (wasDefault && templates.length > 0) {
    templates[0].isDefault = true;
  }

  writeLocalTemplates(templates);
  return true;
}
