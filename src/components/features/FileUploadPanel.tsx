"use client";

import { useState } from "react";
import type { ChangeEvent } from "react";

import Icon from "@/components/ui/Icon";
import { uploadFile } from "@/lib/api";

interface LocalFile {
  id: string;
  name: string;
  size: number;
  type: string;
  preview: string;
  status: "uploading" | "uploaded" | "failed";
}

interface Props {
  connected: boolean;
}

function formatSize(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export default function FileUploadPanel({ connected }: Props) {
  const [files, setFiles] = useState<LocalFile[]>([]);
  const [error, setError] = useState("");

  const addFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    setError("");
    if (!connected) {
      setError("Start the FRIDAY backend before uploading files.");
      event.target.value = "";
      return;
    }

    const pending = selected.map((file) => ({
      id: `${file.name}-${file.lastModified}-${Math.random().toString(36).slice(2)}`,
      name: file.name,
      size: file.size,
      type: file.type || "Unknown file type",
      preview: "",
      status: "uploading" as const,
    }));
    setFiles((current) => [...pending, ...current]);
    event.target.value = "";

    for (const [index, file] of selected.entries()) {
      const pendingFile = pending[index];
      if (!pendingFile) continue;
      if (file.size > 10 * 1024 * 1024) {
        setFiles((current) => current.map((item) => item.id === pendingFile.id ? { ...item, status: "failed" } : item));
        setError(`${file.name} is larger than the 10 MB upload limit.`);
        continue;
      }
      try {
        const uploaded = await uploadFile(file);
        setFiles((current) => current.map((item) => item.id === pendingFile.id ? {
          ...item,
          name: uploaded.file_name,
          size: uploaded.size_bytes,
          type: uploaded.content_type,
          preview: uploaded.text_preview ?? "",
          status: "uploaded",
        } : item));
      } catch (uploadError) {
        setFiles((current) => current.map((item) => item.id === pendingFile.id ? { ...item, status: "failed" } : item));
        setError(uploadError instanceof Error ? uploadError.message : `Could not upload ${file.name}.`);
      }
    }
  };

  return (
    <section className="feature-page">
      <div className="feature-eyebrow">LOCAL FILE WORKSPACE</div>
      <h1>File Upload</h1>
      <p className="feature-intro">
        Send files to the FRIDAY backend for a size and type check, with a preview for small text files.
      </p>

      <label className={`file-dropzone ${!connected ? "is-disabled" : ""}`}>
        <input type="file" multiple disabled={!connected} onChange={(event) => void addFiles(event)} />
        <span className="file-drop-icon"><Icon name="upload" size={25} /></span>
        <strong>Choose files from this device</strong>
        <span>Any file type · maximum 10 MB per file</span>
        <span className="file-pick-button">Browse files</span>
      </label>
      {!connected && <p className="feature-error">The backend is offline. Start it to upload files.</p>}

      {error && <p className="feature-error" role="alert">{error}</p>}
      {files.length > 0 && (
        <div className="file-list">
          <div className="file-list-heading">
            <span>{files.length} selected {files.length === 1 ? "file" : "files"}</span>
            <button className="text-button" onClick={() => setFiles([])}>
              Clear all
            </button>
          </div>
          {files.map((file) => (
            <article className="file-row" key={file.id}>
              <Icon name="file" size={19} className="file-row-icon" />
              <div className="file-row-main">
                <strong>{file.name}</strong>
                <span>{formatSize(file.size)} · {file.type}</span>
                <span className={`file-upload-status ${file.status}`}>{file.status === "uploading" ? "Uploading to FRIDAY…" : file.status === "uploaded" ? "Received by backend" : "Upload failed"}</span>
                {file.preview && <pre className="file-preview">{file.preview.slice(0, 700)}</pre>}
              </div>
              <button
                className="icon-button"
                aria-label={`Remove ${file.name}`}
                onClick={() => setFiles((current) => current.filter((item) => item.id !== file.id))}
              >
                <Icon name="close" size={16} />
              </button>
            </article>
          ))}
        </div>
      )}

      <p className="feature-footnote">
        The backend processes files in memory and does not save them. Text previews are shown only for text files up to 512 KB.
      </p>
    </section>
  );
}
