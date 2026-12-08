"""Offer to send a report when coilEM fails in a way it did not expect.

Nothing is sent unless the user presses **Send report** in the app, once per
failure. The rules are kept in one place:

- **What makes a report.** An error coilEM has no answer for: an unhandled
  error in the local API, a solve that fails for a reason coilEM does not
  recognise, or an error in the page. Rejected inputs, cancelled solves, a
  full disk and solves that do not converge are ordinary answers, not reports.
- **What a report holds.** The coilEM version, the operating system, the
  Python version, which part failed, and for each error in the chain its type
  name and the place in the code: file, line and function. Files inside coilEM
  are named relative to the package (``backend/geometry.py``); any other file
  is reduced to the name of its package (``numpy``). For a page error the
  places are positions in coilEM's own script files.
- **What a report never holds.** Error messages (they can quote design
  values), file paths (they contain the user name), the design, results, or
  anything that identifies the computer or the person.
- **Where it goes.** One ``POST`` to :data:`REPORT_URL`, made by this process
  when the user asks, with redirects refused. The app shows the exact report
  first (``GET /crash-reports/{id}``).
- **When it is offered.** Only when the ``coilem`` launcher started the app
  (see :func:`arm`), only for a released version, and never under CI, so the
  development API and the test suite neither offer nor send.

Reports wait in memory only, a few at a time, and are gone when coilEM stops.
"""

from __future__ import annotations

import json
import os
import platform
import re
import secrets
import sys
import sysconfig
import threading
import traceback
import urllib.error
import urllib.request
from collections import OrderedDict
from collections.abc import Callable
from pathlib import Path
from typing import Any

from backend import __version__
from backend.update_check import _NoRedirects, user_agent, version_key

REPORT_URL = "https://coilem.com/api/crash-report"
REQUEST_TIMEOUT_S = 8.0
MAX_WAITING = 20
MAX_ERRORS = 4
MAX_FRAMES = 24
MAX_PAGE_STACK_CHARS = 16_000

#: Which part of coilEM failed; the receiving end accepts these and no others.
PARTS = frozenset({"request", "solve", "page"})

_PACKAGE_ROOT = Path(__file__).resolve().parent.parent
_NAME = re.compile(r"[A-Za-z_][A-Za-z0-9_.]{0,79}")
_PAGE_FRAME = re.compile(
    r"^\s*(?:at\s+)?(?:(?P<name>[A-Za-z_$][\w$.<>]{0,79})\s*[(@]|@)?"
    r"\(?https?://[^/\s]+/(?P<file>assets/[A-Za-z0-9_.-]{1,80}\.js):(?P<line>\d{1,7}):(?P<column>\d{1,9})\)?\s*$"
)
_LOCK = threading.Lock()
_waiting: OrderedDict[str, dict[str, Any]] = OrderedDict()
_armed = False

Post = Callable[[bytes], None]


def arm() -> None:
    """Allow reports to be offered. Called by the ``coilem`` launcher only."""

    global _armed
    _armed = True


def offered() -> bool:
    """Whether a failure in this process may be offered as a report."""

    return _armed and version_key(__version__) is not None and not os.environ.get("CI")


def _name(value: object, fallback: str) -> str:
    text = str(value)
    return text if _NAME.fullmatch(text) else fallback


def _place(filename: str) -> str:
    """Name a source file without its path.

    A coilEM file keeps its path inside the package. Anything else becomes the
    name of the package it belongs to, or ``python`` for the standard library.
    """

    path = Path(filename)
    try:
        inside = path.resolve().relative_to(_PACKAGE_ROOT).as_posix()
    except (OSError, ValueError):
        inside = None
    if inside is not None and inside.startswith("backend/") and inside.endswith(".py") and re.fullmatch(r"[A-Za-z0-9_./-]{1,120}", inside):
        return inside
    parts = path.parts
    for marker in ("site-packages", "dist-packages"):
        if marker in parts[:-1]:
            return _name(parts[parts.index(marker) + 1].removesuffix(".py"), "other")
    try:
        standard = path.resolve().is_relative_to(Path(sysconfig.get_paths()["stdlib"]).resolve())
    except (OSError, KeyError):
        standard = False
    return "python" if standard else "other"


def _frames(error: BaseException) -> list[list[Any]]:
    frames = []
    for frame in traceback.extract_tb(error.__traceback__):
        place = _place(frame.filename)
        # A file that is neither coilEM's nor a library's is the user's own: say nothing about it.
        named = place != "other"
        frames.append([place, int(frame.lineno or 0) if named else 0, 0, _name(frame.name, "unknown") if named else "unknown"])
    # The failing line is last; keep the end when the trace is long.
    return frames[-MAX_FRAMES:]


def _chain(error: BaseException) -> list[dict[str, Any]]:
    """The error and what caused it, outermost first."""

    chain: list[dict[str, Any]] = []
    seen: set[int] = set()
    current: BaseException | None = error
    while current is not None and id(current) not in seen and len(chain) < MAX_ERRORS:
        seen.add(id(current))
        chain.append({"error": _name(type(current).__name__, "Error"), "frames": _frames(current)})
        current = current.__cause__ or (None if current.__suppress_context__ else current.__context__)
    return chain


def _report(part: str, errors: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "schema_version": 1,
        "version": __version__,
        "system": platform.system() or "unknown",
        "python": f"{sys.version_info.major}.{sys.version_info.minor}",
        "part": part,
        "errors": errors,
    }


def _keep(report: dict[str, Any]) -> str:
    report_id = secrets.token_hex(8)
    with _LOCK:
        _waiting[report_id] = report
        while len(_waiting) > MAX_WAITING:
            _waiting.popitem(last=False)
    return report_id


def record(error: BaseException, part: str) -> str | None:
    """Keep a report of ``error`` for the user to send, and return its id.

    Returns ``None`` when reports are not offered. Never raises: a failure
    here must not replace the error being reported.
    """

    if part not in PARTS or not offered():
        return None
    try:
        return _keep(_report(part, _chain(error)))
    except Exception:  # noqa: BLE001 - reporting is never allowed to fail the request
        return None


def page_frames(stack: str) -> list[list[Any]]:
    """The positions in coilEM's own scripts named by a browser stack trace."""

    frames = []
    for line in stack[:MAX_PAGE_STACK_CHARS].splitlines():
        match = _PAGE_FRAME.match(line)
        if match:
            frames.append([match["file"], int(match["line"]), int(match["column"]), _name(match["name"] or "", "unknown")])
    # Browsers list the failing position first.
    return frames[:MAX_FRAMES]


def record_page(name: str, stack: str) -> str | None:
    """Keep a report of an error the page caught; ``None`` if it is not offered."""

    if not offered():
        return None
    frames = page_frames(stack)
    if not frames:
        return None  # not from coilEM's scripts, for example a browser extension
    return _keep(_report("page", [{"error": _name(name, "Error"), "frames": frames}]))


def waiting(report_id: str) -> dict[str, Any] | None:
    """The report with this id, exactly as it would be sent."""

    with _LOCK:
        report = _waiting.get(report_id)
    return json.loads(json.dumps(report)) if report is not None else None


def _post(body: bytes) -> None:
    request = urllib.request.Request(
        REPORT_URL,
        data=body,
        method="POST",
        headers={"User-Agent": user_agent(), "Content-Type": "application/json", "Accept": "application/json"},
    )
    opener = urllib.request.build_opener(_NoRedirects)
    with opener.open(request, timeout=REQUEST_TIMEOUT_S) as response:
        if response.status != 200:
            raise OSError(f"the report was answered with {response.status}")


def send(report_id: str, post: Post = _post) -> bool | None:
    """Send one waiting report. ``None`` if there is none; else whether it arrived.

    A report that arrived is forgotten, so it cannot be sent twice.
    """

    report = waiting(report_id)
    if report is None:
        return None
    try:
        post(json.dumps(report, separators=(",", ":")).encode("utf-8"))
    except (OSError, ValueError, urllib.error.URLError):
        return False
    with _LOCK:
        _waiting.pop(report_id, None)
    return True


def discard(report_id: str) -> None:
    """Forget a report the user chose not to send."""

    with _LOCK:
        _waiting.pop(report_id, None)
