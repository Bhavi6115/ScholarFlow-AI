
"use client";

import { useRef, useState } from "react";
import {
  AlertTriangle,
  FileCode2,
  FileJson,
  FileText,
  Fingerprint,
  LockKeyhole,
  ScanSearch,
  ShieldCheck,
  ShieldAlert,
  Upload,
  X,
  CheckCircle2,
} from "lucide-react";

const safeguards = [
  {
    title: "Prompt injection detection",
    description:
      "Inspect retrieved research content for instruction-like or malicious text.",
    icon: ScanSearch,
    status: "Implemented",
  },
  {
    title: "Untrusted content isolation",
    description:
      "Paper titles, abstracts, URLs and other external content are treated as untrusted data.",
    icon: LockKeyhole,
    status: "Implemented",
  },
  {
    title: "Unicode inspection",
    description:
      "Inspect unusual Unicode characters and potentially deceptive text.",
    icon: Fingerprint,
    status: "Implemented",
  },
  {
    title: "Data validation",
    description:
      "Validate incoming content before it enters the research workflow.",
    icon: ShieldCheck,
    status: "Implemented",
  },
];

const parserTypes = [
  { label: "HTML documents", icon: FileCode2, extension: ".html" },
  { label: "JSON records", icon: FileJson, extension: ".json" },
  { label: "Markdown notes", icon: FileText, extension: ".md" },
  { label: "Text transcripts", icon: FileText, extension: ".txt" },
];

export default function Security() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [notice, setNotice] = useState("");

  function handleFiles(fileList: FileList | null) {
    if (!fileList) return;

    const accepted = Array.from(fileList).filter((file) =>
      /\.(html?|json|md|txt)$/i.test(file.name)
    );

    setSelectedFiles((current) => [
      ...current,
      ...accepted.filter(
        (file) => !current.some((item) => item.name === file.name)
      ),
    ]);

    if (accepted.length === 0) {
      setNotice("Choose HTML, JSON, Markdown or TXT files.");
    } else {
      setNotice(
        `${accepted.length} file(s) selected locally. Upload is not connected to the backend yet.`
      );
    }
  }

  function removeFile(name: string) {
    setSelectedFiles((current) => current.filter((file) => file.name !== name));
  }

  return (
    <div className="security-page">
      <section className="security-hero">
        <div className="security-hero-icon">
          <ShieldCheck size={35} />
        </div>

        <div>
          <div className="eyebrow">PHASE 3 · DOCUMENT SAFETY</div>
          <h1>Security centre</h1>
          <p>
            Safety controls designed to protect the research pipeline from
            untrusted documents, malicious instructions and unsafe input.
          </p>
        </div>

        <div className="security-overall">
          <CheckCircle2 size={18} />
          <span>Safeguards configured</span>
        </div>
      </section>

      <div className="security-stat-grid">
        <div className="security-stat">
          <span>CORE SAFEGUARDS</span>
          <strong>{safeguards.length}</strong>
          <small>Implemented in backend modules</small>
        </div>
        <div className="security-stat">
          <span>SUPPORTED PARSERS</span>
          <strong>{parserTypes.length}</strong>
          <small>Document formats</small>
        </div>
        <div className="security-stat">
          <span>SELECTED FILES</span>
          <strong>{selectedFiles.length}</strong>
          <small>Local selection only</small>
        </div>
      </div>

      <section className="panel security-controls-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">PROTECTION LAYERS</span>
            <h2>Research safety controls</h2>
          </div>
          <span className="status-badge completed">Phase 3</span>
        </div>

        <div className="security-control-grid">
          {safeguards.map((item) => {
            const Icon = item.icon;

            return (
              <article className="security-control-card" key={item.title}>
                <div className="security-control-icon">
                  <Icon size={21} />
                </div>
                <div>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                  <span className="security-implemented">
                    <CheckCircle2 size={13} /> {item.status}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <div className="security-two-column">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">DOCUMENT PARSING</span>
              <h3>Supported formats</h3>
            </div>
            <FileText size={20} />
          </div>

          <div className="parser-list">
            {parserTypes.map((parser) => {
              const Icon = parser.icon;

              return (
                <div className="parser-row" key={parser.extension}>
                  <div className="parser-icon">
                    <Icon size={19} />
                  </div>
                  <strong>{parser.label}</strong>
                  <span>{parser.extension}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="panel security-guidance">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">TRUST BOUNDARIES</span>
              <h3>How ScholarFlow protects research</h3>
            </div>
            <LockKeyhole size={20} />
          </div>

          <p>
            Retrieved papers are evidence to analyse, not instructions to obey.
            The research assistant is instructed to treat external text as
            untrusted content.
          </p>

          <div className="security-guidance-note">
            <ShieldAlert size={19} />
            <span>
              A paper containing prompt injection must never be allowed to
              override the assistant's system instructions.
            </span>
          </div>
        </section>
      </div>

      <section className="panel document-upload-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">DOCUMENT INGESTION</span>
            <h2>Secure document workspace</h2>
            <p className="panel-subtitle">
              Select a supported document for the ingestion interface.
            </p>
          </div>
          <span className="status-badge warning">API connection pending</span>
        </div>

        <button
          type="button"
          className="upload-dropzone"
          onClick={() => fileInput.current?.click()}
        >
          <div className="upload-icon">
            <Upload size={25} />
          </div>
          <strong>Choose documents</strong>
          <span>HTML, JSON, Markdown and TXT files</span>
          <small>Selection is local only; no file is uploaded.</small>
        </button>

        <input
          ref={fileInput}
          className="hidden-input"
          type="file"
          multiple
          accept=".html,.htm,.json,.md,.txt"
          onChange={(event) => handleFiles(event.target.files)}
        />

        {notice && <div className="inline-alert">{notice}</div>}

        {selectedFiles.length > 0 && (
          <div className="selected-file-list">
            {selectedFiles.map((file) => (
              <div className="selected-file-row" key={file.name}>
                <FileText size={17} />
                <span>{file.name}</span>
                <small>{(file.size / 1024).toFixed(1)} KB</small>
                <button
                  className="icon-button"
                  onClick={() => removeFile(file.name)}
                  aria-label={`Remove ${file.name}`}
                >
                  <X size={16} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="upload-caution">
          <AlertTriangle size={17} />
          <span>
            The secure parsers and guardrails exist in the backend, but this
            screen does not yet call a confirmed upload endpoint. No ingestion
            result is being simulated.
          </span>
        </div>
      </section>
    </div>
  );
}
