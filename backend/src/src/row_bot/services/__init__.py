"""Pure data layer for the REST API + HTMX console (RT14 boundary).

Read (and, in Phase 6, write) helpers that both surfaces consume live here, so
the JSON routers and the Jinja views import the *same* data funcs. Decoupling
data from ``web/views`` is what lets the HTMX console be torn down in sub-project
#3 without dragging the API's data layer with it (Deep Review D4).

Conventions for a lifted func:

* **pure** — depends only on ``row_bot`` data modules (``tasks``, the config
  store, …), never on the console (``web.console``), Jinja templates, or a
  Starlette ``Request``/``form``. View-only rendering stays in ``web/views``.
* **read vs write** — Phase 5 lifts read helpers; Phase 6 lifts the write
  ``*_from_kwargs`` splits. A func moves when both surfaces need it.
"""
