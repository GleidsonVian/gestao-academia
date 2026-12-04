import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ApiError, api, fmtData, pct, type Aula, type StatusChamada, type Turma } from "../api";
import { useAuth } from "../auth";

type Freq = { presentes: number; faltas: number; justificadas: number; percentual: number | null };
type Linha = { id: number; nome: string; apelido: string | null; graduacao: string | null; categoria: string | null; situacao: string; status: StatusChamada | null; frequencia: Freq };
type Dados = { data: string; aula: Aula | null; alunos: Linha[] };

const OPCOES: { valor: StatusChamada; rotulo: string }[] = [
  { valor: "presente", rotulo: "Presente" },
  { valor: "falta", rotulo: "Falta" },
  { valor: "justificada", rotulo: "Justificada" },
];

/** Data de hoje no fuso do aparelho (toISOString usaria UTC e viraria o dia à noite). */
function hojeLocal(deslocamentoDias = 0) {
  const d = new Date();
  d.setDate(d.getDate() + deslocamentoDias);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const diaSemana = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long" });
const lerTurma = () => { try { return localStorage.getItem("chamada_turma") ?? ""; } catch { return ""; } };

/** Chamada livre: escolha a data (e a turma), marque cada aluno e salve. A aula é criada e contada como realizada sozinha. */
export default function Chamada() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(params.get("data") ?? hojeLocal());
  const [turmaId, setTurmaId] = useState(params.get("turma") ?? lerTurma());
  const [turmas, setTurmas] = useState<Turma[]>([]);
  const [dados, setDados] = useState<Dados | null>(null);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const { me } = useAuth();
  const grupos = me!.academia.grupos;
  const [cat, setCat] = useState("");
  const [busca, setBusca] = useState("");
  const [sujo, setSujo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");

  useEffect(() => { api.get<Turma[]>("/api/turmas").then(setTurmas).catch(() => setTurmas([])); }, []);

  // Link antigo do calendário (?aula=ID): descobre a data e a turma dessa aula e segue pelo caminho novo.
  useEffect(() => {
    const aula = params.get("aula");
    if (!aula || params.get("data")) return;
    api.get<Dados>(`/api/aulas/${aula}/chamada`).then((r) => {
      setData(r.aula!.data);
      setTurmaId(r.aula!.turma_id ? String(r.aula!.turma_id) : "");
    }).finally(() => setParams({}, { replace: true }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const carregar = useCallback(() => {
    setErro("");
    const qs = new URLSearchParams({ data });
    if (turmaId) qs.set("turma_id", turmaId);
    return api.get<Dados>(`/api/chamada?${qs}`).then((r) => { setDados(r); setLinhas(r.alunos); setSujo(false); })
      .catch((e: Error) => { setDados(null); setLinhas([]); setErro(e.message); });
  }, [data, turmaId]);
  useEffect(() => { setMsg(""); carregar(); }, [carregar]);

  // se a turma lembrada não existe mais, volta para "todas as turmas"
  useEffect(() => { if (turmas.length && turmaId && !turmas.some((t) => String(t.id) === turmaId)) setTurmaId(""); }, [turmas, turmaId]);

  // avisa antes de fechar a página com marcações não salvas
  useEffect(() => {
    if (!sujo) return;
    const aviso = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [sujo]);

  const confirmaTroca = () => !sujo || confirm("Você tem marcações que ainda não foram salvas. Descartar e continuar?");
  const mudarData = (nova: string) => { if (nova && nova !== data && confirmaTroca()) setData(nova); };
  const mudarTurma = (nova: string) => {
    if (nova === turmaId || !confirmaTroca()) return;
    setTurmaId(nova);
    try { localStorage.setItem("chamada_turma", nova); } catch { /* sem armazenamento: segue sem lembrar */ }
  };

  const marcar = (id: number, status: StatusChamada) => {
    setMsg(""); setSujo(true);
    setLinhas((ls) => ls.map((l) => (l.id === id ? { ...l, status: l.status === status ? null : status } : l))); // tocar de novo desmarca
  };
  const aplicar = (fn: (l: Linha) => StatusChamada | null) => {
    setMsg(""); setSujo(true);
    setLinhas((ls) => ls.map((l) => (!cat || l.categoria === cat ? { ...l, status: fn(l) } : l)));
  };

  async function salvar(reativar = false): Promise<void> {
    const marcacoes = linhas.filter((l) => l.status).map((l) => ({ aluno_id: l.id, status: l.status! }));
    if (!marcacoes.length) return setErro("Marque ao menos um aluno antes de salvar.");
    setErro(""); setSalvando(true);
    try {
      const r = await api.post<{ aula: Aula; salvos: number }>("/api/chamada", { data, turma_id: turmaId ? Number(turmaId) : null, marcacoes, reativar });
      await carregar();
      setMsg(`Chamada salva: ${r.salvos} aluno(s) em ${fmtData(data)}. A aula já está no calendário como realizada.`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && !reativar && confirm(`${e.message}\n\nFazer a chamada mesmo assim e reativar a aula?`)) {
        setSalvando(false);
        return salvar(true);
      }
      setErro((e as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  const conta = (s: StatusChamada) => linhas.filter((l) => l.status === s).length;
  const marcados = linhas.filter((l) => l.status).length;
  const f = busca.trim().toLowerCase();
  // com categoria escolhida, a tela, os atalhos e a folha impressa mostram só aquela categoria
  const escopo = useMemo(() => (cat ? linhas.filter((l) => l.categoria === cat) : linhas), [linhas, cat]);
  const visiveis = useMemo(() => escopo.filter((l) => `${l.nome} ${l.apelido ?? ""}`.toLowerCase().includes(f)), [escopo, f]);
  const aula = dados?.aula ?? null;
  const turmaNome = turmas.find((t) => String(t.id) === turmaId)?.nome ?? "todas as turmas";

  return (
    <>
      <h1>Chamada</h1>
      <div className="cartao">
        <div className="duas">
          <label>
            Data da aula
            <input type="date" value={data} max={hojeLocal()} onChange={(e) => mudarData(e.target.value)} />
          </label>
          <label>
            Turma
            <select value={turmaId} onChange={(e) => mudarTurma(e.target.value)}>
              <option value="">Todas as turmas</option>
              {turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
          </label>
        </div>
        <div className="acoes" style={{ marginTop: 0 }}>
          <button type="button" className={data === hojeLocal() ? "primario" : ""} onClick={() => mudarData(hojeLocal())}>Hoje</button>
          <button type="button" className={data === hojeLocal(-1) ? "primario" : ""} onClick={() => mudarData(hojeLocal(-1))}>Ontem</button>
          <span className="mudo">{diaSemana(data)}, {fmtData(data)} · {turmaNome}</span>
        </div>
        <p className="mudo" style={{ margin: ".6rem 0 0" }}>
          {!aula && "Nenhuma aula cadastrada neste dia: ao salvar, ela é criada automaticamente no calendário."}
          {aula?.status === "programada" && `Aula programada no calendário${aula.hora ? ` (${aula.hora})` : ""}: ao salvar, ela passa a contar como realizada.`}
          {aula?.status === "realizada" && "Aula realizada: você está vendo e corrigindo a chamada deste dia."}
          {aula?.status === "cancelada" && <b style={{ color: "var(--falta)" }}>Esta aula está marcada como cancelada. Ao salvar, o app pede confirmação para reativá-la.</b>}
        </p>
      </div>

      {erro && <p className="erro">{erro}</p>}
      {msg && <p className="ok-texto">{msg} <Link to="/calendario">Ver no calendário</Link></p>}

      {dados && (
        <>
          <div className="contadores">
            <span className="selo ok">{conta("presente")} presente(s)</span>
            <span className="selo perigo">{conta("falta")} falta(s)</span>
            <span className="selo aviso" title="Faltas justificadas não entram no percentual de frequência">{conta("justificada")} justificada(s)</span>
          </div>

          <div className="filtros">
            <input placeholder="Localizar aluno por nome ou apelido…" value={busca} onChange={(e) => setBusca(e.target.value)} />
            {grupos.length > 0 && (
              <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoria">
                <option value="">Todas as categorias</option>
                {grupos.map((g) => <option key={g.nome}>{g.nome}</option>)}
              </select>
            )}
            <button onClick={() => aplicar(() => "presente")}>Todos presentes</button>
            <button onClick={() => aplicar((l) => l.status ?? "falta")}>Quem não marquei: falta</button>
            <button onClick={() => aplicar(() => null)} disabled={!marcados}>Limpar</button>
            <button onClick={() => window.print()} disabled={!escopo.length} title="Imprime uma folha em papel para marcar à mão">🖨 Imprimir folha</button>
          </div>

          <div className="cartao">
            {linhas.length === 0 ? <p className="mudo">Nenhum aluno ativo {turmaId ? "nesta turma" : "cadastrado"}.</p> : visiveis.length === 0 ? <p className="mudo">Nenhum aluno encontrado para “{busca}”.</p> : (
              visiveis.map((l) => (
                <div className="chamada-linha" key={l.id}>
                  <div style={{ minWidth: 0 }}>
                    <b>{l.nome}</b>
                    {l.apelido && <span className="apelido"> “{l.apelido}”</span>}
                    {l.situacao === "afastado" && <> <span className="selo aviso">Afastado</span></>}
                    <br />
                    <small className="mudo">{l.graduacao ?? "Sem graduação"}</small>{" "}
                    <span className={`selo ${l.frequencia.percentual !== null && l.frequencia.percentual < 75 ? "aviso" : ""}`}
                      title={`${l.frequencia.presentes} presenças · ${l.frequencia.faltas} faltas · ${l.frequencia.justificadas} justificadas`}>
                      Frequência: {pct(l.frequencia.percentual)}
                    </span>
                    {l.frequencia.justificadas > 0 && <small className="mudo"> · {l.frequencia.justificadas} just.</small>}
                  </div>
                  <div className="chamada-btns">
                    {OPCOES.map((o) => (
                      <button key={o.valor} type="button" className={l.status === o.valor ? `ativo ${o.valor}` : ""} onClick={() => marcar(l.id, o.valor)}>
                        {o.rotulo}
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="barra-fixa">
            <span><b>{marcados}</b> de {linhas.length} marcado(s){sujo && <span className="selo aviso" style={{ marginLeft: ".5rem" }}>não salvo</span>}</span>
            <button className="primario" onClick={() => salvar()} disabled={salvando || !marcados} style={{ minWidth: 160, minHeight: 44 }}>
              {salvando ? "Salvando…" : "Salvar chamada"}
            </button>
          </div>
          <p className="mudo">Frequência = presenças ÷ (presenças + faltas). Faltas justificadas ficam registradas, mas não entram no cálculo. Tocar de novo no botão marcado desmarca.</p>

          {/* folha para papel: só aparece ao imprimir */}
          <section className="folha-impressao">
            <h1>Folha de chamada — {me!.academia.nome}</h1>
            <p>
              <b>Data:</b> {diaSemana(data)}, {fmtData(data)} &nbsp;·&nbsp; <b>Turma:</b> {turmaNome}
              {cat && <> &nbsp;·&nbsp; <b>Categoria:</b> {cat}</>}
            </p>
            <table>
              <thead><tr><th style={{ width: "6%" }}>Nº</th><th>Nome</th><th>Graduação</th><th className="c">Presente</th><th className="c">Falta</th><th className="c">Justif.</th></tr></thead>
              <tbody>
                {escopo.filter((l) => l.situacao === "ativo").map((l, i) => (
                  <tr key={l.id}>
                    <td>{i + 1}</td>
                    <td>{l.nome}{l.apelido && ` (${l.apelido})`}</td>
                    <td>{l.graduacao ?? ""}</td>
                    {OPCOES.map((o) => <td className="c" key={o.valor}><span className="caixa">{l.status === o.valor ? "X" : ""}</span></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="rodape-folha">{marcados ? "Os X já vêm das marcações feitas na tela. " : ""}Marque com X o que faltar.</p>
          </section>
        </>
      )}
    </>
  );
}
