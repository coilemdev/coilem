"""coilEM's local log file: where it goes, what it keeps, and that it never stops the app."""

from __future__ import annotations

import logging
import logging.handlers
from pathlib import Path

import pytest

from backend import __version__, local_log


@pytest.fixture(autouse=True)
def _detached():
    local_log.stop()
    yield
    local_log.stop()


def test_the_log_is_written_in_the_data_folder_and_names_the_version(tmp_path: Path) -> None:
    target = local_log.start(tmp_path)

    assert target == tmp_path / "logs" / "coilem.log"
    logging.getLogger("coilem.solve").error("boom")
    text = target.read_text(encoding="utf-8")
    assert f"coilEM {__version__} started" in text
    assert "ERROR coilem.solve: boom" in text


def test_an_unhandled_request_error_reaches_the_log_through_the_server_logger(tmp_path: Path) -> None:
    target = local_log.start(tmp_path)
    try:
        raise RuntimeError("detail")
    except RuntimeError:
        logging.getLogger("uvicorn.error").exception("Exception in ASGI application")

    text = target.read_text(encoding="utf-8")
    assert "Exception in ASGI application" in text
    assert "RuntimeError: detail" in text


def test_starting_twice_keeps_one_handler(tmp_path: Path) -> None:
    first = local_log.start(tmp_path)
    assert local_log.start(tmp_path / "elsewhere") == first
    handlers = [h for h in logging.getLogger("coilem").handlers if isinstance(h, logging.handlers.RotatingFileHandler)]
    assert len(handlers) == 1


def test_the_file_rolls_over_and_keeps_a_few_old_files(tmp_path: Path) -> None:
    target = local_log.start(tmp_path)
    logger = logging.getLogger("coilem.test")
    line = "x" * 1000
    for _ in range(local_log.MAX_BYTES * (local_log.BACKUPS + 2) // 1000):
        logger.info(line)

    files = sorted(p.name for p in target.parent.iterdir())
    assert files == ["coilem.log", *(f"coilem.log.{n}" for n in range(1, local_log.BACKUPS + 1))]
    assert all(p.stat().st_size <= local_log.MAX_BYTES + 2000 for p in target.parent.iterdir())


def test_a_file_that_cannot_be_moved_keeps_every_line_until_it_can(
        tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    """Windows refuses to rename a file another coilEM window has open."""

    target = local_log.start(tmp_path)
    logger = logging.getLogger("coilem.test")
    line = "x" * 1000
    older = target.with_name("coilem.log.1")
    older.write_text("an earlier log\n", encoding="utf-8")
    replace, refusals = local_log.os.replace, []

    def refuse(source: str, destination: str) -> None:
        refusals.append(source)
        raise PermissionError(32, "The process cannot access the file because it is being used by another process")

    monkeypatch.setattr(local_log.os, "replace", refuse)
    lines = local_log.MAX_BYTES * 2 // 1000
    for index in range(lines):
        logger.info("%d %s", index, line)

    # Every line is in the one file, the older file is untouched, and nothing was printed.
    text = target.read_text(encoding="utf-8")
    assert all(f" {index} {line}" in text for index in (0, lines // 2, lines - 1))
    assert target.stat().st_size > local_log.MAX_BYTES
    assert sorted(p.name for p in target.parent.iterdir()) == ["coilem.log", "coilem.log.1"]
    assert older.read_text(encoding="utf-8") == "an earlier log\n"
    assert len(refusals) == 1 and "Traceback" not in capsys.readouterr().err

    # The other window has closed, and the wait is over: the file rolls over again.
    monkeypatch.setattr(local_log.os, "replace", replace)
    monkeypatch.setattr(local_log._handler, "_retry_at", 0.0)
    logger.info("after")
    assert target.read_text(encoding="utf-8").endswith("after\n")
    assert target.stat().st_size < 1000
    assert sorted(p.name for p in target.parent.iterdir()) == ["coilem.log", "coilem.log.1", "coilem.log.2"]
    assert target.with_name("coilem.log.2").read_text(encoding="utf-8") == "an earlier log\n"


def test_a_folder_that_cannot_be_written_means_no_file_and_no_error(tmp_path: Path) -> None:
    blocked = tmp_path / "data"
    blocked.write_text("a file where the folder should be", encoding="utf-8")

    assert local_log.start(blocked) is None
    logging.getLogger("coilem").error("still fine")
