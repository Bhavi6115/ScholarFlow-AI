from app.agent.nodes import analyze_node, discover_node, persist_node, plan_node, synthesize_node
from app.agent.state import AgentState


def build_agent_graph(checkpointer=None):
    from langgraph.graph import END, START, StateGraph

    builder = StateGraph(AgentState)
    builder.add_node("plan", plan_node)
    builder.add_node("discover", discover_node)
    builder.add_node("analyze", analyze_node)
    builder.add_node("synthesize", synthesize_node)
    builder.add_node("persist", persist_node)
    builder.add_edge(START, "plan")
    builder.add_edge("plan", "discover")
    builder.add_edge("discover", "analyze")
    builder.add_edge("analyze", "synthesize")
    builder.add_edge("synthesize", "persist")
    builder.add_edge("persist", END)
    return builder.compile(checkpointer=checkpointer)
