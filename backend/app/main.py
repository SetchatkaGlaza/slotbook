"""SlotBook: онлайн-запись в салон через Telegram Mini App.

Один процесс FastAPI: API для Mini App и админки, бот (getUpdates), планировщик напоминаний
и собранный фронтенд (React) как статика."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .api import admin, demo, miniapp
from .config import APP_DIR, settings
from .db import Session, init_db
from .services.bot import bot

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)   # иначе в лог попадает URL с токеном бота
WEB = APP_DIR / "web"
SEED_MEDIA = APP_DIR / "media"


@asynccontextmanager
async def lifespan(_: FastAPI):
    await init_db()
    if settings.admin_password == "admin123":
        logging.getLogger("slotbook").warning("Пароль админки стандартный (admin123): смените ADMIN_PASSWORD в .env")
    if settings.seed_demo:
        from .seed import seed
        async with Session() as s:
            await seed(s)
    await bot.start()
    yield
    await bot.stop()


app = FastAPI(title="SlotBook API", version="1.0.0", lifespan=lifespan,
              description="Онлайн-запись в салон через Telegram Mini App")
app.include_router(miniapp.router)
app.include_router(admin.router)
app.include_router(demo.router)


@app.get("/api/health")
async def health():
    return {"ok": True, "bot": bot.status, "demo_mode": settings.demo_mode}


@app.get("/media/{name}")
async def media(name: str):
    if "/" in name or ".." in name:
        raise HTTPException(404)
    for base in (settings.data_dir / "media", SEED_MEDIA):
        f = base / name
        if f.is_file():
            return FileResponse(f, headers={"Cache-Control": "public, max-age=86400"})
    raise HTTPException(404)


if (WEB / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=WEB / "assets"), name="assets")


@app.exception_handler(404)
async def spa_fallback(request: Request, exc: HTTPException):  # noqa: ARG001
    path = request.url.path
    if path.startswith(("/api/", "/media/", "/assets/")) or not (WEB / "index.html").is_file():
        detail = getattr(exc, "detail", "Не найдено")
        return JSONResponse({"detail": detail if detail != "Not Found" else "Не найдено"}, status_code=404)
    f = WEB / path.lstrip("/")
    if path != "/" and f.is_file():
        return FileResponse(f)
    return FileResponse(WEB / "index.html", headers={"Cache-Control": "no-cache"})
