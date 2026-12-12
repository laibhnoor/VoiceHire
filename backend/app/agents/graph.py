"""LangGraph interview workflow.

phase=start    : initialize_interview -> generate_question
phase=turn     : evaluate_answer -> decide_next_action -> update_interview_state
                   -> follow_up/clarify: generate_followup | new_topic: generate_question | end: generate_final_report
phase=finalize : generate_final_report  (candidate ended the interview)
State is checkpointed per interview (thread_id = interview id).
"""
from langgraph.graph import END, START, StateGraph

from app.agents import nodes
from app.agents.state import InterviewState


def _route_start(state: InterviewState) -> str:
    return {"start": "initialize_interview", "turn": "evaluate_answer", "finalize": "generate_final_report"}[
        state["phase"]
    ]


def _route_after_update(state: InterviewState) -> str:
    return {
        "follow_up": "generate_followup",
        "clarify": "generate_followup",
        "new_topic": "generate_question",
        "end": "generate_final_report",
    }[state["next_action"]]


def build_graph(checkpointer):
    g = StateGraph(InterviewState)
    g.add_node("initialize_interview", nodes.initialize_interview)
    g.add_node("generate_question", nodes.generate_question)
    g.add_node("evaluate_answer", nodes.evaluate_answer)
    g.add_node("decide_next_action", nodes.decide_next_action)
    g.add_node("update_interview_state", nodes.update_interview_state)
    g.add_node("generate_followup", nodes.generate_followup)
    g.add_node("generate_final_report", nodes.generate_final_report)

    g.add_conditional_edges(
        START,
        _route_start,
        ["initialize_interview", "evaluate_answer", "generate_final_report"],
    )
    g.add_edge("initialize_interview", "generate_question")
    g.add_edge("evaluate_answer", "decide_next_action")
    g.add_edge("decide_next_action", "update_interview_state")
    g.add_conditional_edges(
        "update_interview_state", _route_after_update, ["generate_followup", "generate_question", "generate_final_report"]
    )
    g.add_edge("generate_question", END)
    g.add_edge("generate_followup", END)
    g.add_edge("generate_final_report", END)
    return g.compile(checkpointer=checkpointer)
