import { useEffect, useMemo, useState } from "react";
import { api, fmtData, pct, type Aluno, type Turma } from "../api";
import { useAuth } from "../auth";

type Aula = { id: number; data: string; hora: string | null; turma: string | null };
type LinhaPresenca = {
  id: number; nome: string; apelido: string | null; graduacao: string | null; categoria: string | null; situacao: string;
  marcas: Record<string, "presente" | "falta" | "justificada">; presentes: number; faltas: number; justificadas: number; percentual: number | null;
};
type Presenca = { de: string; ate: string; aulas: Aula[]; alunos: LinhaPresenca[]; geral: number | null };

const p2 = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const SIGLA = { presente: "P", falta: "F", justificada: "J" } as const;
const curto = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);

/** Documentos prontos para anexar em edital, enviar por e-mail ou guardar em PDF. */
export default function Documentos() {
  const { me } = useAuth();
  const a = me!.academia;
  const hoje = new Date();
  const [aba, setAba] = useState<"presenca" | "graduacoes" | "folha">("presenca");
  // folha em branco do mês (para marcar à mão): mês, dias da semana com aula, turma e categoria
  const [mes, setMes] = useState(iso(hoje).slice(0, 7));
  const [dias, setDias] = useState<number[]>([1, 3]); // 0 = domingo ... 6 = sábado
  const [folha, setFolha] = useState<Aluno[] | null>(null);
  const [de, setDe] = useState(iso(new Date(hoje.getFullYear(), hoje.getMonth(), 1)));
  const [ate, setAte] = useState(iso(hoje));
  const [turmas, setTurmas] = useState<Turma[]>([]);
  const [turmaId, setTurmaId] = useState("");
  const [cat, setCat] = useState("");
  const [iniciais, setIniciais] = useState(false);
  const [pres, setPres] = useState<Presenca | null>(null);
  const [alunos, setAlunos] = useState<Aluno[] | null>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);

  useEffect(() => { api.get<Turma[]>("/api/turmas").then(setTurmas).catch(() => setTurmas([])); }, []);
  useEffect(() => { if (aba === "graduacoes") api.get<Aluno[]>("/api/alunos?status=ativo").then(setAlunos).catch((e: Error) => setErro(e.message)); }, [aba]);

  async function gerarFolha() {
    setErro(""); setFolha(null);
    const qs = new URLSearchParams({ status: "ativo" });
    if (turmaId) qs.set("turma_id", turmaId);
    if (cat) qs.set("categoria", cat);
    try { setFolha(await api.get<Aluno[]>(`/api/alunos?${qs}`)); } catch (e) { setErro((e as Error).message); }
  }
  const datasMes = useMemo(() => {
    const [ano, m] = mes.split("-").map(Number);
    const total = new Date(ano, m, 0).getDate();
    return Array.from({ length: total }, (_, i) => new Date(ano, m - 1, i + 1)).filter((d) => dias.includes(d.getDay()));
  }, [mes, dias]);
  const NOMES_DIA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const nomeMes = (() => { const [ano, m] = mes.split("-").map(Number); return new Date(ano, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }); })();

  // com "só iniciais", o sobrenome some do documento (útil ao enviar para fora: LGPD)
  const nomeDoc = (n: string) => {
    if (!iniciais) return n;
    const p = n.trim().split(/\s+/);
    return p.length > 1 ? `${p[0]} ${p[p.length - 1][0].toUpperCase()}.` : p[0];
  };

  async function gerar() {
    setErro(""); setCarregando(true); setPres(null);
    const qs = new URLSearchParams({ de, ate });
    if (turmaId) qs.set("turma_id", turmaId);
    if (cat) qs.set("categoria", cat);
    try { setPres(await api.get<Presenca>(`/api/documentos/presenca?${qs}`)); }
    catch (e) { setErro((e as Error).message); }
    finally { setCarregando(false); }
  }

  function baixarCsv() {
    if (!pres) return;
    const aspas = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const cab = ["Nome", "Categoria", "Graduação", ...pres.aulas.map((x) => fmtData(x.data)), "Presenças", "Faltas", "Justificadas", "Frequência"];
    const linhas = pres.alunos.map((l) => [nomeDoc(l.nome), l.categoria ?? "", l.graduacao ?? "",
      ...pres.aulas.map((x) => (l.marcas[String(x.id)] ? SIGLA[l.marcas[String(x.id)]] : "")), l.presentes, l.faltas, l.justificadas,
      l.percentual === null ? "" : `${l.percentual}%`]);
    const texto = [cab, ...linhas].map((r) => r.map(aspas).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["﻿" + texto], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = `lista-de-presenca_${pres.de}_${pres.ate}.csv`; link.click();
    URL.revokeObjectURL(url);
  }

  // quadro de graduações: categoria → graduação (na ordem cadastrada) → alunos
  const quadro = useMemo(() => {
    if (!alunos) return null;
    const cats = a.grupos.length ? a.grupos.map((g) => ({ nome: g.nome, grads: g.graduacoes })) : [{ nome: "", grads: a.graduacoes }];
    const filtro = (x: Aluno, nome: string) => (a.grupos.length ? x.categoria === nome : true);
    return cats.map((c) => {
      const doGrupo = alunos.filter((x) => filtro(x, c.nome));
      const linhas = c.grads.map((g) => ({ grad: g, nomes: doGrupo.filter((x) => x.graduacao === g).map((x) => nomeDoc(x.nome)) }));
      const sem = doGrupo.filter((x) => !x.graduacao || !c.grads.includes(x.graduacao)).map((x) => nomeDoc(x.nome));
      if (sem.length) linhas.push({ grad: "Sem graduação definida", nomes: sem });
      return { nome: c.nome, linhas, total: doGrupo.length };
    }).concat(a.grupos.length ? [(() => {
      const nomes = alunos.filter((x) => !x.categoria || !a.grupos.some((g) => g.nome === x.categoria)).map((x) => nomeDoc(x.nome));
      return { nome: "Sem categoria", linhas: nomes.length ? [{ grad: "—", nomes }] : [], total: nomes.length };
    })()] : []).filter((c) => c.total > 0);
  }, [alunos, a, iniciais]); // eslint-disable-line react-hooks/exhaustive-deps

  const cabecalho = (titulo: string, extra?: string) => (
    <header className="doc-cabecalho">
      <h1>{titulo}</h1>
      <p><b>{a.nome}</b> · {a.modalidade}{extra && <> · {extra}</>}</p>
      <p className="mudo">Emitido em {fmtData(iso(hoje))} pelo sistema de gestão de academias.</p>
    </header>
  );

  return (
    <>
      <h1>Documentos</h1>
      <p className="mudo" style={{ marginTop: 0 }}>
        Para anexar em edital ou enviar por e-mail: gere o documento, toque em <b>Imprimir / salvar PDF</b> e escolha “Salvar como PDF”. O arquivo fica pronto para anexar.
      </p>

      <div className="filtros">
        <button className={aba === "presenca" ? "primario" : ""} onClick={() => setAba("presenca")}>Lista de presença</button>
        <button className={aba === "folha" ? "primario" : ""} onClick={() => setAba("folha")}>Folha do mês (para imprimir)</button>
        <button className={aba === "graduacoes" ? "primario" : ""} onClick={() => setAba("graduacoes")}>Alunos e graduações</button>
        <label className="check" style={{ margin: 0, display: "flex", alignItems: "center", gap: ".5rem", width: "auto", flex: "1 1 280px" }}>
          <input type="checkbox" style={{ width: "auto", flex: "none" }} checked={iniciais} onChange={(e) => setIniciais(e.target.checked)} />
          Mostrar só o 1º nome e a inicial do sobrenome (proteção de dados)
        </label>
      </div>

      {erro && <p className="erro">{erro}</p>}

      {aba === "presenca" && (
        <>
          <div className="cartao">
            <div className="duas">
              <label>De<input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
              <label>Até<input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
              <label>Turma
                <select value={turmaId} onChange={(e) => setTurmaId(e.target.value)}>
                  <option value="">Todas as turmas</option>
                  {turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                </select>
              </label>
              {a.grupos.length > 0 && (
                <label>Categoria
                  <select value={cat} onChange={(e) => setCat(e.target.value)}>
                    <option value="">Todas</option>
                    {a.grupos.map((g) => <option key={g.nome}>{g.nome}</option>)}
                  </select>
                </label>
              )}
            </div>
            <div className="acoes">
              <button className="primario" onClick={gerar} disabled={carregando}>{carregando ? "Gerando…" : "Gerar lista de presença"}</button>
              {pres && <button onClick={() => window.print()}>🖨 Imprimir / salvar PDF</button>}
              {pres && <button onClick={baixarCsv}>Baixar planilha (CSV)</button>}
            </div>
            <p className="mudo" style={{ margin: 0 }}>Entram só as aulas marcadas como realizadas. P = presente, F = falta, J = justificada.</p>
          </div>

          {pres && (
            <section className="documento paisagem">
              {cabecalho("Lista de presença", `${fmtData(pres.de)} a ${fmtData(pres.ate)} · ${turmaId ? turmas.find((t) => String(t.id) === turmaId)?.nome : "todas as turmas"}${cat ? ` · ${cat}` : ""}`)}
              {pres.aulas.length === 0 ? <p className="mudo">Nenhuma aula realizada nesse período.</p> : (
                <>
                  <p>{pres.aulas.length} aula(s) realizada(s) · {pres.alunos.length} aluno(s) · frequência geral: <b>{pct(pres.geral)}</b></p>
                  <div className="doc-rolagem">
                    <table>
                      <thead>
                        <tr>
                          <th>Nº</th><th>Aluno</th>{a.grupos.length > 0 && <th>Categ.</th>}<th>Graduação</th>
                          {pres.aulas.map((x) => <th key={x.id} className="c">{curto(x.data)}</th>)}
                          <th className="c">P</th><th className="c">F</th><th className="c">J</th><th className="c">Freq.</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pres.alunos.map((l, i) => (
                          <tr key={l.id}>
                            <td>{i + 1}</td><td>{nomeDoc(l.nome)}</td>{a.grupos.length > 0 && <td>{l.categoria ?? ""}</td>}<td>{l.graduacao ?? ""}</td>
                            {pres.aulas.map((x) => { const m = l.marcas[String(x.id)]; return <td key={x.id} className={`c m-${m ?? "nada"}`}>{m ? SIGLA[m] : "·"}</td>; })}
                            <td className="c">{l.presentes}</td><td className="c">{l.faltas}</td><td className="c">{l.justificadas}</td>
                            <td className="c">{l.percentual === null ? "—" : `${l.percentual}%`}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="rodape-folha">Frequência = presenças ÷ (presenças + faltas); faltas justificadas não entram no cálculo. “·” = sem registro naquela aula.</p>
                </>
              )}
            </section>
          )}
        </>
      )}

      {aba === "folha" && (
        <>
          <div className="cartao">
            <p className="mudo" style={{ marginTop: 0 }}>Folha em branco com os dias de aula do mês, para marcar à mão. Escolha o mês e os dias da semana em que você dá aula (ex.: segunda e quarta). Só esses dias viram colunas; assim a folha cabe numa página.</p>
            <div className="duas">
              <label>Mês<input type="month" value={mes} onChange={(e) => setMes(e.target.value)} /></label>
              <label>Turma
                <select value={turmaId} onChange={(e) => setTurmaId(e.target.value)}>
                  <option value="">Todas as turmas</option>
                  {turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                </select>
              </label>
              {a.grupos.length > 0 && (
                <label>Categoria
                  <select value={cat} onChange={(e) => setCat(e.target.value)}>
                    <option value="">Todas</option>
                    {a.grupos.map((g) => <option key={g.nome}>{g.nome}</option>)}
                  </select>
                </label>
              )}
            </div>
            <p style={{ margin: ".5rem 0 .25rem" }}>Toque nos dias da semana em que você dá aula (o que tem ✓ vai para a folha):</p>
            <div className="filtros" style={{ marginBottom: 0 }}>
              {NOMES_DIA.map((n, i) => (
                <button key={n} type="button" className={dias.includes(i) ? "primario" : ""}
                  onClick={() => setDias(dias.includes(i) ? dias.filter((x) => x !== i) : [...dias, i])}>{dias.includes(i) ? "✓ " : ""}{n}</button>
              ))}
            </div>
            <div className="acoes">
              <button className="primario" onClick={gerarFolha} disabled={!dias.length}>Gerar folha do mês</button>
              {folha && <button onClick={() => window.print()}>🖨 Imprimir / salvar PDF</button>}
            </div>
            <p className="mudo" style={{ margin: 0 }}>Dica: o dia sem aula (feriado) é só deixar em branco. Para a lista já preenchida do mês, use <b>Lista de presença</b>.</p>
          </div>
          {folha && (
            <section className="documento paisagem">
              {cabecalho("Folha de chamada", `${nomeMes}${turmaId ? " · " + turmas.find((t) => String(t.id) === turmaId)?.nome : ""}${cat ? " · " + cat : ""}`)}
              {folha.length === 0 ? <p className="mudo">Nenhum aluno ativo com esses filtros.</p> : (
                <div className="doc-rolagem">
                  <table className="folha-mes">
                    <thead>
                      <tr>
                        <th>Nº</th><th>Aluno</th>
                        {datasMes.map((d) => <th key={d.getDate()} className="c d">{p2(d.getDate())}<br /><small>{NOMES_DIA[d.getDay()]}</small></th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {folha.map((l, i) => (
                        <tr key={l.id} style={{ height: "1.9rem" }}>
                          <td>{i + 1}</td><td className="nome">{nomeDoc(l.nome)}</td>
                          {datasMes.map((d) => <td key={d.getDate()} className="c d" />)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="rodape-folha">Marque P (presente), F (falta) ou J (justificada). Depois lance no sistema em Chamada.</p>
            </section>
          )}
        </>
      )}

      {aba === "graduacoes" && (
        <>
          <div className="acoes">
            <button onClick={() => window.print()} disabled={!quadro}>🖨 Imprimir / salvar PDF</button>
          </div>
          {!quadro ? <p className="mudo">Carregando…</p> : (
            <section className="documento">
              {cabecalho("Alunos e graduações", `${alunos!.length} aluno(s) ativo(s)`)}
              {quadro.length === 0 ? <p className="mudo">Nenhum aluno ativo.</p> : quadro.map((c) => (
                <div key={c.nome || "geral"} style={{ marginBottom: "1rem" }}>
                  {c.nome && <h2>{c.nome} <small className="mudo">({c.total})</small></h2>}
                  <table>
                    <thead><tr><th>Graduação</th><th className="c">Alunos</th><th>Nomes</th></tr></thead>
                    <tbody>
                      {c.linhas.map((l) => (
                        <tr key={l.grad}><td>{l.grad}</td><td className="c">{l.nomes.length}</td><td>{l.nomes.join(", ") || "—"}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </>
  );
}
