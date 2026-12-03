import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, fmtData, type Aula, type Turma } from "../api";
import AvisoAula from "../components/AvisoAula";

const hoje = () => new Date().toISOString().slice(0, 10);
/** Hoje no fuso do aparelho (para saber se uma aula ainda é futura). */
const hojeLocal = () => { const d = new Date(); const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const DIA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"]; // índice 0 = segunda (igual ao back-end)
const maisDias = (d: string, n: number) => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const diaSemana = (d: string) => DIA[new Date(`${d}T12:00:00`).getDay()];
const tom = { programada: "", realizada: "ok", cancelada: "aviso" } as const;

export default function Calendario() {
  const nav = useNavigate();
  const [aulas, setAulas] = useState<Aula[] | null>(null);
  const [turmas, setTurmas] = useState<Turma[]>([]);
  const [form, setForm] = useState({ data: hoje(), hora: "18:30", titulo: "Aula", turma_id: "" });
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState("");
  const [repetir, setRepetir] = useState(false);
  const [dias, setDias] = useState<number[]>([]);
  const [ate, setAte] = useState(maisDias(hoje(), 90));
  const [aviso, setAviso] = useState("");
  const [avisando, setAvisando] = useState<number | null>(null); // aula cujo aviso de cancelamento está aberto

  const carregar = useCallback(() => { api.get<Aula[]>("/api/aulas").then(setAulas); }, []);
  useEffect(() => { carregar(); api.get<Turma[]>("/api/turmas").then(setTurmas); }, [carregar]);

  async function adicionar(e: FormEvent) {
    e.preventDefault();
    setErro("");
    setAviso("");
    const turma_id = form.turma_id ? Number(form.turma_id) : null;
    try {
      if (repetir) {
        if (!dias.length) return setErro("Escolha ao menos um dia da semana.");
        const r = await api.post<{ criadas: number; puladas: number }>("/api/aulas/recorrentes", {
          dias_semana: dias, data_inicio: form.data, data_fim: ate, hora: form.hora || null, titulo: form.titulo, turma_id,
        });
        setAviso(`${r.criadas} aula(s) criada(s)${r.puladas ? `; ${r.puladas} já existiam e foram puladas` : ""}.`);
      } else {
        await api.post("/api/aulas", { ...form, turma_id });
      }
      setAberto(false);
      carregar();
    } catch (err) {
      setErro((err as Error).message);
    }
  }
  async function mudarStatus(a: Aula, status: Aula["status"]) {
    await api.put(`/api/aulas/${a.id}`, { data: a.data, hora: a.hora, titulo: a.titulo, turma_id: a.turma_id, status });
    carregar();
    if (status === "cancelada") setAvisando(a.id); // ao cancelar, já oferece o aviso pronto para os responsáveis
    else if (avisando === a.id) setAvisando(null);
  }
  async function excluir(a: Aula) {
    if (!confirm(`Excluir a aula de ${fmtData(a.data)}? A chamada registrada nela também será apagada.`)) return;
    await api.del(`/api/aulas/${a.id}`);
    carregar();
  }

  return (
    <>
      <div className="topo">
        <h1>Calendário de aulas</h1>
        <span className="acoes" style={{ marginTop: 0 }}>
          <button onClick={() => nav("/chamada")}>Fazer chamada</button>
          <button className="primario" onClick={() => setAberto(!aberto)}>+ Adicionar aula</button>
        </span>
      </div>
      <p className="mudo">Você <b>não precisa</b> marcar a aula como realizada: ao salvar a chamada, a aula entra aqui sozinha e passa a contar na frequência. O calendário serve para programar as aulas e avisar quando uma for cancelada. Aulas canceladas ficam fora do cálculo.</p>

      {aviso && <p className="ok-texto">{aviso}</p>}

      {aberto && (
        <form className="cartao form" onSubmit={adicionar}>
          <div className="duas">
            <label>Data<input type="date" required value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} /></label>
            <label>Horário<input type="time" value={form.hora} onChange={(e) => setForm({ ...form, hora: e.target.value })} /></label>
            <label>Descrição<input required value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} /></label>
            <label>
              Turma
              <select value={form.turma_id} onChange={(e) => setForm({ ...form, turma_id: e.target.value })}>
                <option value="">Todas as turmas</option>
                {turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </select>
            </label>
          </div>
          <label className="check"><input type="checkbox" checked={repetir} onChange={(e) => setRepetir(e.target.checked)} /> Repetir toda semana (aulas recorrentes)</label>
          {repetir && (
            <>
              <div className="dias">
                {SEMANA.map((nome, i) => (
                  <button type="button" key={nome} className={dias.includes(i) ? "ativo" : ""} onClick={() => setDias(dias.includes(i) ? dias.filter((x) => x !== i) : [...dias, i])}>{nome}</button>
                ))}
              </div>
              <label>Repetir até<input type="date" min={form.data} max={maisDias(form.data, 366)} value={ate} onChange={(e) => setAte(e.target.value)} /></label>
              <p className="mudo">Cria aulas programadas a partir da data escolhida, nos dias marcados, até a data final. Datas que já têm a mesma aula são puladas.</p>
            </>
          )}
          {erro && <p className="erro">{erro}</p>}
          <div className="acoes"><button type="button" onClick={() => setAberto(false)}>Cancelar</button><button className="primario">{repetir ? "Criar aulas" : "Adicionar"}</button></div>
        </form>
      )}

      <div className="cartao">
        {!aulas ? <p className="mudo">Carregando…</p> : aulas.length === 0 ? <p className="mudo">Adicione a primeira aula ao calendário.</p> : (
          <ul className="lista">
            {aulas.map((a) => (
              <li key={a.id} style={{ flexWrap: "wrap" }}>
                <span>
                  <b>{fmtData(a.data)}</b> <small className="mudo">{diaSemana(a.data)}{a.hora && ` · ${a.hora}`}</small><br />
                  {a.titulo} <small className="mudo">{a.turma ?? "Todas as turmas"}</small>
                  {a.status === "realizada" && <small className="mudo"> · {a.presentes} presentes, {a.faltas} faltas, {a.justificadas} just.</small>}
                </span>
                <span className="alternar">
                  <span className={`selo ${tom[a.status]}`}>{a.status}</span>
                  <select value={a.status} onChange={(e) => mudarStatus(a, e.target.value as Aula["status"])} style={{ width: "auto" }}>
                    <option value="programada">Programada</option>
                    <option value="realizada">Realizada</option>
                    <option value="cancelada">Cancelada</option>
                  </select>
                  {a.status === "cancelada"
                    ? <button className="primario" onClick={() => setAvisando(avisando === a.id ? null : a.id)}>Avisar responsáveis</button>
                    : <button disabled={a.data > hojeLocal()} title={a.data > hojeLocal() ? "A chamada só pode ser feita a partir do dia da aula" : undefined}
                        onClick={() => nav(`/chamada?data=${a.data}&turma=${a.turma_id ?? ""}`)}>Chamada</button>}
                  <button className="link" onClick={() => excluir(a)}>Excluir</button>
                </span>
                {avisando === a.id && a.status === "cancelada" && <AvisoAula aulaId={a.id} onFechar={() => setAvisando(null)} />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
