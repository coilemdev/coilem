"""Rerun a release run only when its failed jobs never got a runner."""

from __future__ import annotations

import json

from tools.release import rerun_starved

# The shape of release run 45676154205, attempt 2: the arm64 wheel never got a runner.
STARVED = [
    {"name": "Wheel (linux-x86_64)", "conclusion": "success", "steps": [{"name": "Build"}]},
    {"name": "Wheel (macos-arm64)", "conclusion": "cancelled", "steps": []},
    {"name": "Publish to PyPI", "conclusion": "skipped", "steps": []},
]


def _fake(jobs):
    calls = []

    def run(arguments):
        calls.append(arguments)
        return "\n".join(json.dumps(job) for job in jobs) if arguments[0] == "api" else ""

    return run, calls


def test_a_job_no_runner_picked_up_is_rerun() -> None:
    run, calls = _fake(STARVED)

    said = rerun_starved.decide("coilemdev/coilem", "45676154205", 2, run)

    assert said == "rerunning jobs no runner picked up: Wheel (macos-arm64)"
    assert calls[0][:3] == ["api", "--paginate", "repos/coilemdev/coilem/actions/runs/45676154205/attempts/2/jobs"]
    assert calls[1] == ["run", "rerun", "45676154205", "--failed", "--repo", "coilemdev/coilem"]


def test_a_job_that_ran_and_failed_is_left_for_a_person() -> None:
    jobs = [*STARVED, {"name": "Acceptance (macos-arm64, Python 3.12)", "conclusion": "failure", "steps": [{"name": "Test"}]}]
    run, calls = _fake(jobs)

    assert rerun_starved.decide("coilemdev/coilem", "1", 1, run) == "a job ran and failed: left for a person"
    assert len(calls) == 1


def test_reruns_stop_after_the_third_attempt() -> None:
    run, calls = _fake(STARVED)

    assert rerun_starved.decide("coilemdev/coilem", "1", rerun_starved.MAX_ATTEMPT, run).startswith("attempt 3")
    assert calls == []


def test_a_run_with_nothing_failed_is_not_starved() -> None:
    assert not rerun_starved.starved([{"name": "x", "conclusion": "skipped", "steps": []}])


def test_the_workflow_watches_the_release_workflow_by_its_name() -> None:
    from pathlib import Path

    root = Path(__file__).resolve().parents[1]
    release = (root / ".github/workflows/release-wheels.yml").read_text(encoding="utf-8")
    watcher = (root / ".github/workflows/rerun-starved-release-jobs.yml").read_text(encoding="utf-8")
    name = release.splitlines()[0].removeprefix("name: ").strip()
    assert f'workflows: ["{name}"]' in watcher
    assert "tools/release/rerun_starved.py" in watcher
