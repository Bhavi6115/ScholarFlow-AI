
from pydantic import BaseModel


class ResearchClaimExtraction(BaseModel):
    """
    One research claim linked to one paper and one abstract quotation.

    Multiple records can represent the same claim supported by
    different papers. Python groups them after extraction.
    """

    claim_text: str
    confidence: float
    paper_id: int
    quote: str
    stance: str


class ResearchClaimExtractionBatch(BaseModel):
    claims: list[ResearchClaimExtraction]
