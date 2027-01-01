"""The journal of the desktop program: nothing personal gets into it, and a fall is told of at the next start."""
import logging
import re
import subprocess
import sys
import textwrap
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "desktop"), str(ROOT / "backend")]
import journal as J  # noqa: E402


@pytest.fixture
def journal(tmp_path, monkeypatch):
    monkeypatch.setattr(J, "own_names", lambda: ["Ahmet Usta", "ahmet"])
    return J.Journal(tmp_path / "gunluk")


def caught(f):
    try:
        f()
    except Exception as e:
        return e


def raising(e):
    raise e


def test_an_error_keeps_its_kind_and_place_not_the_names(journal):
    log = logging.getLogger("trial-journal")
    log.addHandler(journal)
    try:
        for i, e in enumerate((ValueError("Kanca 9147,25 okunamadı"), KeyError("Kanca"), AttributeError("'NoneType' object has no attribute 'shape'"),
                               ImportError("no x in (C:\\Users\\Ahmet Usta\\CADRUN\\x.dll)"), FileNotFoundError(2, "No such file or directory", "/home/ahmet/Kanca.step"))):
            e = caught(lambda e=e: raising(e))
            log.error("could not read %s", "Kanca.step", exc_info=e, extra={"what": "step" if i else "Kanca gövdesi"})
    finally:
        log.removeHandler(journal)
    text = journal.text()
    assert "Kanca" not in text and "hmet" not in text and "9147" not in text  # longer than any part of the time in front of the line
    assert "trial-journal: ERROR (step)" in text and "'NoneType' object has no attribute 'shape'" in text and "FileNotFoundError: No such file" in text
    assert text.count("test_journal.py:") >= 5 and " raising" in text


def test_lines_of_the_page_are_cleaned_once_more(journal):
    journal.page(["2027-01-01 10:00:00 [hata] x: /home/ahmet/Kanca 1.step", "    index-a.js:1:2 Xe", 5, "2027 AHMET istek cad/import: 400"])
    assert journal.text() == "2027-01-01 10:00:00 [hata] x: …\n    index-a.js:1:2 Xe\n2027 … istek cad/import: 400\n"


def test_it_keeps_one_older_file_and_no_more(journal, monkeypatch):
    monkeypatch.setattr(J, "FULL", 500)
    for i in range(60):
        journal.page([f"satır {i}"])
    assert sorted(f.name for f in journal.folder.iterdir()) == [J.BEFORE, J.NAME]
    assert journal.text().endswith("satır 59\n") and len(journal.text(50)) <= 50


def session(folder, how):
    code = f"""
        import os, sys, faulthandler
        sys.path.insert(0, {str(ROOT / "desktop")!r})
        from journal import Journal
        j = Journal({str(folder)!r}); j.begin("1.2.3")
        def deep(): {how}
        deep()"""
    return subprocess.run([sys.executable, "-c", textwrap.dedent(code)], capture_output=True, text=True, timeout=30)


def test_a_fall_is_told_of_at_the_next_start(tmp_path):
    folder = tmp_path / "gunluk"
    assert session(folder, "faulthandler._sigsegv()").returncode != 0
    j = J.Journal(folder)
    j.begin("1.2.3")
    try:
        assert j.crashed and "beklenmedik" in j.text() and re.search("Segmentation fault|access violation", j.text()) and " deep" in j.text()
        other = J.Journal(folder)  # a second window: the first one is open and has not fallen
        other._look_back(next(folder.glob("acik-*.txt")))
        assert not other.crashed and len(list(folder.glob("acik-*.txt"))) == 1
    finally:
        j.end()
    assert not list(folder.glob("acik-*.txt"))


def test_an_end_from_outside_is_no_fault_of_the_program(tmp_path):
    folder = tmp_path / "gunluk"
    session(folder, "os._exit(0)")
    j = J.Journal(folder)
    j.begin("1.2.3")
    j.end()
    assert not j.crashed and "kapanışını bildirmedi" in j.text()
    assert session(folder, "j.end()").returncode == 0
    last = J.Journal(folder)
    last.begin("1.2.3")
    last.end()
    assert last.text().count("kapanışını bildirmedi") == 1


def test_a_step_the_kernel_refuses_is_noted_with_its_kind(journal, monkeypatch):
    import cad_engine
    monkeypatch.setattr(cad_engine, "make_feature", lambda f, *a: raising(RuntimeError("Kanca 47")))
    root = logging.getLogger()
    root.addHandler(journal)
    try:
        assert cad_engine.build_state([{"id": "q9", "name": "Kanca", "type": "box", "params": {"x": 47.123}}]).errors
    finally:
        root.removeHandler(journal)
    assert "Kanca" not in journal.text() and "feature (box)" in journal.text() and "RuntimeError\n" in journal.text()
