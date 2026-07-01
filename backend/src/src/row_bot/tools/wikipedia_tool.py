"""Wikipedia retrieval tool."""

from __future__ import annotations

import logging

from langchain_core.documents import Document

from row_bot.tools.base import BaseTool
from row_bot.tools import registry

logger = logging.getLogger(__name__)


class _WikipediaRetriever:
    def __init__(self, *, max_results: int = 3):
        self.max_results = max_results

    def invoke(self, query: str) -> list[Document]:
        import wikipedia

        _configure_wikipedia_client()
        docs: list[Document] = []
        titles = wikipedia.search(query, results=self.max_results)
        for title in titles:
            try:
                page = wikipedia.page(title=title, auto_suggest=False)
            except wikipedia.DisambiguationError as exc:
                if not exc.options:
                    continue
                try:
                    page = wikipedia.page(title=exc.options[0], auto_suggest=False)
                except Exception:
                    continue
            except wikipedia.PageError:
                continue

            summary = getattr(page, "summary", "") or ""
            if not summary:
                try:
                    summary = wikipedia.summary(page.title, auto_suggest=False)
                except Exception:
                    summary = ""
            if not summary.strip():
                continue
            docs.append(
                Document(
                    page_content=f"{page.title}\n\n{summary}",
                    metadata={"source": getattr(page, "url", "") or page.title},
                )
            )
        return docs


def _configure_wikipedia_client() -> None:
    """Make the legacy wikipedia package use the modern HTTPS API endpoint."""
    try:
        import wikipedia.wikipedia as wiki_impl

        api_url = str(getattr(wiki_impl, "API_URL", "") or "")
        if api_url.startswith("http://"):
            wiki_impl.API_URL = api_url.replace("http://", "https://", 1)
    except Exception:
        logger.debug("Wikipedia client HTTPS configuration skipped", exc_info=True)


class WikipediaTool(BaseTool):

    @property
    def name(self) -> str:
        return "wikipedia"

    @property
    def display_name(self) -> str:
        return "🌐 Wikipedia"

    @property
    def description(self) -> str:
        return (
            "Search Wikipedia for encyclopedic knowledge, definitions, "
            "historical events, biographies, geography, science concepts, "
            "and other general-purpose factual information. Use this for "
            "specific encyclopedia lookups or source-backed answers; answer "
            "broad conceptual questions directly unless the user asks for "
            "sources or current/reference material."
        )

    @property
    def enabled_by_default(self) -> bool:
        return True

    @property
    def required_api_keys(self) -> dict[str, str]:
        return {}

    def get_retriever(self, **kwargs):
        _configure_wikipedia_client()
        max_results = int(kwargs.get("max_results") or kwargs.get("top_k_results") or 3)
        return _WikipediaRetriever(max_results=max_results)

    def execute(self, query: str) -> str:
        """Run Wikipedia with a defensive error boundary.

        The upstream wikipedia package can raise raw JSON parsing errors when
        the API returns an empty/non-JSON response. Convert that into a useful
        tool result so the agent can recover instead of retrying the same call.
        """
        try:
            return super().execute(query)
        except Exception as exc:
            logger.warning("Wikipedia lookup failed for %r: %s", query, exc, exc_info=True)
            return (
                "Wikipedia lookup is temporarily unavailable for this query. "
                f"Reason: {type(exc).__name__}: {exc}. "
                "Do not retry the Wikipedia tool for the same query. If the "
                "user asked a broad or general question, answer from general "
                "knowledge instead; if they asked for citations, say that "
                "Wikipedia could not be reached."
            )


registry.register(WikipediaTool())
