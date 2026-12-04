"""Dados de cobrança do dono do sistema (WhatsApp e Pix), guardados no banco e editados na tela de Admin.

Ficam no banco, e não no código, para o número e a chave Pix não aparecerem no repositório público.
"""
from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Configuracao, Usuario
from .pix import brcode

CHAVES = ("whatsapp", "pix_chave", "pix_nome", "pix_cidade")


def obter_config(db: Session) -> dict[str, str]:
    linhas = db.scalars(select(Configuracao).where(Configuracao.chave.in_(CHAVES))).all()
    return {c.chave: (c.valor or "") for c in linhas if c.valor}


def salvar_config(db: Session, dados: dict[str, str | None]) -> None:
    existentes = {c.chave: c for c in db.scalars(select(Configuracao).where(Configuracao.chave.in_(CHAVES)))}
    for chave in CHAVES:
        valor = (dados.get(chave) or "").strip() or None
        if chave in existentes:
            existentes[chave].valor = valor
        elif valor:
            db.add(Configuracao(chave=chave, valor=valor))


def normalizar_whatsapp(texto: str | None) -> str | None:
    """Só dígitos, com DDI do Brasil (55) quando vier só com DDD. Devolve None se estiver vazio."""
    d = "".join(ch for ch in (texto or "") if ch.isdigit()).lstrip("0")
    if not d:
        return None
    return "55" + d if len(d) in (10, 11) else d


def formatar_whatsapp(digitos: str | None) -> str | None:
    d = digitos or ""
    if d.startswith("55") and len(d) in (12, 13):
        return f"+55 ({d[2:4]}) {d[4:-4]}-{d[-4:]}"
    return f"+{d}" if d else None


def contato_publico(db: Session) -> dict:
    whats = normalizar_whatsapp(obter_config(db).get("whatsapp"))
    return {"whatsapp": whats, "whatsapp_formatado": formatar_whatsapp(whats)}


def montar_renovacao(db: Session, usuario: Usuario) -> dict:
    """Tudo que a academia precisa para renovar: WhatsApp do dono e Pix já preenchido (valor da mensalidade e identificador)."""
    cfg = obter_config(db)
    academia = usuario.academia
    whats = normalizar_whatsapp(cfg.get("whatsapp"))
    valor = academia.valor_mensal_centavos or None
    pix = None
    if cfg.get("pix_chave") and cfg.get("pix_nome") and cfg.get("pix_cidade"):
        try:
            pix = {
                "copia_e_cola": brcode(cfg["pix_chave"], cfg["pix_nome"], cfg["pix_cidade"], valor,
                                       txid=f"GA{academia.id}", mensagem=f"Mensalidade {academia.nome}"),
                "beneficiario": cfg["pix_nome"],
                "valor_centavos": valor,
                "identificador": f"GA{academia.id}",
            }
        except ValueError:
            pix = None  # chave inválida: melhor não mostrar Pix do que mostrar um código quebrado
    return {"whatsapp": whats, "whatsapp_formatado": formatar_whatsapp(whats), "pix": pix}
