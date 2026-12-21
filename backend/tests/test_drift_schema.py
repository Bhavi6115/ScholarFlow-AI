
from app.drift.schemas import ResearchClaimExtractionBatch


def test_claim_schema_has_flat_evidence_fields():
    schema = ResearchClaimExtractionBatch.model_json_schema()

    claim_definition = schema["$defs"]["ResearchClaimExtraction"]
    properties = claim_definition["properties"]

    assert set(properties) == {
        "claim_text",
        "confidence",
        "paper_id",
        "quote",
        "stance",
    }

    assert "evidence" not in properties


def test_claim_array_has_no_length_constraints():
    schema = ResearchClaimExtractionBatch.model_json_schema()

    claims_schema = schema["properties"]["claims"]

    assert "maxItems" not in claims_schema
    assert "minItems" not in claims_schema


def test_confidence_has_no_schema_numeric_bounds():
    schema = ResearchClaimExtractionBatch.model_json_schema()

    claim_definition = schema["$defs"]["ResearchClaimExtraction"]
    confidence = claim_definition["properties"]["confidence"]

    assert "minimum" not in confidence
    assert "maximum" not in confidence
