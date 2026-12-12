"""Process-wide graph + Postgres checkpointer lifecycle."""
import logging

from app.agents.graph import build_graph
from app.core.config import get_settings

log = logging.getLogger(__name__)

_pool = None
_graph = None


def init_graph(checkpointer=None):
    """Create the graph. Default: PostgresSaver on the app database."""
    global _pool, _graph
    if checkpointer is None:
        from langgraph.checkpoint.postgres import PostgresSaver
        from psycopg.rows import dict_row
        from psycopg_pool import ConnectionPool

        _pool = ConnectionPool(
            get_settings().psycopg_url,
            min_size=1,
            max_size=5,
            kwargs={"autocommit": True, "row_factory": dict_row, "prepare_threshold": 0},
            open=True,
        )
        checkpointer = PostgresSaver(_pool)
        checkpointer.setup()
    _graph = build_graph(checkpointer)
    return _graph


def get_graph():
    if _graph is None:
        init_graph()
    return _graph


def shutdown_graph() -> None:
    global _pool, _graph
    _graph = None
    if _pool is not None:
        _pool.close()
        _pool = None
