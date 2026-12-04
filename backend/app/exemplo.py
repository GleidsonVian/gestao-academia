"""Dados de exemplo (alunos, turmas, chamadas e avaliações inventados) para o dono do sistema testar a própria conta.

Tudo que é criado aqui leva uma marca ("[EXEMPLO]" nos alunos, "(exemplo)" nas turmas e aulas), para poder ser
removido depois sem tocar nos dados reais. Telefones são fictícios.
"""
import random
from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import Academia, Aluno, Aula, Avaliacao, HistoricoGraduacao, Registro, Responsavel, Turma
from .servicos import apagar_aluno

MARCA = "[EXEMPLO]"
SUFIXO = " (exemplo)"
TITULO_AULA = "Aula (exemplo)"

INFANTIL = ["Lucas Almeida", "Sofia Ribeiro", "Miguel Andrade", "Helena Martins", "Davi Carvalho",
            "Laura Pereira", "Arthur Gomes", "Valentina Rocha", "Heitor Barbosa", "Alice Teixeira"]
ADULTO = ["Rafael Nogueira", "Camila Duarte", "Bruno Fernandes", "Juliana Moreira", "Thiago Araújo",
          "Patrícia Lopes", "Diego Cardoso", "Fernanda Batista"]


def _quantos(db: Session, academia_id: int) -> int:
    return db.scalar(select(func.count(Aluno.id)).where(Aluno.academia_id == academia_id, Aluno.observacoes == MARCA)) or 0


def situacao(db: Session, academia_id: int) -> dict:
    return {"carregado": _quantos(db, academia_id) > 0, "alunos": _quantos(db, academia_id)}


def carregar(db: Session, ac: Academia) -> dict:
    if _quantos(db, ac.id):
        raise ValueError("Os dados de exemplo já estão carregados")
    rnd = random.Random(7)
    hoje = date.today()
    grupos = {g["nome"]: g["graduacoes"] for g in (ac.grupos_graduacao or [])}
    flat = list(ac.graduacoes or [])

    def grads(cat: str | None, padrao_n: int) -> list[str]:
        base = grupos.get(cat) or flat
        return base[:padrao_n] or base

    cat_inf = next((n for n in grupos if "infan" in n.lower() or "crian" in n.lower()), None)
    cat_adu = next((n for n in grupos if "adult" in n.lower()), None)
    if grupos:  # a academia usa categorias: cada grupo de exemplo cai na categoria certa, ou na 1ª/2ª
        nomes = list(grupos)
        cat_inf = cat_inf or nomes[0]
        cat_adu = cat_adu or (nomes[1] if len(nomes) > 1 else nomes[0])
    turmas = [Turma(academia_id=ac.id, nome="Infantil terça e quinta" + SUFIXO, horario="17h às 18h"),
              Turma(academia_id=ac.id, nome="Adulto segunda e quarta" + SUFIXO, horario="19h às 20h30")]
    db.add_all(turmas)
    db.flush()

    alunos: list[tuple[Aluno, Turma]] = []
    i = 0
    for lista, turma, cat, idades in ((INFANTIL, turmas[0], cat_inf, (6, 12)), (ADULTO, turmas[1], cat_adu, (19, 45))):
        for nome in lista:
            i += 1
            idade = rnd.randint(*idades)
            a = Aluno(academia_id=ac.id, turma_id=turma.id, nome=nome, apelido=nome.split()[0] if i % 3 == 0 else None,
                      nascimento=date(hoje.year - idade, rnd.randint(1, 12), rnd.randint(1, 28)), categoria=cat,
                      graduacao=rnd.choice(grads(cat, 4)) if (grads(cat, 4)) else None, observacoes=MARCA,
                      responsavel_nome="Responsável de " + nome.split()[0], responsavel_telefone=f"(27) 90000-{1000 + i:04d}")
            a.responsaveis.append(Responsavel(nome=a.responsavel_nome, parentesco=rnd.choice(["Mãe", "Pai", "Avó"]),
                                              telefone=a.responsavel_telefone, ordem=0))
            db.add(a)
            alunos.append((a, turma))
    db.flush()
    for a, _ in alunos:
        if a.graduacao:
            db.add(HistoricoGraduacao(aluno_id=a.id, graduacao=a.graduacao, data=hoje - timedelta(days=rnd.randint(30, 300))))

    aulas = 0
    for semana in range(6, 0, -1):
        for turma, dias in ((turmas[0], (0, 3)), (turmas[1], (1, 4))):
            for desloc in dias:
                dia = hoje - timedelta(days=7 * semana - desloc)
                if dia >= hoje:
                    continue
                aula = Aula(academia_id=ac.id, turma_id=turma.id, data=dia, hora=None, titulo=TITULO_AULA, status="realizada")
                db.add(aula)
                db.flush()
                aulas += 1
                for a, t in alunos:
                    if t.id == turma.id:
                        db.add(Registro(aula_id=aula.id, aluno_id=a.id,
                                        status=rnd.choices(["presente", "falta", "justificada"], [78, 15, 7])[0]))
    criterios = list(ac.criterios or []) or ["Técnica", "Disciplina", "Evolução"]
    for a, _ in alunos[:14]:
        db.add(Avaliacao(aluno_id=a.id, data=hoje - timedelta(days=rnd.randint(1, 40)),
                         notas={c: rnd.choice([6, 7, 8, 9, 10]) for c in criterios},
                         comentario="Boa evolução nas aulas.", visivel_pais=True))
    return {"alunos": len(alunos), "turmas": len(turmas), "aulas": aulas}


def remover(db: Session, ac: Academia, usuario_id: int) -> dict:
    alunos = list(db.scalars(select(Aluno).where(Aluno.academia_id == ac.id, Aluno.observacoes == MARCA)))
    for a in alunos:
        apagar_aluno(db, a, usuario_id)
    db.flush()
    aulas = list(db.scalars(select(Aula).where(Aula.academia_id == ac.id, Aula.titulo == TITULO_AULA)))
    for x in aulas:
        db.delete(x)
    turmas = list(db.scalars(select(Turma).where(Turma.academia_id == ac.id, Turma.nome.like("%" + SUFIXO))))
    for t in turmas:
        db.delete(t)
    return {"alunos": len(alunos), "aulas": len(aulas), "turmas": len(turmas)}
