"""coilEM's log file on the user's own computer.

When the ``coilem`` launcher starts the app, what it reports and any error it
did not expect are also written to ``logs/coilem.log`` in the data folder
(see :func:`backend.solve_workspace.user_data_root`). The file is never sent
anywhere: it is there so a user can read it, or attach it to an issue
themselves. A crash report (``backend/crash_report.py``) holds far less.

- The file rolls over at :data:`MAX_BYTES`, keeping :data:`BACKUPS` older
  files, so it stays small. While it cannot be rolled over it keeps growing
  instead (on Windows, when a second coilEM window has the same file open).
- Error tracebacks are written in full: they can name local paths and quote
  design values, which is why they stay on the computer.
- Logging never stops coilEM: a folder that cannot be written means no file.
"""

from __future__ import annotations

import logging
import os
import platform
import sys
import time
from logging.handlers import RotatingFileHandler
from pathlib import Path

from backend import __version__

LOG_DIR = "logs"
LOG_FILE = "coilem.log"
MAX_BYTES = 1_000_000
BACKUPS = 3
#: After a rollover that could not be done, how long until the next try.
ROLLOVER_RETRY_S = 60.0
#: coilEM's own loggers, and the server's, whose error logger records unhandled request errors.
LOGGERS = ("coilem", "uvicorn.error")
FORMAT = "%(asctime)s %(levelname)s %(name)s: %(message)s"



class _LogFile(RotatingFileHandler):
    """A rotating log file that keeps writing when its file cannot be rolled over.

    On Windows a file that another process has open cannot be renamed, and a
    second coilEM window on the same data folder has ``coilem.log`` open.
    ``RotatingFileHandler`` would then fail at every later line: the line is
    not written and a traceback is printed instead. Here the file is first
    checked to be movable. When it is not, writing goes on in the same file,
    past :data:`MAX_BYTES`, and the rollover is tried again after
    :data:`ROLLOVER_RETRY_S`. The older files are not touched by a refused try.
    """

    _retry_at = 0.0

    def shouldRollover(self, record: logging.LogRecord) -> bool:
        return time.monotonic() >= self._retry_at and bool(super().shouldRollover(record))

    def doRollover(self) -> None:
        if self.stream:
            self.stream.close()
            self.stream = None
        aside = self.baseFilename + ".moving"
        try:
            os.replace(self.baseFilename, aside)
            os.replace(aside, self.baseFilename)
        except OSError:
            self._retry_at = time.monotonic() + ROLLOVER_RETRY_S
            self.stream = self._open()
            return
        super().doRollover()


_handler: RotatingFileHandler | None = None


def path(root: Path) -> Path:
    return root / LOG_DIR / LOG_FILE


def start(root: Path) -> Path | None:
    """Write coilEM's log to ``root/logs/coilem.log`` from now on.

    Returns the file, or ``None`` when it cannot be written. Calling it again
    does nothing.
    """

    global _handler
    if _handler is not None:
        return Path(_handler.baseFilename)
    target = path(root)
    try:
        target.parent.mkdir(parents=True, exist_ok=True)
        handler = _LogFile(target, maxBytes=MAX_BYTES, backupCount=BACKUPS, encoding="utf-8")
    except OSError:
        return None
    handler.setLevel(logging.INFO)
    handler.setFormatter(logging.Formatter(FORMAT))
    for name in LOGGERS:
        logger = logging.getLogger(name)
        logger.addHandler(handler)
        if logger.getEffectiveLevel() > logging.INFO:
            logger.setLevel(logging.INFO)
    _handler = handler
    logging.getLogger("coilem").info(
        "coilEM %s started (%s, Python %d.%d)",
        __version__,
        platform.system() or "unknown",
        sys.version_info.major,
        sys.version_info.minor,
    )
    return target


def stop() -> None:
    """Detach and close the log file. Used by tests."""

    global _handler
    if _handler is None:
        return
    for name in LOGGERS:
        logging.getLogger(name).removeHandler(_handler)
    _handler.close()
    _handler = None
