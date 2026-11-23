"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import Link from "next/link";

interface ReportTemplate {
  id: string;
  name: string;
  fields: string[];
  isDefault: boolean;
  userId?: string | null;
}

const PRESET_TEMPLATES = [
  {
    name: "SOAP Progress Note",
    fields: ["subjective", "objective", "assessment", "plan", "billingCodes"],
  },
  {
    name: "Cardiology Assessment",
    fields: ["chiefComplaint", "cardiovascularExamination", "ecgFindings", "vitalSigns", "assessment", "diagnosis", "treatmentPlan", "medications", "followUp"],
  },
  {
    name: "Emergency Triage Note",
    fields: ["triageCategory", "primarySurvey", "vitalSigns", "acuteIntervention", "disposition"],
  },
  {
    name: "Pediatric Consultation",
    fields: ["chiefComplaint", "developmentalMilestones", "immunizationStatus", "examination", "assessment", "plan"],
  },
];

const DEFAULT_FIELDS = [
  "chiefComplaint",
  "symptoms",
  "medicalHistory",
  "examination",
  "assessment",
  "diagnosis",
  "treatmentPlan",
  "medications",
  "followUp",
];

export default function ReportTemplatesPage() {
  const [templates, setTemplates] = useState<ReportTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", fields: DEFAULT_FIELDS, isDefault: false });

  const fetchTemplates = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/report-templates");
      if (!res.ok) throw new Error("Failed to load templates");
      const data = await res.json();
      setTemplates(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to fetch templates");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTemplates();
  }, []);

  const showNotification = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(null), 3000);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!form.name.trim()) {
      setErrorMessage("Template name is required.");
      return;
    }
    if (form.fields.length === 0) {
      setErrorMessage("At least one template field is required.");
      return;
    }

    setErrorMessage(null);
    try {
      const method = editingId ? "PATCH" : "POST";
      const url = editingId ? `/api/report-templates/${editingId}` : "/api/report-templates";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || "Failed to save template");
      }

      setShowForm(false);
      setEditingId(null);
      setForm({ name: "", fields: DEFAULT_FIELDS, isDefault: false });
      showNotification(editingId ? "Template updated successfully" : "Template created successfully");
      await fetchTemplates();
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to save template");
    }
  };

  const handleEdit = (tpl: ReportTemplate) => {
    setEditingId(tpl.id);
    setForm({ name: tpl.name, fields: tpl.fields, isDefault: tpl.isDefault });
    setErrorMessage(null);
    setShowForm(true);
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Delete template "${name}"?`)) return;

    try {
      const res = await fetch(`/api/report-templates/${id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete template");
      showNotification("Template deleted");
      await fetchTemplates();
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to delete template");
    }
  };

  const handlePresetSelect = (preset: { name: string; fields: string[] }) => {
    setForm({
      name: preset.name,
      fields: [...preset.fields],
      isDefault: false,
    });
    setEditingId(null);
    setShowForm(true);
  };

  const openCreateForm = () => {
    setEditingId(null);
    setForm({ name: "", fields: DEFAULT_FIELDS, isDefault: false });
    setErrorMessage(null);
    setShowForm(true);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8 px-4 py-8">
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Link
                href="/settings"
                className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition"
              >
                ← Back to Settings
              </Link>
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Report Templates
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Configure structured clinical fields used by Dr. Vox during consultation synthesis
            </p>
          </div>
          <button
            onClick={openCreateForm}
            className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white font-medium text-sm hover:opacity-90 active:scale-95 transition shadow-sm"
          >
            + New Template
          </button>
        </div>

        {statusMessage && (
          <motion.div
            initial={{ opacity: 0, y: -5 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-sm font-medium"
          >
            ✓ {statusMessage}
          </motion.div>
        )}

        {errorMessage && (
          <motion.div
            initial={{ opacity: 0, y: -5 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 text-sm font-medium"
          >
            ⚠️ {errorMessage}
          </motion.div>
        )}
      </motion.div>

      {/* Preset Quick Actions */}
      <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02]">
        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2.5">
          Quick Preset Blueprints
        </div>
        <div className="flex flex-wrap gap-2">
          {PRESET_TEMPLATES.map((preset) => (
            <button
              key={preset.name}
              onClick={() => handlePresetSelect(preset)}
              className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-white/30 transition shadow-2xs"
            >
              + {preset.name}
            </button>
          ))}
        </div>
      </div>

      {/* Templates List */}
      <div className="space-y-3">
        {loading && templates.length === 0 ? (
          <div className="py-12 text-center text-slate-400 dark:text-slate-500 text-sm">
            Loading templates...
          </div>
        ) : templates.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-slate-200 dark:border-white/10 rounded-2xl text-slate-400 dark:text-slate-500 text-sm">
            No report templates configured yet. Click "+ New Template" or choose a preset above.
          </div>
        ) : (
          templates.map((tpl) => (
            <motion.div
              key={tpl.id}
              layout
              className="group p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] shadow-xs hover:border-slate-300 dark:hover:border-white/20 transition flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-2 max-w-xl">
                <div className="flex items-center gap-2.5">
                  <span className="font-semibold text-slate-900 dark:text-white text-base">
                    {tpl.name}
                  </span>
                  {tpl.isDefault && (
                    <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700">
                      Default
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {tpl.fields.map((f) => (
                    <span
                      key={f}
                      className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400 font-mono"
                    >
                      {f}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                <button
                  onClick={() => handleEdit(tpl)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition"
                >
                  Edit
                </button>
                <button
                  onClick={() => handleDelete(tpl.id, tpl.name)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition"
                >
                  Delete
                </button>
              </div>
            </motion.div>
          ))
        )}
      </div>

      {/* Modal / Slide-over Dialog */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                {editingId ? "Edit Template" : "New Report Template"}
              </h2>
              <button
                onClick={() => setShowForm(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-sm font-medium"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Template Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Standard Consultation"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white/30 transition"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Clinical Fields (Comma-separated)
                </label>
                <textarea
                  rows={4}
                  required
                  value={form.fields.join(", ")}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      fields: e.target.value
                        .split(",")
                        .map((f) => f.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="chiefComplaint, symptoms, examination, assessment..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 text-slate-900 dark:text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white/30 transition"
                />
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  Dr. Vox formats report generation using these specific clinical headers.
                </p>
              </div>

              <label className="flex items-center gap-2.5 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isDefault}
                  onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 dark:border-white/20 text-slate-900 dark:text-emerald-500 focus:ring-0"
                />
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Set as default consultation template
                </span>
              </label>

              <div className="flex items-center justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-sm font-semibold bg-slate-900 dark:bg-emerald-600 text-white hover:opacity-90 active:scale-95 transition shadow-sm"
                >
                  {editingId ? "Save Changes" : "Create Template"}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </div>
  );
}
