"""O servidor do modelo em Python: um app ASGI (FastAPI) que o LifeOS sobe com
`uvicorn --app-dir servidor main:app` (o compose gerado por ponte/src/apps/infra.ts).

Responde embaixo do prefixo do portão (LIFEOS_BASE, ex.: /apps/exemplo-python/):
  GET  <base>           a tela: tela/dist/ (o build do tela/ React, o mesmo do modelo app-react) ou uma página mínima
  GET  <base>api/oi     um JSON de "oi"
  GET  <base>api/itens  {"itens": [{id, texto, criado_em}]}, do mais novo para o mais velho
  POST <base>api/itens  {"texto"} (obrigatório, até 200 caracteres) -> {"item"}
O banco é o SQLite em LIFEOS_DB (/dados/app.db); as tabelas vêm de servidor/migracoes/, que o LifeOS aplica antes de
subir. Os arquivos do app ficam em LIFEOS_ARQUIVOS (/arquivos).
"""

import os
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

BASE = (os.environ.get("LIFEOS_BASE") or "/").rstrip("/") + "/"
ARQUIVO_DO_BANCO = os.environ.get("LIFEOS_DB", "/dados/app.db")
TELA = Path(__file__).resolve().parent.parent / "tela" / "dist"
MAXIMO = 200

app = FastAPI(title="Exemplo em Python", docs_url=f"{BASE}api/docs", openapi_url=f"{BASE}api/openapi.json", redoc_url=None)
api = APIRouter(prefix=f"{BASE}api")


def banco() -> sqlite3.Connection:
    db = sqlite3.connect(ARQUIVO_DO_BANCO, timeout=5)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA journal_mode = WAL")
    return db


class NovoItem(BaseModel):
    texto: str = ""


@api.get("/oi")
def oi():
    return {"ok": True, "app": "exemplo-python", "mensagem": "Oi do modelo em Python", "hora": datetime.now(timezone.utc).isoformat()}


@api.get("/itens")
def listar_itens():
    with closing(banco()) as db:
        return {"itens": [dict(r) for r in db.execute("SELECT id, texto, criado_em FROM itens ORDER BY id DESC LIMIT 500")]}


@api.post("/itens", status_code=201)
def criar_item(novo: NovoItem):
    texto = novo.texto.strip()
    if not texto:
        raise HTTPException(400, "Escreva alguma coisa")
    if len(texto) > MAXIMO:
        raise HTTPException(400, f"No máximo {MAXIMO} caracteres (tem {len(texto)})")
    with closing(banco()) as db, db:
        r = db.execute("INSERT INTO itens (texto, criado_em) VALUES (?, ?) RETURNING id, texto, criado_em", (texto, datetime.now(timezone.utc).isoformat())).fetchone()
        return {"item": dict(r)}


app.include_router(api)

if TELA.is_dir():
    # a tela React já construída (tela/dist): servida no prefixo do app
    app.mount(BASE, StaticFiles(directory=TELA, html=True), name="tela")
else:

    @app.get(BASE, response_class=HTMLResponse)
    def pagina():
        return f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Exemplo em Python</title>
<style>:root {{ color-scheme: light dark; }} body {{ font: 15px/1.5 system-ui, sans-serif; padding: 32px; max-width: 560px; }}</style></head>
<body><h1>Oi! Eu sou o modelo em Python.</h1><p>A API responde em <code>{BASE}api/oi</code>. A tela React entra em
<code>tela/</code> (o build vai para <code>tela/dist/</code>).</p></body></html>"""
