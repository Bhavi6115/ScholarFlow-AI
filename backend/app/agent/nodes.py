
from typing import Any
import traceback

from app.agent.gemini import (
    analyze_papers,
    create_research_brief,
    create_research_plan,
)
from app.agent.schemas import ResearchBrief
from app.agent.state import AgentState
from app.repositories import (
    attach_paper_to_run,
    finish_run,
    save_paper_analysis,
    save_research_brief,
    set_run_discovery_counts,
    upsert_paper,
)
from app.safety.audit import record_agent_event
from app.safety.guardrails import clean_search_query
from app.safety.kill_switch import is_cancel_requested
from app.services.discovery import discover, merge_candidates


class AgentCancelled(Exception):
    """Raised when the user activates the run's kill switch."""


def _check_cancel(state: AgentState, node: str) -> None:
    run_id = state["run_id"]

    if is_cancel_requested(run_id):
        record_agent_event(
            run_id,
            node,
            "cancelled",
            "Kill switch requested; agent stopped at a safe checkpoint.",
        )
        raise AgentCancelled(f"Research run {run_id} was cancelled.")


def _append_error(state: AgentState, message: str) -> list[str]:
    return [*(state.get("errors") or []), message[:300]]


async def plan_node(state: AgentState) -> dict[str, Any]:
    _check_cancel(state, "plan")

    run_id = state["run_id"]

    record_agent_event(
        run_id,
        "plan",
        "started",
        "Creating a focused research search plan.",
    )

    errors = list(state.get("errors") or [])

    try:
        plan = await create_research_plan(state["topic"])

        extra_query = (
            clean_search_query(plan.search_queries[0])
            if plan.search_queries
            else ""
        )

        queries = [state["topic"]]

        if extra_query and extra_query.casefold() != state["topic"].casefold():
            queries.append(extra_query)

        record_agent_event(
            run_id,
            "plan",
            "completed",
            f"Prepared {len(queries)} bounded search query/queries.",
        )

        return {
            "search_queries": queries[:2],
            "research_questions": plan.research_questions[:4],
            "inclusion_criteria": plan.inclusion_criteria[:4],
            "errors": errors,
        }

    except Exception as exc:
        errors = _append_error(
            state,
            f"Gemini planning unavailable ({type(exc).__name__}); used the original topic.",
        )

        print("\n========== SCHOLARFLOW PLANNING DEBUG ==========")
        print("ERROR:", repr(exc))
        traceback.print_exc()
        print("================================================\n")

        record_agent_event(
            run_id,
            "plan",
            "warning",
            "Gemini planning failed; continuing with the user's original topic.",
        )

        return {
            "search_queries": [state["topic"]],
            "research_questions": [],
            "inclusion_criteria": [],
            "errors": errors,
        }


async def discover_node(state: AgentState) -> dict[str, Any]:
    _check_cancel(state, "discover")

    run_id = state["run_id"]

    record_agent_event(
        run_id,
        "discover",
        "started",
        "Searching approved academic metadata sources.",
    )

    all_candidates: list[dict[str, Any]] = []
    errors = list(state.get("errors") or [])
    successes = 0

    queries = (state.get("search_queries") or [state["topic"]])[:2]

    for query in queries:
        _check_cancel(state, "discover")

        candidates, query_errors, query_successes = await discover(
            topic=query,
            limit=state.get("max_results_per_source", 5),
            sources=state.get("sources", ["openalex", "arxiv"]),
        )

        all_candidates.extend(candidates)
        errors.extend(query_errors)
        successes += query_successes

    merged = merge_candidates(all_candidates)

    new_count = 0
    saved_papers: list[dict[str, Any]] = []

    for paper in merged:
        _check_cancel(state, "discover")

        paper_id, is_new = upsert_paper(paper)
        attach_paper_to_run(run_id, paper_id)

        new_count += int(is_new)

        saved = dict(paper)
        saved["paper_id"] = paper_id
        saved_papers.append(saved)

    set_run_discovery_counts(
        run_id,
        len(saved_papers),
        new_count,
    )

    record_agent_event(
        run_id,
        "discover",
        "completed" if successes else "warning",
        f"Retrieved {len(saved_papers)} unique papers; {new_count} were new to the library.",
    )

    return {
        "papers": saved_papers,
        "errors": errors,
        "successful_sources": successes,
        "discovered_count": len(saved_papers),
        "new_count": new_count,
    }


def _rank_for_analysis(
    topic: str,
    papers: list[dict[str, Any]],
    limit: int,
) -> list[dict[str, Any]]:

    tokens = {
        token
        for token in clean_search_query(topic).lower().split()
        if len(token) > 2
    }

    def score(paper: dict[str, Any]) -> tuple[int, str]:
        title = str(paper.get("title") or "").lower()
        abstract = str(paper.get("abstract") or "").lower()

        lexical = (
            sum(3 for token in tokens if token in title)
            + sum(1 for token in tokens if token in abstract)
        )

        return lexical, str(paper.get("published_date") or "")

    return sorted(papers, key=score, reverse=True)[:limit]


async def analyze_node(state: AgentState) -> dict[str, Any]:
    _check_cancel(state, "analyze")

    run_id = state["run_id"]

    papers = _rank_for_analysis(
        state["topic"],
        state.get("papers") or [],
        state.get("max_papers_to_analyze", 8),
    )

    if not papers:
        record_agent_event(
            run_id,
            "analyze",
            "skipped",
            "No papers were discovered, so there is nothing to annotate.",
        )

        return {
            "analyses": [],
            "errors": list(state.get("errors") or []),
        }

    record_agent_event(
        run_id,
        "analyze",
        "started",
        f"Gemini is annotating up to {len(papers)} papers.",
    )

    errors = list(state.get("errors") or [])

    try:
        batch = await analyze_papers(
            state["topic"],
            state.get("research_questions") or [],
            papers,
        )

        allowed_ids = {
            int(paper["paper_id"])
            for paper in papers
        }

        saved_analyses: list[dict[str, Any]] = []

        for annotation in batch.analyses:
            item = annotation.model_dump()

            if item["paper_id"] not in allowed_ids:
                continue

            save_paper_analysis(item)
            saved_analyses.append(item)

        record_agent_event(
            run_id,
            "analyze",
            "completed",
            f"Saved {len(saved_analyses)} paper annotations.",
        )

        return {
            "analyses": saved_analyses,
            "errors": errors,
        }

    except Exception as exc:
        # IMPORTANT: Keep all exception handling inside this block.
        # Accessing 'exc' outside this block causes UnboundLocalError.

        print("\n========== SCHOLARFLOW ANALYSIS DEBUG ==========")
        print("ERROR:", repr(exc))
        traceback.print_exc()
        print("================================================\n")

        errors = _append_error(
            state,
            f"Paper analysis failed ({type(exc).__name__}); discovery records were retained.",
        )

        record_agent_event(
            run_id,
            "analyze",
            "warning",
            "Gemini analysis failed; keeping the discovered papers and continuing safely.",
        )

        return {
            "analyses": [],
            "errors": errors,
        }


def _fallback_brief(
    topic: str,
    papers: list[dict[str, Any]],
    analyses: list[dict[str, Any]],
) -> dict[str, Any]:

    if analyses:
        overview = (
            f"ScholarFlow discovered {len(papers)} unique records for '{topic}' "
            f"and generated {len(analyses)} provisional annotations. "
            "This brief is based on metadata and abstracts, "
            "not a full-text systematic review."
        )
    else:
        overview = (
            f"ScholarFlow discovered {len(papers)} unique records for '{topic}'. "
            "AI annotations were unavailable in this run, "
            "so no synthesized conclusions are presented."
        )

    return ResearchBrief(
        overview=overview,
        key_findings=[],
        disagreements=[],
        research_gaps=[
            "Full-text review and independent evidence appraisal remain necessary."
        ],
        recommended_next_steps=[
            "Review the linked source records and assess full-text methods and results."
        ],
        evidence_caveat=(
            "This is an automated discovery brief, "
            "not a systematic review or proof of scientific quality."
        ),
    ).model_dump()


async def synthesize_node(state: AgentState) -> dict[str, Any]:
    _check_cancel(state, "synthesize")

    run_id = state["run_id"]
    analyses = state.get("analyses") or []

    record_agent_event(
        run_id,
        "synthesize",
        "started",
        "Preparing an evidence-bounded research brief.",
    )

    errors = list(state.get("errors") or [])

    try:
        brief = await create_research_brief(
            state["topic"],
            state.get("research_questions") or [],
            analyses,
        )

        result = brief.model_dump()

        record_agent_event(
            run_id,
            "synthesize",
            "completed",
            "Gemini prepared the research brief.",
        )

    except Exception as exc:
        errors = _append_error(
            state,
            f"Brief synthesis failed ({type(exc).__name__}); saved a transparent fallback brief.",
        )

        print("\n========== SCHOLARFLOW SYNTHESIS DEBUG ==========")
        print("ERROR:", repr(exc))
        traceback.print_exc()
        print("=================================================\n")

        result = _fallback_brief(
            state["topic"],
            state.get("papers") or [],
            analyses,
        )

        record_agent_event(
            run_id,
            "synthesize",
            "warning",
            "Used a transparent fallback brief; no unsupported findings were generated.",
        )

    return {
        "brief": result,
        "errors": errors,
    }


async def persist_node(state: AgentState) -> dict[str, Any]:
    _check_cancel(state, "persist")

    run_id = state["run_id"]

    brief = state.get("brief") or _fallback_brief(
        state["topic"],
        state.get("papers") or [],
        state.get("analyses") or [],
    )

    save_research_brief(run_id, brief)

    errors = list(state.get("errors") or [])

    if state.get("successful_sources", 0) == 0:
        status = "failed"
    elif errors:
        status = "partial"
    else:
        status = "completed"

    finish_run(
        run_id,
        status,
        state.get("discovered_count", 0),
        state.get("new_count", 0),
        errors,
    )

    record_agent_event(
        run_id,
        "persist",
        "completed",
        f"Research run finished with status: {status}.",
    )

    return {"status": status}
