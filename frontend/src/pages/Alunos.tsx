import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type Aluno } from "../api";
import AlunoForm from "../components/AlunoForm";
import { useAuth } from "../auth";

export default function Alunos() {
  const [lista, setLista] = useState<Aluno[] | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"ativo" | "afastado" | "inativo">("ativo");
  const [novo, setNovo] = useState(false);

  const { me } = useAuth();
  const grupos = me!.academia.grupos;
  const [cat, setCat] = useState("");
  const [grad, setGrad] = useState("");
  const gradsFiltro = grupos.length ? (cat ? (grupos.find((g) => g.nome === cat)?.graduacoes ?? []) : me!.academia.graduacoes) : me!.academia.graduacoes;

  const carregar = useCallback(() => {
    const qs = new URLSearchParams({ status, q });
    if (cat) qs.set("categoria", cat);
    if (grad) qs.set("graduacao", grad);
    api.get<Aluno[]>(`/api/alunos?${qs}`).then(setLista);
  }, [q, status, cat, grad]);
  useEffect(() => { const t = setTimeout(carregar, 200); return () => clearTimeout(t); }, [carregar]);

  return (
    <>
      <div className="topo">
        <h1>Alunos</h1>
        <button className="primario" onClick={() => setNovo(true)}>+ Novo aluno</button>
      </div>

      {novo && <AlunoForm onCancelar={() => setNovo(false)} onSalvo={() => { setNovo(false); carregar(); }} />}

      <div className="filtros">
        <input placeholder="Buscar por nome ou apelido…" value={q} onChange={(e) => setQ(e.target.value)} />
        {grupos.length > 0 && (
          <select value={cat} onChange={(e) => { setCat(e.target.value); setGrad(""); }}>
            <option value="">Todas as categorias</option>
            {grupos.map((g) => <option key={g.nome}>{g.nome}</option>)}
          </select>
        )}
        <select value={grad} onChange={(e) => setGrad(e.target.value)}>
          <option value="">Todas as graduações</option>
          {gradsFiltro.map((g) => <option key={g}>{g}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value as "ativo" | "afastado" | "inativo")}>
          <option value="ativo">Ativos</option>
          <option value="afastado">Afastados</option>
          <option value="inativo">Inativos</option>
        </select>
      </div>

      <div className="cartao">
        {!lista ? <p className="mudo">Carregando…</p> : lista.length === 0 ? <p className="mudo">Nenhum aluno encontrado.</p> : (
          <table>
            <thead><tr><th>Nome</th><th>Apelido</th><th>Turma</th>{grupos.length > 0 && <th>Categoria</th>}<th>Graduação</th><th>Responsável</th><th>Link pais</th></tr></thead>
            <tbody>
              {lista.map((a) => (
                <tr key={a.id}>
                  <td><Link to={`/alunos/${a.id}`}>{a.nome}</Link></td>
                  <td>{a.apelido ?? "—"}</td>
                  <td>{a.turma ?? "—"}</td>
                  {grupos.length > 0 && <td>{a.categoria ?? "—"}</td>}
                  <td>{a.graduacao ?? "—"}</td>
                  <td>{a.responsaveis.map((r) => r.nome).join(", ") || "—"}</td>
                  <td>{a.link_ativo ? <span className="selo ok">Ativo</span> : <span className="selo">Não gerado</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
