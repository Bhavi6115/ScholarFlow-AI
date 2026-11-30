from __future__ import annotations

from typing import Any

from app.ingestion.processor import ingest_document
from app.safety.guardrails import safe_document_model_payload

_MAX_DOCUMENTS = 8
_MAX_DOCUMENT_CHARS = 250_000


def safe_research_ingestion_node(state: dict[str, Any]) -> dict[str, Any]:
    """LangGraph-compatible node for local/untrusted research documents.

    Expected input: state['research_documents'] = [{'filename': str, 'content': str}].
    Returned state contains only parser-approved text and structured findings;
    raw document content is never copied into the returned state.
    """
    documents = state.get("research_documents") or []
    if not isinstance(documents, list):
        return {"ingested_documents": [], "ingestion_errors": ["research_documents must be a list."]}

    output: list[dict[str, Any]] = []
    errors: list[str] = []
    for index, document in enumerate(documents[:_MAX_DOCUMENTS]):
        if not isinstance(document, dict):
            errors.append(f"Document {index + 1} was not an object and was skipped.")
            continue
        filename = str(document.get("filename") or f"document-{index + 1}.txt")[:160]
        content = document.get("content")
        if not isinstance(content, str):
            errors.append(f"{filename}: content must be text.")
            continue
        if len(content) > _MAX_DOCUMENT_CHARS:
            errors.append(f"{filename}: exceeded the {_MAX_DOCUMENT_CHARS}-character ingestion limit.")
            continue
        try:
            parsed = ingest_document(filename, content)
            output.append(safe_document_model_payload(parsed))
        except ValueError as exc:
            errors.append(str(exc))
    if len(documents) > _MAX_DOCUMENTS:
        errors.append(f"Only the first {_MAX_DOCUMENTS} documents were processed.")
    return {"ingested_documents": output, "ingestion_errors": errors}
