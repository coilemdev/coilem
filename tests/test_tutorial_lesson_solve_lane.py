"""Lesson solves on the app's one solve lane.

Lessons 20 to 22 stop their long solves when the lesson is left. Every lesson
solve frees the lane only once its worker has returned, and a cancelled one is
answered as cancelled.
"""

from __future__ import annotations

import asyncio
import threading
import time
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from backend import crash_report
from backend.public_main import create_app
from backend.public_routes import solve as solve_routes
from backend.public_routes import tutorials
from backend.solver_contract import SolveCancelledError


@pytest.fixture(autouse=True)
def _free_lane_and_caches(monkeypatch: pytest.MonkeyPatch):
    solve_routes._ACTIVE_SOLVE.update(running=False, cancelled=False, solver=None, run_writer=None)
    for cache in ("_SPEED_GEAR_CACHE", "_SPEED_GEAR_MAP", "_LOSSES_CACHE", "_ARM_JOINT_CACHE", "_ARM_JOINT_MOTORS"):
        monkeypatch.setattr(tutorials, cache, {})
    yield
    solve_routes._ACTIVE_SOLVE.update(running=False, cancelled=False, solver=None, run_writer=None)


class _Request:
    """A request whose connection closes when ``leave`` is set."""

    def __init__(self) -> None:
        self.leave = asyncio.Event()
        self.sent_body = False

    async def receive(self) -> dict[str, Any]:
        if not self.sent_body:
            self.sent_body = True
            return {"type": "http.request", "body": b"", "more_body": False}
        await self.leave.wait()
        return {"type": "http.disconnect"}


class _Solver:
    def __init__(self) -> None:
        self.stop = threading.Event()
        self.cancels = 0

    def cancel_active_solve(self) -> None:
        self.cancels += 1
        self.stop.set()

    def work(self, seconds: float) -> str:
        """A solve that takes ``seconds`` unless it is cancelled first."""

        if self.stop.wait(seconds):
            raise SolveCancelledError("Solve cancelled by user.")
        return "solved"


def test_the_wait_returns_the_result_while_the_lesson_is_open() -> None:
    async def run() -> Any:
        solver = _Solver()
        return await tutorials._wait_for_lesson_worker(
            _Request(), solve_routes._run_solver_thread(solver.work, 0.05), timeout=5.0)  # type: ignore[arg-type]

    assert asyncio.run(run()) == "solved"


def test_the_wait_ends_when_the_lesson_is_left_and_the_lane_is_free_once_the_worker_returns() -> None:
    async def run() -> float:
        solver, request = _Solver(), _Request()
        solve_routes._claim_solve(solver)  # type: ignore[arg-type]
        worker = solve_routes._run_solver_thread(solver.work, 30.0)
        asyncio.get_running_loop().call_later(0.1, request.leave.set)
        started = time.monotonic()
        with pytest.raises(SolveCancelledError, match="lesson was closed"):
            await tutorials._wait_for_lesson_worker(request, worker, timeout=30.0)  # type: ignore[arg-type]
        waited = time.monotonic() - started
        # The route's ``finally``: the worker is told to stop, and the lane stays claimed until it has.
        assert not worker.done() and solver.cancels == 0
        tutorials._release_lesson_solve(solver, worker)  # type: ignore[arg-type]
        assert solver.cancels == 1 and solve_routes._ACTIVE_SOLVE["running"]
        with pytest.raises(SolveCancelledError):
            await worker
        await asyncio.sleep(0)
        assert not solve_routes._ACTIVE_SOLVE["running"]
        return waited

    assert asyncio.run(run()) < 5.0


def test_the_wait_ends_at_its_time_limit() -> None:
    async def run() -> None:
        solver = _Solver()
        worker = solve_routes._run_solver_thread(solver.work, 30.0)
        try:
            with pytest.raises(TimeoutError):
                await tutorials._wait_for_lesson_worker(_Request(), worker, timeout=0.2)  # type: ignore[arg-type]
        finally:
            solver.cancel_active_solve()

    asyncio.run(run())


def test_a_connection_that_cannot_be_watched_does_not_stop_the_solve() -> None:
    class Unwatchable:
        async def receive(self) -> dict[str, Any]:
            raise RuntimeError("no messages")

    async def run() -> Any:
        solver = _Solver()
        return await tutorials._wait_for_lesson_worker(
            Unwatchable(), solve_routes._run_solver_thread(solver.work, 0.3), timeout=5.0)  # type: ignore[arg-type]

    assert asyncio.run(run()) == "solved"


def test_the_next_lesson_waits_for_a_stopping_lesson_solve_but_not_for_a_design_solve(monkeypatch: pytest.MonkeyPatch) -> None:
    async def run() -> None:
        first, second = _Solver(), _Solver()
        await tutorials._claim_lesson_solve(first)  # type: ignore[arg-type]
        worker = solve_routes._run_solver_thread(first.work, 30.0)
        # The first lesson is left; its worker takes a moment to return.
        asyncio.get_running_loop().call_later(0.2, tutorials._release_lesson_solve, first, worker)
        await tutorials._claim_lesson_solve(second)  # type: ignore[arg-type]
        assert solve_routes._ACTIVE_SOLVE["solver"] is second
        solve_routes._release_solve(second)  # type: ignore[arg-type]

        # A solve of the learner's own design holds the lane: the lesson is refused at once.
        design = _Solver()
        solve_routes._claim_solve(design)  # type: ignore[arg-type]
        started = time.monotonic()
        with pytest.raises(HTTPException) as refused:
            await tutorials._claim_lesson_solve(_Solver())  # type: ignore[arg-type]
        assert refused.value.status_code == 409 and time.monotonic() - started < 1.0
        solve_routes._release_solve(design)  # type: ignore[arg-type]

        # A lesson solve that keeps running is waited for only briefly.
        monkeypatch.setattr(tutorials, "_LESSON_HANDOVER_S", 0.2)
        await tutorials._claim_lesson_solve(first)  # type: ignore[arg-type]
        with pytest.raises(HTTPException):
            await tutorials._claim_lesson_solve(second)  # type: ignore[arg-type]
        solve_routes._release_solve(first)  # type: ignore[arg-type]

    asyncio.run(run())


def _client() -> TestClient:
    return TestClient(create_app(bound_port=2645), base_url="http://127.0.0.1:2645")


def _stub_the_lesson_twenty_route(monkeypatch: pytest.MonkeyPatch, flux_map: Any) -> None:
    monkeypatch.setattr(tutorials, "_layout_continuous", lambda layout: (10.0, None))
    monkeypatch.setattr(tutorials, "_speed_gear_flux_map", flux_map)
    monkeypatch.setattr(tutorials, "winding_resistance",
                        lambda config: SimpleNamespace(phase_resistance_ohm=0.06, winding_temperature_C=20.0))
    monkeypatch.setattr(tutorials, "torque_speed_envelope", lambda flux, limits, **kwargs: {"map": flux})
    monkeypatch.setattr(tutorials, "_speed_gear_payload", lambda envelope, bus, amps, config: {"bus_V": bus, **envelope})


def test_the_lesson_twenty_route_solves_on_a_worker_and_frees_the_lane(monkeypatch: pytest.MonkeyPatch) -> None:
    threads: list[str] = []

    def flux_map(solver: Any, config: Any, peak_current_a: float) -> str:
        threads.append(threading.current_thread().name)
        assert solve_routes._ACTIVE_SOLVE["solver"] is solver
        return "the map"

    _stub_the_lesson_twenty_route(monkeypatch, flux_map)
    response = _client().get("/tutorials/speed-gear/solve?bus_v=48")
    assert response.status_code == 200 and response.json() == {"bus_V": 48.0, "map": "the map"}
    assert threads == ["coilem-solver"]
    assert not solve_routes._ACTIVE_SOLVE["running"]
    # The other battery reuses the map: no second solve.
    assert _client().get("/tutorials/speed-gear/solve?bus_v=24").json()["bus_V"] == 24.0
    assert threads == ["coilem-solver"]


@pytest.mark.parametrize("path", ["/tutorials/speed-gear/solve?bus_v=48", "/tutorials/losses/solve"])
def test_a_cancelled_lesson_solve_is_answered_as_cancelled_not_as_a_crash(monkeypatch: pytest.MonkeyPatch, path: str) -> None:
    def cancelled(solver: Any, config: Any, peak_current_a: float) -> Any:
        raise SolveCancelledError("Solve cancelled by user.")

    _stub_the_lesson_twenty_route(monkeypatch, cancelled)
    recorded: list[BaseException] = []
    monkeypatch.setattr(crash_report, "record", lambda error, part: recorded.append(error))
    response = _client().get(path)
    assert response.status_code == 409
    assert response.json()["detail"] == {"error_code": "SOLVER_CANCELLED", "message": "Solve cancelled by user."}
    assert recorded == []
    assert not solve_routes._ACTIVE_SOLVE["running"]


# Lessons 9 and 11 to 19: single solves on the same lane.

_OLDER_SOLVE_ROUTES = [
    "/tutorials/lesson-1/field-composition/pm",
    "/tutorials/lesson-1/field-composition/armature",
    "/tutorials/motor-constants/solve",
    "/tutorials/magnet-circuit/solve",
    "/tutorials/slots-poles/solve",
    "/tutorials/layouts/solve",
    "/tutorials/cogging/solve",
    "/tutorials/cogging/skew-load?skew=full",
]


class _LessonSolver:
    """Stands in for the lesson's Magneto2D solver; ``made`` lists the ones the routes built."""

    made: list[_LessonSolver] = []

    def __init__(self, **kwargs: Any) -> None:
        self.stop = threading.Event()
        self.unwound = threading.Event()
        self.returned = threading.Event()
        self.cancels = 0
        _LessonSolver.made.append(self)

    def cancel_active_solve(self) -> None:
        self.cancels += 1
        self.stop.set()

    def solve(self, config: Any) -> Any:
        raise SolveCancelledError("Solve cancelled by user.")


class _SlowLessonSolver(_LessonSolver):
    def solve(self, config: Any) -> Any:
        """Runs until it is cancelled, then takes until ``unwound`` to return."""

        try:
            self.stop.wait(30.0)
            self.unwound.wait(30.0)
            raise SolveCancelledError("Solve cancelled by user.")
        finally:
            self.returned.set()


@pytest.fixture
def lesson_solver(monkeypatch: pytest.MonkeyPatch):
    def use(solver_class: type[_LessonSolver]) -> list[_LessonSolver]:
        monkeypatch.setattr(_LessonSolver, "made", [])
        monkeypatch.setattr(tutorials, "Magneto2DSolver", solver_class)
        # Lesson 9 hands the solver to a sweep function: run the solver's own solve.
        for sweep in ("solve_pm_field_sweep", "solve_armature_field_sweep"):
            monkeypatch.setattr(tutorials, sweep, lambda config, solver_factory: solver_factory().solve(config))
        for cache in ("_MOTOR_CONSTANTS_CACHE", "_MAGNET_CIRCUIT_CACHE", "_SLOTS_POLES_CACHE", "_LAYOUT_CACHE",
                      "_COGGING_CACHE", "_SKEW_LOAD_CACHE", "_SKEW_LOAD_SLICE_CACHE"):
            monkeypatch.setattr(tutorials, cache, {})
        return _LessonSolver.made

    return use


@pytest.mark.parametrize("path", _OLDER_SOLVE_ROUTES)
def test_a_cancelled_solve_in_an_older_lesson_is_answered_as_cancelled(
        monkeypatch: pytest.MonkeyPatch, lesson_solver: Any, path: str) -> None:
    made = lesson_solver(_LessonSolver)
    recorded: list[BaseException] = []
    monkeypatch.setattr(crash_report, "record", lambda error, part: recorded.append(error))
    response = _client().get(path)
    assert response.status_code == 409, response.text
    assert response.json()["detail"] == {"error_code": "SOLVER_CANCELLED", "message": "Solve cancelled by user."}
    assert recorded == [] and len(made) == 1
    assert not solve_routes._ACTIVE_SOLVE["running"]


def test_an_older_lesson_that_times_out_keeps_the_lane_until_its_worker_has_returned(
        monkeypatch: pytest.MonkeyPatch, lesson_solver: Any) -> None:
    made = lesson_solver(_SlowLessonSolver)
    wait = solve_routes._wait_for_worker
    monkeypatch.setattr(tutorials, "_wait_for_worker", lambda worker, *, timeout: wait(worker, timeout=0.2))

    async def run() -> None:
        with pytest.raises(HTTPException) as timed_out:
            await tutorials.cogging_solve(poles=8, magnet_arc_pct=tutorials.LESSON_ONE_DEFAULT_MAGNET_ARC_PCT)
        assert timed_out.value.status_code == 504
        (solver,) = made
        # The worker was told to stop and is still unwinding: the lane stays claimed.
        assert solver.cancels == 1 and not solver.returned.is_set()
        assert solve_routes._ACTIVE_SOLVE["solver"] is solver
        with pytest.raises(HTTPException) as refused:
            solve_routes._claim_solve(_Solver())  # type: ignore[arg-type]
        assert refused.value.status_code == 409
        solver.unwound.set()
        deadline = time.monotonic() + 5.0
        while solve_routes._ACTIVE_SOLVE["running"] and time.monotonic() < deadline:
            await asyncio.sleep(0.02)
        assert solver.returned.is_set() and not solve_routes._ACTIVE_SOLVE["running"]

    asyncio.run(run())
