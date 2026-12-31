"""No sign-in and no cloud projects on the device: everything stays on it."""
from fastapi import APIRouter, HTTPException

clerk_router = APIRouter(prefix="/api")


def clerk_config():
    return {"enabled": False}


@clerk_router.get("/clerk/config")
def config():
    return clerk_config()


def require_user():
    raise HTTPException(503, "Bulut kaydı bu kurulumda açık değil")
