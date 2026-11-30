from app.services.arxiv import canonical_arxiv_id, parse_arxiv_feed
from app.services.discovery import build_identity_key, merge_candidates
from app.services.openalex import reconstruct_abstract


def test_reconstruct_openalex_abstract():
    inverted = {"fraud": [0], "detection": [1], "works": [2]}
    assert reconstruct_abstract(inverted) == "fraud detection works"


def test_arxiv_id_drops_version_suffix():
    assert canonical_arxiv_id("https://arxiv.org/abs/2511.01234v3") == "2511.01234"


def test_doi_identity_is_case_insensitive_and_url_independent():
    first = {"doi": "https://doi.org/10.1234/ABC", "title": "Paper"}
    second = {"doi": "10.1234/abc", "title": "Paper v2"}
    assert build_identity_key(first) == build_identity_key(second)


def test_merge_candidates_deduplicates_shared_doi_and_merges_sources():
    candidates = [
        {"doi": "10.1234/demo", "title": "A research paper", "sources": ["openalex"]},
        {"doi": "https://doi.org/10.1234/demo", "title": "A research paper", "sources": ["arxiv"]},
    ]
    merged = merge_candidates(candidates)
    assert len(merged) == 1
    assert merged[0]["sources"] == ["arxiv", "openalex"]


def test_arxiv_feed_parser_handles_basic_entry():
    feed = """<?xml version='1.0' encoding='UTF-8'?>
    <feed xmlns='http://www.w3.org/2005/Atom'
          xmlns:arxiv='http://arxiv.org/schemas/atom'>
      <entry>
        <id>https://arxiv.org/abs/2511.01234v1</id>
        <title>Example research paper</title>
        <summary> A short abstract. </summary>
        <published>2026-11-20T00:00:00Z</published>
        <author><name>Alex Researcher</name></author>
        <arxiv:primary_category term='cs.AI'/>
      </entry>
    </feed>"""
    papers = parse_arxiv_feed(feed)
    assert len(papers) == 1
    assert papers[0]["arxiv_id"] == "2511.01234"
    assert papers[0]["abstract"] == "A short abstract."
