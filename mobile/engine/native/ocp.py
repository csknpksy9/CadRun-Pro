"""The part of the Python bindings of OpenCASCADE that the engine names: python3 ocp.py <sources of OCP> <folder> <Python code>...

Writes <folder>/OCP.cpp, which registers only the modules needed, and <folder>/modules.txt. Needed are those named in the code,
those with the base classes of their classes or with values they give to arguments, and a few whose types appear in signatures."""
import glob
import os
import re
import sys

PICTURES = {"IVtk", "IVtkOCC", "IVtkVTK", "Font", "Graphic3d", "Aspect", "VrmlAPI", "RWGltf", "StdPrs", "Prs3d"}  # named by cadquery, never used here
SIGNATURES = """Standard NCollection TColStd TCollection Message gp TColgp TopTools TopoDS TopLoc TopAbs Geom Geom2d GeomAbs Poly
Transfer XSControl Interface IFSelect StepData IGESData""".split()


def top_level(text):
    parts, depth, cur = [], 0, ""
    for ch in text:
        depth += (ch in "<(") - (ch in ">)")
        if ch == "," and depth == 0:
            parts.append(cur.strip())
            cur = ""
        else:
            cur += ch
    return [*parts, cur.strip()]


def modules(src, code):
    every = {re.sub(r"_pre\.cpp$", "", os.path.basename(f)) for f in glob.glob(f"{src}/*_pre.cpp")}
    home, bases, given = {}, {}, {}
    for m in every:
        text = "".join(open(f, errors="replace").read() for x in ("_pre.cpp", ".cpp", "_tmpl.hxx") if os.path.exists(f := f"{src}/{m}{x}"))
        bases[m] = set()
        for c in re.findall(r"py::class_<([^;{}]*?)>\s*\(\s*m\s*[,.]", text):
            first, *more = top_level(c)
            home.setdefault(first.split()[-1] if first else "", m)
            bases[m] |= {b.split()[-1] for b in more if b and not re.match(r"(opencascade::handle|std::|py::nodelete|shared_ptr|unique_ptr)", b)}
        # a value given to an argument beforehand is made when the module registers itself
        given[m] = {n for v in re.findall(r'py::arg\("[^"]*"\) *= *([^;"]*)', text) for n in re.findall(r"\b([A-Z][A-Za-z0-9]*)_[A-Z]\w*", v)} & every
    need = set(SIGNATURES)
    for r in code:
        for f in glob.glob(f"{r}/**/*.py", recursive=True):
            if f.endswith("/assembly.py"):  # the assemblies of cadquery, with drivers for XML and binary documents; the engine has its own
                continue
            need |= set(re.findall(r"OCP\.([A-Za-z0-9_]+)", open(f, errors="replace").read()))
    need = (need & every) - PICTURES
    todo = list(need)
    while todo:
        m = todo.pop()
        for h in {home.get(b) for b in bases[m]} | given[m]:
            if h and h not in need:
                need.add(h)
                todo.append(h)
    return sorted(need)


def main(src, out, *code):
    need = modules(src, code)
    keep = []
    for line in open(f"{src}/OCP.cpp"):
        m = re.search(r"\bregister_(\w+?)(_enums)?\(", line)
        if not m or m[1] in need:
            keep.append(line)
    open(f"{out}/OCP.cpp", "w").writelines(keep)
    open(f"{out}/modules.txt", "w").write("\n".join(need) + "\n")
    print(len(need), "modules")


if __name__ == "__main__":
    main(*sys.argv[1:])
