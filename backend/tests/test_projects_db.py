"""Which database holds the cloud projects when DB_NAME is not set."""
import asyncio

import pytest
from pymongo.errors import OperationFailure

import server


class Mongo:
    """What a database client answers, without a database: name → its projects, or the error code of a refusal."""

    def __init__(self, **kept):
        self.kept, self.asked = kept, []

    def __getitem__(self, name):
        kept, asked = self.kept.get(name, []), self.asked

        class Projects:
            async def find_one(self, *a):
                asked.append(name)
                if isinstance(kept, int):
                    raise OperationFailure("refused", kept)
                return kept[0] if kept else None
        return type("Db", (), {"projects": Projects(), "name": name})()


@pytest.mark.parametrize("kept, name", [
    ({}, "cadrun"),
    ({"opencad": [{"_id": 1}]}, "opencad"),  # a server from before the change keeps its projects
    ({"cadrun": [{"_id": 1}], "opencad": [{"_id": 1}]}, "cadrun"),
    ({"cadrun": 13, "opencad": [{"_id": 1}]}, "opencad"),  # an account that may only read the old one
])
def test_projects_of_an_older_server_stay_reachable(monkeypatch, kept, name):
    monkeypatch.setattr(server, "client", Mongo(**kept))
    assert asyncio.run(server.find_db_name()) == name


def test_another_database_error_is_not_read_as_empty(monkeypatch):
    monkeypatch.setattr(server, "client", Mongo(cadrun=8000, opencad=[{"_id": 1}]))
    with pytest.raises(OperationFailure):
        asyncio.run(server.find_db_name())


def test_the_name_is_looked_up_once_and_a_given_one_never(monkeypatch):
    m = Mongo()
    monkeypatch.setattr(server, "client", m)
    monkeypatch.setattr(server, "db_name", None)
    asyncio.run(server.projects())
    asyncio.run(server.projects())
    assert m.asked == ["cadrun", "opencad"]
    monkeypatch.setattr(server, "db_name", "mine")
    asyncio.run(server.projects())
    assert len(m.asked) == 2
