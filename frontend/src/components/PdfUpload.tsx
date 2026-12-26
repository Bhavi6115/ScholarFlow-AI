"use client";

import { useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";
import { FileText, FileUp, Loader2, UploadCloud, X } from "lucide-react";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "http://127.0.0.1:8000"
).replace(/\/$/, "");

export type UploadResponse = {
  id?: number;
  paper_id?: number;
  title?: string;
  filename?: string;
  format?: string;
  uploaded?: boolean;
  segment_count?: number;
  character_count?: number;
  abstract?: string;
  [key: string]: unknown;
};

type Props = {
  onUploaded?: (document: UploadResponse) => void | Promise<void>;
};

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".pdf", ".docx"];

export default function UploadPaper({ onUploaded }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  function validateFile(file: File): string {
    const name = file.name.toLowerCase();
    if (!ALLOWED_EXTENSIONS.some((extension) => name.endsWith(extension))) {
      return "Choose a PDF or DOCX file.";
    }
    if (file.size > MAX_FILE_BYTES) {
      return "The file is larger than 20 MB. Choose a smaller document.";
    }
    if (file.size === 0) {
      return "The selected file is empty.";
    }
    return "";
  }

  function selectFile(file?: File) {
    if (!file) return;
    const validationMessage = validateFile(file);
    setError(validationMessage);
    setSuccess("");
    setSelectedFile(validationMessage ? null : file);
    if (inputRef.current) inputRef.current.value = "";
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    selectFile(event.target.files?.[0]);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    selectFile(event.dataTransfer.files?.[0]);
  }

  async function handleUpload() {
    if (!selectedFile || uploading) return;
    const validationMessage = validateFile(selectedFile);
    if (validationMessage) {
      setError(validationMessage);
      return;
    }

    setUploading(true);
    setError("");
    setSuccess("");

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      const response = await fetch(`${API_BASE}/api/v1/papers/upload`, {
        method: "POST",
        body: formData,
        headers: { Accept: "application/json" },
      });
      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(String(payload?.detail || payload?.message || `Upload failed (${response.status}).`));
      }

      const uploaded = payload as UploadResponse;
      setSuccess(`${uploaded.title || uploaded.filename || selectedFile.name} was uploaded successfully.`);
      setSelectedFile(null);
      await onUploaded?.(uploaded);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Could not upload this document.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className="workspace-upload-panel">
      <div className="workspace-upload-copy">
        <span className="eyebrow">UPLOAD RESEARCH</span>
        <h2>Bring your own paper</h2>
        <p>Upload a research paper to extract its text, investigate its methodology and findings, and compare it with another uploaded paper.</p>
        <div className="workspace-upload-meta">
          <span><FileText size={14} /> PDF or DOCX</span>
          <span>Maximum 20 MB</span>
        </div>
      </div>

      <div className="workspace-upload-controls">
        <div
          className={`workspace-dropzone ${dragging ? "is-dragging" : ""} ${selectedFile ? "has-file" : ""}`}
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); inputRef.current?.click(); } }}
          aria-label="Choose a PDF or DOCX research paper"
        >
          <input ref={inputRef} type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={handleInputChange} hidden />
          <div className="workspace-drop-icon"><UploadCloud size={23} /></div>
          {selectedFile ? (
            <><strong>{selectedFile.name}</strong><span>{(selectedFile.size / (1024 * 1024)).toFixed(2)} MB · Ready to upload</span></>
          ) : (
            <><strong>Drop your paper here</strong><span>or browse your device</span></>
          )}
        </div>
        <div className="workspace-upload-actions">
          <button type="button" className="primary-button" onClick={() => void handleUpload()} disabled={!selectedFile || uploading}>
            {uploading ? <Loader2 size={16} className="spin" /> : <FileUp size={16} />}
            {uploading ? "Uploading…" : "Upload paper"}
          </button>
          {selectedFile && <button type="button" className="secondary-button" onClick={() => { setSelectedFile(null); setError(""); }} disabled={uploading}><X size={15} /> Clear</button>}
        </div>
        {error && <p className="workspace-upload-message is-error" role="alert">{error}</p>}
        {success && <p className="workspace-upload-message is-success" role="status">{success}</p>}
        <p className="workspace-upload-footnote">Text-based PDFs and DOCX files are supported. Scanned or image-only PDFs require OCR support in the backend.</p>
      </div>
    </section>
  );
}
