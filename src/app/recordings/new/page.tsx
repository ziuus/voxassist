"use client";

import { useState, useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import AudioRecorder from "@/components/AudioRecorder";

type InputMethod = "record" | "upload";
type TranscriptionMode = "gemini-live" | "server" | "browser";

function getDefaultTranscriptionMode(): TranscriptionMode {
  return "gemini-live";
}

function isBrowserTranscriptionSupported(): boolean {
  if (typeof window === "undefined") return true; // Assume supported during SSR
  return typeof WebAssembly !== "undefined";
}

export default function NewRecordingPage() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [inputMethod, setInputMethod] = useState<InputMethod>("record");
  const [title, setTitle] = useState("");
  const [patientName, setPatientName] = useState("");
  const [doctorName, setDoctorName] = useState("");
  const [medicalSpecialty, setMedicalSpecialty] = useState("General Practice");
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [browserTranscript, setBrowserTranscript] = useState("");
  const [transcriptionMode, setTranscriptionMode] = useState<TranscriptionMode>(getDefaultTranscriptionMode);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [browserSupported, setBrowserSupported] = useState(true);

  // Client-side initialization
  useEffect(() => {
    setMounted(true);
    setBrowserSupported(isBrowserTranscriptionSupported());
    setTranscriptionMode("gemini-live");
    
    // Load default names from settings
    try {
      const stored = localStorage.getItem("voxassist_settings");
      if (stored) {
        const settings = JSON.parse(stored);
        if (settings.defaultDoctorName) {
          setDoctorName(settings.defaultDoctorName);
        }
        if (settings.defaultPatientName) {
          setPatientName(settings.defaultPatientName);
        }
      }
    } catch (err) {
      console.error("Failed to load default names:", err);
    }
  }, []);

  const handleRecordingComplete = useCallback((blob: Blob) => {
    setAudioBlob(blob);
  }, []);

  const handleTranscriptReady = useCallback((transcript: string) => {
    console.log("[NewRecording] Transcript ready:", transcript);
    setBrowserTranscript(transcript);
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setUploadedFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const audioSource = inputMethod === "record" ? audioBlob : uploadedFile;

    if (!audioSource) {
      setError(
        inputMethod === "record"
          ? "Please record an audio first."
          : "Please select an audio file to upload."
      );
      return;
    }

    if (audioSource.size > 10 * 1024 * 1024) {
      setError("Audio must be at most 10 MiB.");
      return;
    }

    setIsSubmitting(true);

    try {
      const formData = new FormData();
      formData.append("title", title || "Untitled Recording");
      if (patientName) formData.append("patientName", patientName);
      if (doctorName) formData.append("doctorName", doctorName);
      if (medicalSpecialty) formData.append("medicalSpecialty", medicalSpecialty);
      
      
      // Always require local transcription - no server fallback
      if (!browserTranscript.trim() && transcriptionMode === "browser") {
        setError("Please enable transcription and speak during recording.");
        setIsSubmitting(false);
        return;
      }
      
      if (browserTranscript.trim()) {
        formData.append("transcript", browserTranscript.trim());
      }

      const fileName =
        inputMethod === "upload" && uploadedFile
          ? uploadedFile.name
          : "recording.webm";
      formData.append("audio", audioSource, fileName);

      const res = await fetch("/api/recordings", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "Failed to create recording");
      }

      const recording = (await res.json()) as { id: string };
      router.push(`/recordings/${recording.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <div className="liquid-glass rounded-3xl p-8">
        <p className="text-xs uppercase tracking-[0.3em] text-teal-600 dark:text-teal-400">
          New session
        </p>
        <h1 className="text-3xl sm:text-4xl font-semibold text-slate-900 dark:text-white">
          Create a new recording
        </h1>
        <p className="text-slate-600 dark:text-slate-400 mt-2">
          Record a conversation or upload an existing audio file to generate a
          medical report.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="liquid-glass rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Session details
            </h2>
            <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
              Optional metadata
            </span>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Recording title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Follow-up consultation – John Doe"
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 px-4 py-3 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-400"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Patient name
              </label>
              <input
                type="text"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="Patient name"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 px-4 py-3 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-400"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Doctor name
              </label>
              <input
                type="text"
                value={doctorName}
                onChange={(e) => setDoctorName(e.target.value)}
                placeholder="Doctor name"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 px-4 py-3 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-400"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Medical specialty
            </label>
            <select
              value={medicalSpecialty}
              onChange={(e) => setMedicalSpecialty(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 px-4 py-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-400 appearance-none"
            >
              {[
                "General Practice",
                "Internal Medicine",
                "Pediatrics",
                "Orthopedics",
                "Psychiatry",
                "Cardiology",
                "Dermatology",
                "Obstetrics & Gynecology",
                "Oncology",
                "Veterinary Medicine",
              ].map((specialty) => (
                <option key={specialty} value={specialty}>
                  {specialty}
                </option>
              ))}
            </select>
          </div>
        </section>

        <section className="liquid-glass rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Audio input</h2>
            <span className="text-xs text-slate-400 dark:text-slate-500">
              Max 25MB per file
            </span>
          </div>

          <div className="flex gap-2 rounded-full bg-white/50 dark:bg-slate-800/50 p-1">
            {(["record", "upload"] as InputMethod[]).map((method) => (
              <button
                key={method}
                type="button"
                onClick={() => {
                  setInputMethod(method);
                  setAudioBlob(null);
                  setUploadedFile(null);
                  setBrowserTranscript("");
                }}
                className={`flex-1 rounded-full py-2 text-sm font-semibold transition ${
                  inputMethod === method
                    ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {method === "record" ? "Record audio" : "Upload file"}
              </button>
            ))}
          </div>

          {inputMethod === "record" ? (
            <div className="space-y-4 py-4">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-800/50 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400">
                  Transcription source
                </p>
                <div className="mt-2 flex gap-2 rounded-full bg-white/50 dark:bg-slate-900/50 p-1">
                  {(["gemini-live", "browser", "server"] as TranscriptionMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={mode === "browser" && !browserSupported}
                      onClick={() => {
                        setTranscriptionMode(mode);
                        setBrowserTranscript("");
                      }}
                      className={`flex-1 rounded-full py-2 text-xs sm:text-sm font-semibold transition ${
                        transcriptionMode === mode
                          ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow"
                          : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                      } ${mode === "browser" && !browserSupported ? "opacity-40 cursor-not-allowed" : ""}`}
                    >
                      {mode === "gemini-live"
                        ? "Gemini 3.5 Live"
                        : mode === "browser"
                          ? "Web Speech"
                          : "Server AI"}
                    </button>
                  ))}
                </div>
              </div>

              <AudioRecorder
                onRecordingComplete={handleRecordingComplete}
                transcriptionMode={transcriptionMode}
                onTranscriptReady={handleTranscriptReady}
              />

              {browserTranscript && (
                <div className="rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/30 p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                      Captured Transcript
                    </span>
                    <span className="text-xs text-emerald-600 dark:text-emerald-400">Ready for medical report</span>
                  </div>
                  <p className="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                    {browserTranscript}
                  </p>
                </div>
              )}

              {mounted && transcriptionMode === "gemini-live" && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Google Gemini 3.5 Transcribe Live: Real-time, streaming 16kHz PCM transcription via Live API.
                </p>
              )}
              {mounted && transcriptionMode === "browser" && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Browser transcription using Web Speech API. Works in Chrome/Edge.
                </p>
              )}
              {mounted && transcriptionMode === "server" && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  External transcription is currently disabled. Use fictional local demo data only.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                Audio file
              </label>
              <input
                type="file"
                accept="audio/wav,audio/mpeg,audio/ogg,audio/flac,audio/webm,audio/mp4,.wav,.mp3,.ogg,.flac,.webm,.m4a,.mp4"
                onChange={handleFileChange}
                className="block w-full text-sm text-slate-500 dark:text-slate-400 file:mr-4 file:rounded-full file:border-0 file:bg-slate-900 dark:file:bg-white file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white dark:file:text-slate-900 hover:file:bg-slate-800 dark:hover:file:bg-slate-200"
              />
              <p className="text-xs text-slate-400 dark:text-slate-500">
                Supported formats: MP3, WAV, M4A, WEBM, OGG, FLAC.
              </p>
              {uploadedFile && (
                <p className="text-sm text-emerald-600 dark:text-emerald-400">
                  Selected: {uploadedFile.name} (
                  {(uploadedFile.size / 1024 / 1024).toFixed(1)} MB)
                </p>
              )}
            </div>
          )}
        </section>

        {error && (
          <div className="rounded-2xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 px-4 py-3 text-sm text-red-700 dark:text-red-400">
            {error}
          </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => router.back()}
            className="flex-1 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 px-4 py-3 text-sm font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-white dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="flex-1 rounded-2xl bg-slate-900 dark:bg-white px-4 py-3 text-sm font-semibold text-white dark:text-slate-900 shadow-soft transition hover:bg-slate-800 dark:hover:bg-slate-100 disabled:bg-slate-400 dark:disabled:bg-slate-600"
          >
            {isSubmitting ? "Saving…" : "Save & Continue"}
          </button>
        </div>
      </form>
    </div>
  );
}
