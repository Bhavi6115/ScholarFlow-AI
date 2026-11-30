import os
from pathlib import Path
from typing import Any

# LangGraph checkpoints contain only plain JSON-compatible agent state in this project.
# Strict msgpack mode reduces the deserialization surface if a local checkpoint DB is altered.
os.environ.setdefault("LANGGRAPH_STRICT_MSGPACK", "true")

from app.agent.nodes import AgentCancelled
from app.agent.state import AgentState
from app.config import settings


async def run_agent_workflow(initial_state: AgentState) -> dict[str, Any]:
    checkpoint_path = Path(settings.agent_checkpoint_path)
    if not checkpoint_path.is_absolute():
        checkpoint_path = Path.cwd() / checkpoint_path
    checkpoint_path.parent.mkdir(parents=True, exist_ok=True)

    try:
        from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
        from app.agent.graph import build_agent_graph
    except ImportError as exc:
        raise RuntimeError("LangGraph SQLite dependencies are not installed. Run pip install -r requirements.txt.") from exc

    async with AsyncSqliteSaver.from_conn_string(str(checkpoint_path)) as checkpointer:
        graph = build_agent_graph(checkpointer)
        config = {"configurable": {"thread_id": f"scholarflow-run-{initial_state['run_id']}"}}
        return await graph.ainvoke(initial_state, config=config)


__all__ = ["run_agent_workflow", "AgentCancelled"]
