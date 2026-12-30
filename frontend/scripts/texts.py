"""The texts of the server for texts.mjs: every string with the gaps of f-strings as {0}, without the descriptions of functions."""
import ast
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
found = []


def glue(n):
    if isinstance(n, ast.Constant):
        return n.value if isinstance(n.value, str) else "{0}"
    if isinstance(n, ast.JoinedStr):
        return "".join(v.value if isinstance(v, ast.Constant) else "{0}" for v in n.values)
    if isinstance(n, ast.BinOp) and isinstance(n.op, ast.Add):
        return glue(n.left) + glue(n.right)
    return "{0}"


def is_text(n):
    if isinstance(n, ast.BinOp):
        return isinstance(n.op, ast.Add) and (is_text(n.left) or is_text(n.right))
    return isinstance(n, ast.JoinedStr) or (isinstance(n, ast.Constant) and isinstance(n.value, str))


def go(n, name, why):
    if isinstance(n, ast.Expr) and isinstance(n.value, ast.Constant):
        return
    if is_text(n):
        found.append([glue(n), name, why])
        parts = n.values if isinstance(n, ast.JoinedStr) else [n.left, n.right] if isinstance(n, ast.BinOp) else []
        for p in parts:
            if not isinstance(p, ast.Constant):
                go(p, name, why)
        return
    if isinstance(n, ast.Call):
        why = getattr(n.func, "id", None) or getattr(n.func, "attr", "call")
    elif isinstance(n, ast.Compare):
        why = "compare"
    elif isinstance(n, (ast.Dict, ast.Assign, ast.Subscript, ast.Return)):
        why = type(n).__name__
    for c in ast.iter_child_nodes(n):
        go(c, name, why)


for folder in ("backend", "backend/cam", "desktop"):
    for f in sorted((ROOT / folder).glob("*.py")):
        if f.name != "net_audit.py":  # measures the program from outside, no user sees it
            go(ast.parse(f.read_text(encoding="utf-8")), f.name, "")
sys.stdout.reconfigure(encoding="utf-8")
json.dump(found, sys.stdout, ensure_ascii=False)
