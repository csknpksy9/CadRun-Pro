"""python3 occt.py <sources of OpenCASCADE>: the compiler (clang of Emscripten 5.0.3) makes a broken function where "try" with a
loop in it stands inside a loop, in two files. There the attempt goes into a function of its own; nothing else changes."""
import re
import sys

TRY = re.compile(r"\n( *)try\n\1\{\n\1  OCC_CATCH_SIGNALS\n(.*?)\n\1\}\s*\n\1catch \((Standard_Failure const& anException)\)\n\1\{\n(.*?)\n\1\}\n", re.S)
OWN = "[&]() __attribute__((noinline)) -> int"  # 0: go on, 1: return true, 2: leave the loop around it


def apart(m):
    tried, failed = m[2].replace("return Standard_True;", "return 1;"), m[4].replace("break;", "return 2;").replace("continue;", "return 0;")
    tried = re.sub(r"(else\s*\{\s*)break;(\s*\}\s*)$", r"\1return 2;\2", tried)
    ways = [w for n, w in ((1, "if (way == 1) return Standard_True;\n"), (2, "if (way == 2) break;\n")) if f"return {n};" in tried + failed]
    return f"\nint way = {OWN} {{\ntry {{\nreturn {OWN} {{\n{tried}\nreturn 0;\n}}();\n}} catch ({m[3]}) {{\n{failed}\n}}\nreturn 0;\n}}();\n(void)way;\n{''.join(ways)}"


for name, times in (("ShapeUpgrade/ShapeUpgrade_ShapeDivide", 1), ("ShapeCustom/ShapeCustom_BSplineRestriction", 3)):
    path = f"{sys.argv[1]}/src/{name}.cxx"
    text = open(path).read()
    if "noinline" not in text:
        text, n = TRY.subn(apart, text)
        assert n == times, (name, n)
        open(path, "w").write(text)
