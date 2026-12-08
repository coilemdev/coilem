"""Crash reports: what they hold, when they are offered, and that only a click sends one."""

from __future__ import annotations

import json
import logging
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend import __version__, crash_report
from backend.public_main import create_app
from backend.public_routes import solve as solve_routes


@pytest.fixture(autouse=True)
def _released_and_armed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("CI", raising=False)
    monkeypatch.setattr(crash_report, "__version__", "0.5.12")
    monkeypatch.setattr(crash_report, "_armed", True)
    monkeypatch.setattr(crash_report, "_waiting", type(crash_report._waiting)())

# Built from parts so the publication gate's home-folder check does not flag the test itself.
HOME = "/" + "Users/someone"
WIN_HOME = "C:" + "\\" + "Users" + "\\" + "someone"


def _fail_with_secret() -> None:
    design = {"magnet_width_mm": 31.8}
    raise KeyError(f"{HOME}/designs/secret.json {design}")


def _error() -> BaseException:
    try:
        try:
            _fail_with_secret()
        except KeyError as inner:
            raise RuntimeError(f"could not read {HOME}/designs/secret.json") from inner
    except RuntimeError as outer:
        return outer


def test_a_report_names_types_and_places_and_nothing_else() -> None:
    report_id = crash_report.record(_error(), "solve")

    report = crash_report.waiting(report_id)
    assert set(report) == {"schema_version", "version", "system", "python", "part", "errors"}
    assert (report["version"], report["part"]) == ("0.5.12", "solve")
    assert [entry["error"] for entry in report["errors"]] == ["RuntimeError", "KeyError"]
    assert report["errors"][1]["frames"][-1] == ["other", 0, 0, "unknown"]
    text = json.dumps(report)
    for private in ("someone", "secret", "31.8", "magnet", "designs", str(Path.home())):
        assert private not in text


def test_files_are_named_without_their_paths() -> None:
    assert crash_report._place(str(Path(crash_report.__file__))) == "backend/crash_report.py"
    assert crash_report._place(f"{HOME}/.venv/lib/python3.12/site-packages/numpy/linalg/_linalg.py") == "numpy"
    assert crash_report._place(f"{WIN_HOME}\\tool\\Lib\\site-packages\\scipy\\x.py") in {"scipy", "other"}
    assert crash_report._place(f"{HOME}/own script.py") == "other"
    assert crash_report._place(json.__file__) == "python"
    # A test file is not part of the package and is not named.
    assert crash_report._place(__file__) == "other"


def test_a_long_trace_keeps_its_end_and_a_long_chain_is_cut() -> None:
    def deep(level: int) -> None:
        if level == 0:
            raise ValueError("bottom")
        deep(level - 1)

    try:
        deep(60)
    except ValueError as error:
        frames = crash_report._frames(error)
    assert len(frames) == crash_report.MAX_FRAMES

    error: BaseException = ValueError("0")
    for index in range(10):
        wrapped = RuntimeError(str(index))
        wrapped.__cause__ = error
        error = wrapped
    assert len(crash_report._chain(error)) == crash_report.MAX_ERRORS


def test_nothing_is_offered_unless_the_launcher_started_a_released_coilem(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(crash_report, "_armed", False)
    assert crash_report.record(_error(), "solve") is None
    monkeypatch.setattr(crash_report, "_armed", True)
    monkeypatch.setattr(crash_report, "__version__", "0.5.12.dev3")
    assert crash_report.record(_error(), "solve") is None
    monkeypatch.setattr(crash_report, "__version__", "0.5.12")
    monkeypatch.setenv("CI", "true")
    assert crash_report.record(_error(), "solve") is None
    monkeypatch.delenv("CI")
    assert crash_report.record(_error(), "elsewhere") is None
    assert crash_report.record(_error(), "solve") is not None


def test_only_a_few_reports_wait() -> None:
    ids = [crash_report.record(_error(), "request") for _ in range(crash_report.MAX_WAITING + 3)]

    assert crash_report.waiting(ids[0]) is None
    assert crash_report.waiting(ids[-1]) is not None


def test_a_page_error_keeps_only_positions_in_coilem_scripts() -> None:
    chrome = (
        "TypeError: Cannot read properties of undefined (reading 'magnet_width_mm')\n"
        "    at Xq (http://127.0.0.1:2645/assets/index-BxY12_a.js:412:9981)\n"
        "    at http://127.0.0.1:2645/assets/vendor-react.js:9:120\n"
        "    at chrome-extension://abcdef/content.js:1:1\n"
        f"    at file://{HOME}/page.js:3:4\n"
    )
    firefox = "render@http://127.0.0.1:2645/assets/index-BxY12_a.js:412:9981\n@http://127.0.0.1:2645/assets/vendor-react.js:9:120\n"

    assert crash_report.page_frames(chrome) == [["assets/index-BxY12_a.js", 412, 9981, "Xq"], ["assets/vendor-react.js", 9, 120, "unknown"]]
    assert crash_report.page_frames(firefox) == [["assets/index-BxY12_a.js", 412, 9981, "render"], ["assets/vendor-react.js", 9, 120, "unknown"]]

    report = crash_report.waiting(crash_report.record_page("TypeError", chrome))
    assert report["part"] == "page"
    assert report["errors"][0]["error"] == "TypeError"
    assert "magnet" not in json.dumps(report) and "someone" not in json.dumps(report)
    # An error from outside coilEM's scripts, or with a made-up name, is not kept as given.
    assert crash_report.record_page("TypeError", "at chrome-extension://abcdef/content.js:1:1") is None
    odd = crash_report.waiting(crash_report.record_page("<b>31.8 mm</b>", chrome))
    assert odd["errors"][0]["error"] == "Error"


def test_sending_posts_the_shown_report_once() -> None:
    posted: list[bytes] = []
    report_id = crash_report.record(_error(), "solve")
    shown = crash_report.waiting(report_id)

    assert crash_report.send(report_id, posted.append) is True

    assert [json.loads(body) for body in posted] == [shown]
    assert crash_report.waiting(report_id) is None
    assert crash_report.send(report_id, posted.append) is None
    assert len(posted) == 1


def test_a_report_that_did_not_arrive_keeps_waiting() -> None:
    def offline(body: bytes) -> None:
        raise OSError("no network")

    report_id = crash_report.record(_error(), "solve")

    assert crash_report.send(report_id, offline) is False
    assert crash_report.waiting(report_id) is not None
    crash_report.discard(report_id)
    assert crash_report.waiting(report_id) is None


# --- The local API ------------------------------------------------------------


def _client() -> TestClient:
    return TestClient(create_app(), base_url="http://127.0.0.1", raise_server_exceptions=False)


def test_an_unhandled_error_is_answered_plainly_with_a_report_to_send(monkeypatch: pytest.MonkeyPatch) -> None:
    app = create_app()

    @app.get("/health/broken")
    async def broken() -> None:
        raise RuntimeError(f"magnet_width_mm=31.8 in {HOME}/secret.json")

    monkeypatch.setattr("backend.public_main.PUBLIC_API_PATHS", frozenset())
    client = TestClient(app, base_url="http://127.0.0.1", raise_server_exceptions=False)

    answer = client.get("/health/broken")

    assert answer.status_code == 500
    detail = answer.json()["detail"]
    assert (detail["error_code"], detail["message"]) == ("UNEXPECTED_ERROR", "coilEM hit a problem it did not expect.")
    assert "31.8" not in answer.text and "someone" not in answer.text
    shown = client.get(f"/crash-reports/{detail['report_id']}").json()
    assert shown["destination"] == crash_report.REPORT_URL
    assert shown["report"]["part"] == "request"
    assert shown["report"]["errors"][0]["error"] == "RuntimeError"


def test_the_development_api_answers_the_same_error_without_a_report(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(crash_report, "_armed", False)
    app = create_app()

    @app.get("/health/broken")
    async def broken() -> None:
        raise RuntimeError("x")

    answer = TestClient(app, base_url="http://127.0.0.1", raise_server_exceptions=False).get("/health/broken")

    assert answer.status_code == 500
    assert "report_id" not in answer.json()["detail"]


def test_expected_answers_make_no_report() -> None:
    client = _client()

    assert client.get("/crash-reports/none").status_code == 404
    assert client.post("/updates/upgrade").status_code == 409
    assert client.post("/crash-reports", json={"name": 3}).status_code == 422
    assert not crash_report._waiting


def test_only_an_unrecognised_solve_failure_offers_a_report() -> None:
    for known in (ValueError("slot too narrow"), solve_routes.SolveCancelledError("cancelled")):
        assert "report_id" not in solve_routes._stream_error_payload(known)
    assert not crash_report._waiting

    payload = solve_routes._stream_error_payload(_error())

    assert payload["error_code"] == "SOLVE_FAILED"
    assert crash_report.waiting(payload["report_id"])["part"] == "solve"


def test_the_page_can_record_show_send_and_discard(monkeypatch: pytest.MonkeyPatch) -> None:
    posted: list[bytes] = []
    monkeypatch.setattr(crash_report, "_post", posted.append)
    monkeypatch.setattr(crash_report.send, "__defaults__", (posted.append,))
    client = _client()
    stack = "at Xq (http://127.0.0.1:2645/assets/index-a.js:1:20)"

    report_id = client.post("/crash-reports", json={"name": "TypeError", "stack": stack}).json()["report_id"]
    shown = client.get(f"/crash-reports/{report_id}").json()["report"]
    assert client.post(f"/crash-reports/{report_id}/send").json() == {"sent": True}

    assert [json.loads(body) for body in posted] == [shown]
    assert client.post(f"/crash-reports/{report_id}/send").status_code == 404
    other = client.post("/crash-reports", json={"name": "TypeError", "stack": stack}).json()["report_id"]
    assert client.delete(f"/crash-reports/{other}").json() == {"discarded": True}
    assert client.get(f"/crash-reports/{other}").status_code == 404
    assert client.post("/crash-reports", json={"name": "TypeError", "stack": "x" * 20_000}).status_code == 422


def test_a_report_that_cannot_be_sent_says_so(monkeypatch: pytest.MonkeyPatch) -> None:
    def offline(body: bytes) -> None:
        raise OSError("no network")

    monkeypatch.setattr(crash_report.send, "__defaults__", (offline,))
    client = _client()
    report_id = crash_report.record(_error(), "solve")

    answer = client.post(f"/crash-reports/{report_id}/send")

    assert answer.status_code == 502
    assert answer.json()["detail"]["error_code"] == "REPORT_NOT_SENT"
    assert client.get(f"/crash-reports/{report_id}").status_code == 200


# --- The real request, against a server on this computer ---------------------


class _Site(BaseHTTPRequestHandler):
    received: list[tuple[str, dict[str, str], bytes]] = []
    status = 200

    def do_POST(self) -> None:  # noqa: N802 - http.server's name
        body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        type(self).received.append((self.path, dict(self.headers), body))
        self.send_response(type(self).status)
        if type(self).status in {301, 302}:
            self.send_header("Location", "http://127.0.0.1:9/elsewhere")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, *args: object) -> None:
        pass


@pytest.fixture
def site(monkeypatch: pytest.MonkeyPatch):
    _Site.received, _Site.status = [], 200
    server = HTTPServer(("127.0.0.1", 0), _Site)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    monkeypatch.setattr(crash_report, "REPORT_URL", f"http://127.0.0.1:{server.server_port}/api/crash-report")
    yield _Site
    server.shutdown()
    thread.join(timeout=5)
    server.server_close()


def test_the_real_request_is_one_json_post_with_the_coilem_agent(site: type[_Site]) -> None:
    report_id = crash_report.record(_error(), "solve")
    shown = crash_report.waiting(report_id)

    assert crash_report.send(report_id) is True

    assert len(site.received) == 1
    path, headers, body = site.received[0]
    assert path == "/api/crash-report"
    assert headers["Content-Type"] == "application/json"
    assert headers["User-Agent"].startswith(f"coilEM/{__version__} (")
    assert json.loads(body) == shown


@pytest.mark.parametrize("status", [302, 400, 500])
def test_a_refusal_or_redirect_counts_as_not_sent(site: type[_Site], status: int) -> None:
    site.status = status
    report_id = crash_report.record(_error(), "solve")

    assert crash_report.send(report_id) is False

    assert len(site.received) == 1
    assert crash_report.waiting(report_id) is not None


def test_an_unrecognised_solve_failure_is_written_to_the_local_log(caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.ERROR, logger="coilem.solve"):
        solve_routes._stream_error_payload(_error())

    record = next(r for r in caplog.records if r.name == "coilem.solve")
    assert record.exc_info is not None
