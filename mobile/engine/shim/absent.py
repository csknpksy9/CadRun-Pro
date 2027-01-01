"""Stands in for packages that are named when the engine starts but have no work to do on a phone or tablet: the pictures and
solvers of cadquery, and the cloud projects of a server."""
import importlib.abc
import importlib.machinery
import sys
import types

NAMES = {"vtkmodules", "nlopt", "casadi", "trame", "pymongo", "dotenv"}


class Absent(types.ModuleType):
    __path__ = []

    def __getattr__(self, name):
        if name.startswith("__"):
            raise AttributeError(name)
        thing = type(name, (Exception,), {})  # some are named in "except"
        setattr(self, name, thing)
        return thing


class Finder(importlib.abc.MetaPathFinder, importlib.abc.Loader):
    def find_spec(self, name, path=None, target=None):
        return importlib.machinery.ModuleSpec(name, self, is_package=True) if name.split(".")[0] in NAMES else None

    def create_module(self, spec):
        return Absent(spec.name)

    def exec_module(self, module):
        pass


class Rest(Finder):
    """The modules of OpenCASCADE that native/ocp.py leaves out: cadquery names them, nothing here uses them"""
    def find_spec(self, name, path=None, target=None):
        return importlib.machinery.ModuleSpec(name, self) if name.startswith("OCP.") else None


sys.meta_path.insert(0, Finder())
sys.meta_path.append(Rest())
import OCP  # noqa: E402

OCP.__path__ = []  # a single file holds all its modules; only a "package" is asked for more
