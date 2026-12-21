
from app.drift.extraction import (
    normalize_claim_key,
    verify_quote,
)


def test_quote_is_verified_when_present_in_abstract():
    abstract = (
        "The results show that machine learning methods "
        "significantly improved detection accuracy in the study."
    )

    quote = "machine learning methods significantly improved detection accuracy"

    assert verify_quote(quote, abstract) is True


def test_quote_is_not_verified_when_not_present():
    abstract = (
        "The study evaluated machine learning methods "
        "for detecting fraudulent transactions."
    )

    invented_quote = (
        "The proposed method achieved a 99 percent accuracy rate"
    )

    assert verify_quote(invented_quote, abstract) is False


def test_short_quote_is_not_verified():
    abstract = "Machine learning improves fraud detection."

    assert verify_quote("fraud detection", abstract) is False


def test_claim_key_is_stable_for_punctuation_changes():
    first = "Machine learning improves fraud detection."
    second = "Machine learning improves fraud detection!"

    assert normalize_claim_key(first) == normalize_claim_key(second)


def test_different_claims_have_different_keys():
    first = "Machine learning improves fraud detection."
    second = "Deep learning improves medical image classification."

    assert normalize_claim_key(first) != normalize_claim_key(second)
