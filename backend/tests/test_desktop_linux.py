"""What the desktop program does only on Linux."""
import importlib.util
import sys
from pathlib import Path

import pytest

if not sys.platform.startswith("linux"):
    pytest.skip("Linux only", allow_module_level=True)
spec = importlib.util.spec_from_file_location("desktop_linux", Path(__file__).resolve().parents[2] / "desktop" / "linux.py")
linux = importlib.util.module_from_spec(spec)
spec.loader.exec_module(linux)


def test_other_programs_do_not_get_the_libraries_of_cadrun():
    env = {"HOME": "/h", "LD_LIBRARY_PATH": "/opt/cadrun/_internal", "QT_API": "pyside6", "QTWEBENGINE_DISABLE_SANDBOX": "1", "_PYI_ARCHIVE_FILE": "x"}
    assert linux.outside_env(env) == {"HOME": "/h"}
    assert linux.outside_env({**env, "LD_LIBRARY_PATH_ORIG": "/own"}) == {"HOME": "/h", "LD_LIBRARY_PATH": "/own"}


def test_an_empty_window_is_remembered_until_the_next_version(tmp_path):
    assert not linux.plain_graphics(tmp_path, "0.59.1")
    (tmp_path / "graphics.txt").write_text("0.59.1")
    assert linux.plain_graphics(tmp_path, "0.59.1") and not linux.plain_graphics(tmp_path, "0.59.2")


def test_the_sandbox_question_is_answered_without_harm():
    assert linux.sandbox_works() in (True, False)
