"""Calendário de aulas, chamada (presente / falta / justificada) e relatório de frequência."""
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Aluno, Aula, Registro, Turma, Usuario
from ..schemas import AulaIn, AulasRecorrentesIn, ChamadaDiaIn, ChamadaIn
from ..security import usuario_atual
from ..servicos import contagens_por_aluno, percentual

router = APIRouter(prefix="/api", tags=["aulas e frequência"], dependencies=[Depends(usuario_atual)])


def _aula(db: Session, u: Usuario, aula_id: int) -> Aula:
    a = db.get(Aula, aula_id)
    if not a or a.academia_id != u.academia_id:
        raise HTTPException(404, "Aula não encontrada")
    return a


def _valida_turma(db: Session, u: Usuario, turma_id: int | None):
    if turma_id is not None:
        t = db.get(Turma, turma_id)
        if not t or t.academia_id != u.academia_id:
            raise HTTPException(400, "Turma inválida")


def _dict(a: Aula, contagem: dict[str, int] | None = None) -> dict:
    c = contagem or {}
    return {
        "id": a.id, "data": a.data, "hora": a.hora, "titulo": a.titulo, "status": a.status,
        "turma_id": a.turma_id, "turma": a.turma.nome if a.turma else None,
        "presentes": c.get("presente", 0), "faltas": c.get("falta", 0), "justificadas": c.get("justificada", 0),
    }


@router.get("/aulas")
def listar(status: str | None = None, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    q = select(Aula).where(Aula.academia_id == u.academia_id)
    if status:
        q = q.where(Aula.status == status)
    aulas = db.scalars(q.order_by(Aula.data.desc(), Aula.hora.desc())).all()
    cont: dict[int, dict[str, int]] = {}
    for aula_id, st, n in db.execute(
        select(Registro.aula_id, Registro.status, func.count(Registro.id))
        .where(Registro.aula_id.in_([a.id for a in aulas])).group_by(Registro.aula_id, Registro.status)
    ):
        cont.setdefault(aula_id, {})[st] = n
    return [_dict(a, cont.get(a.id)) for a in aulas]


@router.post("/aulas", status_code=201)
def criar(body: AulaIn, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    _valida_turma(db, u, body.turma_id)
    a = Aula(academia_id=u.academia_id, data=body.data, hora=body.hora, titulo=body.titulo.strip(),
             turma_id=body.turma_id, status=body.status)
    db.add(a)
    db.commit()
    return {"id": a.id}


@router.post("/aulas/recorrentes", status_code=201)
def criar_recorrentes(body: AulasRecorrentesIn, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    """Cria várias aulas 'programadas' de uma vez. Datas que já têm aula igual (mesma data, hora e turma) são puladas."""
    if any(d < 0 or d > 6 for d in body.dias_semana):
        raise HTTPException(422, "Dias da semana devem ir de 0 (segunda) a 6 (domingo)")
    if body.data_fim < body.data_inicio:
        raise HTTPException(422, "A data final deve ser depois da inicial")
    if (body.data_fim - body.data_inicio).days > 366:
        raise HTTPException(422, "O período pode ter no máximo 1 ano")
    _valida_turma(db, u, body.turma_id)

    existentes = {
        (a.data, a.hora, a.turma_id)
        for a in db.scalars(select(Aula).where(
            Aula.academia_id == u.academia_id, Aula.data >= body.data_inicio, Aula.data <= body.data_fim))
    }
    dias, criadas, puladas = set(body.dias_semana), 0, 0
    dia = body.data_inicio
    while dia <= body.data_fim:
        if dia.weekday() in dias:
            if (dia, body.hora, body.turma_id) in existentes:
                puladas += 1
            else:
                db.add(Aula(academia_id=u.academia_id, data=dia, hora=body.hora, titulo=body.titulo.strip(),
                            turma_id=body.turma_id, status="programada"))
                criadas += 1
        dia += timedelta(days=1)
    db.commit()
    return {"criadas": criadas, "puladas": puladas}


@router.put("/aulas/{aula_id}")
def editar(aula_id: int, body: AulaIn, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    a = _aula(db, u, aula_id)
    _valida_turma(db, u, body.turma_id)
    a.data, a.hora, a.titulo, a.turma_id, a.status = body.data, body.hora, body.titulo.strip(), body.turma_id, body.status
    db.commit()
    return {"ok": True}


@router.delete("/aulas/{aula_id}")
def excluir(aula_id: int, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    db.delete(_aula(db, u, aula_id))
    db.commit()
    return {"ok": True}


@router.get("/aulas/{aula_id}/chamada")
def ver_chamada(aula_id: int, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    a = _aula(db, u, aula_id)
    q = select(Aluno).where(Aluno.academia_id == u.academia_id, Aluno.status.in_(["ativo", "afastado"]))  # afastado continua na chamada (faltas justificadas)
    if a.turma_id:
        q = q.where(Aluno.turma_id == a.turma_id)
    alunos = db.scalars(q.order_by(Aluno.nome)).all()
    marcados = dict(db.execute(select(Registro.aluno_id, Registro.status).where(Registro.aula_id == a.id)).all())
    freq = contagens_por_aluno(db, [x.id for x in alunos])  # frequência acumulada (aulas realizadas)
    return {
        "aula": _dict(a),
        "alunos": [{"id": x.id, "nome": x.nome, "apelido": x.apelido, "graduacao": x.graduacao, "categoria": x.categoria,
                    "situacao": x.status, "status": marcados.get(x.id), "frequencia": freq[x.id]} for x in alunos],
    }


def _alunos_validos(db: Session, u: Usuario, marcacoes) -> set[int]:
    """Só entram alunos desta academia (ids de fora são ignorados)."""
    ids = {m.aluno_id for m in marcacoes}
    return set(db.scalars(select(Aluno.id).where(Aluno.academia_id == u.academia_id, Aluno.id.in_(ids))))


def _grava_registros(db: Session, aula: Aula, marcacoes, validos: set[int]) -> int:
    """Grava ou atualiza a chamada de cada aluno. Se o mesmo aluno vier duas vezes, vale a última marcação."""
    por_aluno = {m.aluno_id: m.status for m in marcacoes if m.aluno_id in validos}
    existentes = {r.aluno_id: r for r in db.scalars(select(Registro).where(Registro.aula_id == aula.id))}
    for aluno_id, status in por_aluno.items():
        if aluno_id in existentes:
            existentes[aluno_id].status = status
        else:
            db.add(Registro(aula_id=aula.id, aluno_id=aluno_id, status=status))
    return len(por_aluno)


@router.post("/aulas/{aula_id}/chamada")
def salvar_chamada(aula_id: int, body: ChamadaIn, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    a = _aula(db, u, aula_id)
    if a.status == "cancelada":
        raise HTTPException(409, "Esta aula está marcada como cancelada. Reative-a no calendário para fazer a chamada.")
    a.status = "realizada"  # fazer a chamada já conta a aula como realizada (sem passo extra no calendário)
    _grava_registros(db, a, body.marcacoes, _alunos_validos(db, u, body.marcacoes))
    db.commit()
    return {"ok": True}


# ---------------------------------------------------------------- chamada livre (por data e turma)
def _alunos_chamada(db: Session, u: Usuario, turma_id: int | None) -> list[Aluno]:
    q = select(Aluno).where(Aluno.academia_id == u.academia_id, Aluno.status.in_(["ativo", "afastado"]))
    if turma_id:
        q = q.where(Aluno.turma_id == turma_id)
    return list(db.scalars(q.order_by(Aluno.nome)).all())


def _aula_do_dia(db: Session, u: Usuario, dia: date, turma_id: int | None) -> Aula | None:
    """A aula daquele dia e turma. Se houver mais de uma, a não cancelada tem preferência (e a mais cedo)."""
    q = select(Aula).where(Aula.academia_id == u.academia_id, Aula.data == dia,
                           Aula.turma_id.is_(None) if turma_id is None else Aula.turma_id == turma_id)
    aulas = db.scalars(q.order_by(Aula.hora)).all()
    return next((a for a in aulas if a.status != "cancelada"), aulas[0] if aulas else None)


@router.get("/chamada")
def chamada_do_dia(data: date | None = None, turma_id: int | None = None, u: Usuario = Depends(usuario_atual),
                   db: Session = Depends(get_db)):
    """Lista de chamada de um dia (e turma), mesmo que a aula ainda não exista no calendário."""
    dia, turma_id = data or date.today(), turma_id or None
    _valida_turma(db, u, turma_id)
    a = _aula_do_dia(db, u, dia, turma_id)
    alunos = _alunos_chamada(db, u, turma_id)
    marcados = dict(db.execute(select(Registro.aluno_id, Registro.status).where(Registro.aula_id == a.id)).all()) if a else {}
    freq = contagens_por_aluno(db, [x.id for x in alunos])
    return {
        "data": dia, "aula": _dict(a) if a else None,
        "alunos": [{"id": x.id, "nome": x.nome, "apelido": x.apelido, "graduacao": x.graduacao, "categoria": x.categoria, "situacao": x.status,
                    "status": marcados.get(x.id), "frequencia": freq[x.id]} for x in alunos],
    }


@router.post("/chamada")
def salvar_chamada_do_dia(body: ChamadaDiaIn, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    """Salva a chamada informando só a data (e a turma). A aula é criada, ou reaproveitada se já estiver no calendário,
    e passa a contar como realizada automaticamente."""
    if body.data > date.today():
        raise HTTPException(422, "Não dá para fazer a chamada de uma data futura")
    turma_id = body.turma_id or None
    _valida_turma(db, u, turma_id)
    validos = _alunos_validos(db, u, body.marcacoes)
    if not validos:
        raise HTTPException(422, "Marque ao menos um aluno")
    a = _aula_do_dia(db, u, body.data, turma_id)
    if a and a.status == "cancelada" and not body.reativar:
        raise HTTPException(409, "Esta aula está marcada como cancelada. Confirme para fazer a chamada mesmo assim.")
    if a is None:
        a = Aula(academia_id=u.academia_id, turma_id=turma_id, data=body.data, hora=body.hora, titulo="Aula", status="realizada")
        db.add(a)
        db.flush()
    else:
        a.status = "realizada"
        a.hora = a.hora or body.hora
    salvos = _grava_registros(db, a, body.marcacoes, validos)
    db.commit()
    return {"aula": _dict(a), "salvos": salvos}


@router.get("/relatorios/frequencia")
def relatorio(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    alunos = db.scalars(
        select(Aluno).where(Aluno.academia_id == u.academia_id, Aluno.status.in_(["ativo", "afastado"])).order_by(Aluno.nome)).all()
    cont = contagens_por_aluno(db, [a.id for a in alunos])
    linhas = [{"id": a.id, "nome": a.nome, "apelido": a.apelido, "graduacao": a.graduacao, "situacao": a.status, **cont[a.id]} for a in alunos]
    return {
        "aulasRealizadas": db.scalar(select(func.count(Aula.id)).where(Aula.academia_id == u.academia_id, Aula.status == "realizada")),
        "geral": percentual(sum(l["presentes"] for l in linhas), sum(l["faltas"] for l in linhas)),
        "alunos": linhas,
    }


@router.get("/aulas/{aula_id}/destinatarios")
def destinatarios(aula_id: int, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    """Quem avisar sobre esta aula (ex.: cancelamento): os responsáveis dos alunos da turma, sem repetir a mesma pessoa.
    Uma mãe com dois filhos na turma aparece uma vez, com os dois nomes. Alunos inativos ficam de fora."""
    a = _aula(db, u, aula_id)
    q = select(Aluno).where(Aluno.academia_id == u.academia_id, Aluno.status.in_(["ativo", "afastado"]))
    if a.turma_id:
        q = q.where(Aluno.turma_id == a.turma_id)
    alunos = db.scalars(q.order_by(Aluno.nome)).all()

    pessoas: dict[str, dict] = {}
    sem_contato: list[str] = []

    def adicionar(nome, parentesco, telefone, email, aluno_nome):
        digitos = "".join(ch for ch in (telefone or "") if ch.isdigit())[-11:]
        chave = digitos or (email or "").strip().lower() or nome.strip().lower()
        p = pessoas.setdefault(chave, {"nome": nome, "parentesco": parentesco, "telefone": None, "email": None, "alunos": []})
        p["telefone"] = p["telefone"] or (telefone or None)
        p["email"] = p["email"] or (email or None)
        if aluno_nome not in p["alunos"]:
            p["alunos"].append(aluno_nome)

    for al in alunos:
        if al.responsaveis:
            for r in al.responsaveis:
                adicionar(r.nome, r.parentesco, r.telefone, r.email, al.nome)
        elif al.email:  # aluno adulto sem responsável: avisa o próprio aluno pelo e-mail
            adicionar(al.nome, "Aluno", None, al.email, al.nome)
        else:
            sem_contato.append(al.nome)

    return {
        "aula": _dict(a), "academia": u.academia.nome, "total_alunos": len(alunos),
        "responsaveis": sorted(pessoas.values(), key=lambda p: p["nome"].lower()), "alunos_sem_contato": sem_contato,
    }


# ---------------------------------------------------------------- documentos (ex.: anexo de edital)
@router.get("/documentos/presenca")
def documento_presenca(de: date, ate: date, turma_id: int | None = None, categoria: str | None = None,
                       u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    """Lista de presença de um período: cada aula realizada vira uma coluna, cada aluno uma linha."""
    if ate < de:
        raise HTTPException(422, "A data final é anterior à inicial")
    if (ate - de).days > 366:
        raise HTTPException(422, "Escolha um período de até 1 ano")
    _valida_turma(db, u, turma_id)
    qa = select(Aula).where(Aula.academia_id == u.academia_id, Aula.status == "realizada", Aula.data >= de, Aula.data <= ate)
    if turma_id:
        qa = qa.where(Aula.turma_id == turma_id)
    aulas = list(db.scalars(qa.order_by(Aula.data, Aula.hora, Aula.id)).all())
    if len(aulas) > 62:
        raise HTTPException(422, f"Há {len(aulas)} aulas nesse período; escolha um período menor (até 62 aulas por folha)")
    marcas: dict[int, dict[int, str]] = {}
    if aulas:
        for aula_id, aluno_id, st in db.execute(select(Registro.aula_id, Registro.aluno_id, Registro.status)
                                                .where(Registro.aula_id.in_([a.id for a in aulas]))):
            marcas.setdefault(aluno_id, {})[aula_id] = st
    qal = select(Aluno).where(Aluno.academia_id == u.academia_id,
                              Aluno.status.in_(["ativo", "afastado"]) | Aluno.id.in_(list(marcas) or [0]))
    if turma_id:
        qal = qal.where(Aluno.turma_id == turma_id)
    if categoria:
        qal = qal.where(Aluno.categoria == categoria)
    linhas = []
    for al in db.scalars(qal.order_by(Aluno.nome)).all():
        m = marcas.get(al.id, {})
        p, f, j = (sum(1 for v in m.values() if v == s) for s in ("presente", "falta", "justificada"))
        linhas.append({"id": al.id, "nome": al.nome, "apelido": al.apelido, "graduacao": al.graduacao, "categoria": al.categoria,
                       "situacao": al.status, "marcas": {str(k): v for k, v in m.items()},
                       "presentes": p, "faltas": f, "justificadas": j, "percentual": percentual(p, f)})
    return {
        "de": de, "ate": ate,
        "aulas": [{"id": a.id, "data": a.data, "hora": a.hora, "turma": a.turma.nome if a.turma else None} for a in aulas],
        "alunos": linhas,
        "geral": percentual(sum(x["presentes"] for x in linhas), sum(x["faltas"] for x in linhas)),
    }
