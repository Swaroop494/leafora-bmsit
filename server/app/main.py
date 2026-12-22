from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.routers import auth, campus, health, me, ml, trees

media_root = Path(settings.media_root)
media_root.mkdir(parents=True, exist_ok=True)

app = FastAPI(
    title="Leafora API",
    version="0.1.0",
    description="BMSIT&M Campus Tree Health Inventory, USN Auth & PostGIS Spatial API.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(auth.router)
app.include_router(campus.router)
app.include_router(trees.router)
app.include_router(me.router)
app.include_router(ml.router)
app.mount("/media", StaticFiles(directory=str(media_root)), name="media")
