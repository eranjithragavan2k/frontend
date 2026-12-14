"use client";

import { useState } from "react";

import FormattedResponse from "@/components/ui/FormattedResponse";
import Icon from "@/components/ui/Icon";
import type { ChatResponse } from "@/lib/api";

interface Props {
  connected: boolean;
  geminiConfigured: boolean;
  draft: string;
  onDraftChange: (value: string) => void;
  selectedFile: File | null;
  onFileChange: (file: File | null) => void;
  onSend: (
    message: string,
    previousInteractionId: string | null,
    signal?: AbortSignal,
    file?: File | null,
  ) => Promise<ChatResponse>;
}

export default function FileUploadPanel({
  connected,
  geminiConfigured,
  draft,
  onDraftChange,
  selectedFile,
  onFileChange,
  onSend,
}: Props) {
  const [response, setResponse] = useState<ChatResponse | null>(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const submit = async () => {
    if (!selectedFile || sending) return;
    if (selectedFile.size > 10 * 1024 * 1024) {
      setError("Files must be 10 MB or smaller.");
      return;
    }

    setSending(true);
    setError("");
    setResponse(null);
    try {
      const result = await onSend(draft, null, undefined, selectedFile);
      setResponse(result);
      onFileChange(null);
      onDraftChange("");
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Could not analyze this file.");
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="feature-page">
      <div className="feature-eyebrow">DOCUMENT ANALYSIS</div>
      <h1>File Upload</h1>
      <p className="feature-intro">
        Ask questions, create summaries, mind maps, or MCQs from PDF, Office, text, and image files.
        Files are processed in memory and are not retained by the backend.
      </p>

      <label className={`file-dropzone ${!connected ? "is-disabled" : ""}`}>
        <input
          type="file"
          disabled={!connected || sending}
          accept=".pdf,.docx,.pptx,.xlsx,.txt,.md,.csv,.json,.yaml,.yml,.log,.png,.jpg,.jpeg,.gif,.webp"
          onChange={(event) => {
            onFileChange(event.currentTarget.files?.[0] ?? null);
            event.currentTarget.value = "";
            setError("");
          }}
        />
        <span className="file-drop-icon"><Icon name="upload" size={25} /></span>
        <strong>{selectedFile ? selectedFile.name : "Choose a file from this device"}</strong>
        <span>PDF, DOCX, PPTX, XLSX, text, or common image · maximum 10 MB</span>
        <span className="file-pick-button">Browse files</span>
      </label>

      {selectedFile && (
        <div className="file-analysis-controls">
          <textarea
            value={draft}
            onChange={(event) => onDraftChange(event.target.value)}
            rows={3}
            placeholder="Summarize this document, create MCQs, make a mind map, or ask a question…"
            disabled={sending}
          />
          <div className="flex items-center justify-between gap-3">
            <button type="button" className="text-button" disabled={sending} onClick={() => onFileChange(null)}>
              Remove file
            </button>
            <button
              type="button"
              className="primary-button px-4 py-2 text-sm disabled:opacity-40"
              disabled={!connected || !geminiConfigured || sending}
              onClick={() => void submit()}
            >
              {sending ? "Analyzing…" : "Send"}
            </button>
          </div>
        </div>
      )}

      {!connected && <p className="feature-error">The backend is offline. Start it to analyze files.</p>}
      {connected && !geminiConfigured && <p className="feature-error">Add GEMINI_API_KEY to enable file analysis.</p>}
      {error && <p className="feature-error" role="alert">{error}</p>}
      {response && (
        <article className="file-analysis-result">
          <h2>Analysis</h2>
          <FormattedResponse content={response.reply} />
        </article>
      )}
    </section>
  );
}
