"""When a version is given out: all systems at the same moment (.github/yayim.py)."""
import importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("yayim", ROOT / ".github" / "yayim.py")
yayim = importlib.util.module_from_spec(spec)
spec.loader.exec_module(yayim)

ALL = dict(windows="success", macos="success", linux="success", mobile="none")
FILES = ["CADRUN-Kurulum-0.9.1.exe", "CADRUN-Kurulum-0.9.1-Mac.dmg", "CADRUN-Kurulum-0.9.1-Linux.deb", "CADRUN-Kurulum-0.9.1-Linux.AppImage"]


def says(released=None, by_hand=False, now=False, ahead=True, changed=True, **more):
    return yayim.decide({n: (s, 1) for n, s in {**ALL, **more}.items()}, released, by_hand, now, ahead, changed)[0]


def test_nobody_gets_a_version_before_the_others():
    assert says() == "publish"
    for name in ("windows", "macos", "linux"):
        for state in ("running", "failed", "replaced", "none"):
            assert says(**{name: state}) == "wait"
            assert says(by_hand=True, **{name: state}) == "wait"


def test_the_phone_package_is_waited_for_when_the_commit_has_one():
    assert says(mobile="running") == says(mobile="failed") == "wait"
    assert says(mobile="success") == "publish"


def test_an_urgent_version_does_not_wait_and_the_others_join():
    assert says(by_hand=True, now=True, macos="running") == "publish"
    assert says(by_hand=True, now=True, windows="failed", macos="running") == "wait"
    assert says(released=FILES[:1], macos="running", linux="running") == "skip"
    assert says(released=FILES[:1], macos="running") == "publish"
    assert says(released=FILES) == "skip"
    assert says(released=FILES, mobile="success") == "publish"


def test_only_newer_versions_with_a_change_come_out_by_themselves():
    assert says(ahead=False) == says(changed=False) == "skip"
    assert says(by_hand=True, ahead=False, changed=False) == "publish"
    inside = [f for f in ("README.md", "docs/a.md", ".github/workflows/x.yml", "backend/tests/test_a.py", "backend/cam/post.py", "frontend/public/manual/a.pdf", "desktop/main.py") if not yayim.NOT_IN_PACKAGES.match(f)]
    assert inside == ["backend/cam/post.py", "frontend/public/manual/a.pdf", "desktop/main.py"]


def test_a_commit_with_a_known_fault_is_held_back():
    text = "# note\nabcdef1 why\n"
    assert yayim.held("abcdef1" + "0" * 33, text) == "why"
    assert yayim.held("abcdef2" + "0" * 33, text) is None
    lines = (ROOT / ".github" / "yayim-tutulan.txt").read_text(encoding="utf-8").splitlines()
    assert all(yayim.held(line.split(" ")[0].ljust(40, "0"), line) for line in lines if not line.startswith("#"))


def test_the_newest_run_of_a_commit_counts():
    run = lambda id, name, status, conclusion=None, **more: dict(id=id, name=name, status=status, conclusion=conclusion, event="push", head_branch="main") | more
    got = yayim.newest([run(1, "macos", "completed", "failure"), run(5, "macos", "in_progress"), run(2, "windows", "completed", "success"), run(3, "linux", "completed", "cancelled"), run(9, "windows", "queued", head_branch="x")])
    assert {n: s for n, (s, _) in got.items()} == dict(windows="success", macos="running", linux="replaced", mobile="none")


def test_the_text_names_only_what_is_there(tmp_path):
    for f in FILES:
        (tmp_path / f).write_bytes(b"x")
    files = [tmp_path / f for f in FILES]
    whole, one = yayim.notes("0.9.1", files, "Yenilik", "a/b"), yayim.notes("0.9.1", files[:1], "Yenilik", "a/b")
    assert all(w in whole for w in ("**Windows", "**Mac", "**Linux", "Yenilik", "2d711642b726b04401627ca9fbac32f5c8530fb1903cc4db02258717921a4881")) and "Android" not in whole
    assert "**Mac" not in one and "**Linux" not in one
    assert yayim.news_of("| 0.10 | 1 Ocak | On |\n| 0.9 | 1 Ocak | Dokuz | on |\n", "0.9.1") == "Dokuz | on"
    assert yayim.news_of((ROOT / "SURUMLER.md").read_text(encoding="utf-8"), "0.61.18").startswith("Linux masaüstü programı")
