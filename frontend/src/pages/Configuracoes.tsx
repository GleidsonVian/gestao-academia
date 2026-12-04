import { useState, type FormEvent } from "react";
import { api } from "../api";
import { useAuth } from "../auth";
import AparenciaForm from "../components/AparenciaForm";

const paraLinhas = (l: string[]) => l.join("\n");
const deLinhas = (t: string) => t.split("\n").map((s) => s.trim()).filter(Boolean);

export default function Configuracoes() {
  const { me, recarregar } = useAuth();
  const a = me!.academia;
  const [nome, setNome] = useState(a.nome);
  const [modalidade, setModalidade] = useState(a.modalidade);
  const [grad, setGrad] = useState(paraLinhas(a.graduacoes));
  // categorias (ex.: Infantil e Adulto), cada uma com a sua lista de graduações
  const [porCategoria, setPorCategoria] = useState(a.grupos.length > 0);
  const [grupos, setGrupos] = useState(a.grupos.map((g) => ({ nome: g.nome, texto: paraLinhas(g.graduacoes) })));
  const ativarCategorias = () => {
    setGrupos([{ nome: "Adulto", texto: grad }, { nome: "Infantil", texto: "" }]);
    setPorCategoria(true);
  };
  const desativarCategorias = () => {
    if (!confirm("Voltar para uma lista única? As categorias deixam de existir, mas os alunos mantêm a graduação.")) return;
    setGrad(grupos.map((g) => g.texto).filter(Boolean).join("\n"));
    setPorCategoria(false);
  };
  const mudaGrupo = (i: number, k: "nome" | "texto", v: string) => setGrupos(grupos.map((g, j) => (j === i ? { ...g, [k]: v } : g)));
  const [crit, setCrit] = useState(paraLinhas(a.criterios));
  const [contato, setContato] = useState(a.contato_privacidade ?? "");
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setMsg(""); setErro("");
    const gs = porCategoria ? grupos.map((g) => ({ nome: g.nome.trim(), graduacoes: deLinhas(g.texto) })) : [];
    if (porCategoria && gs.some((g) => !g.nome || !g.graduacoes.length)) return setErro("Cada categoria precisa de um nome e de pelo menos uma graduação.");
    const todas = porCategoria ? [...new Set(gs.flatMap((g) => g.graduacoes))] : deLinhas(grad);
    try {
      await api.put("/api/academia", { nome, modalidade, graduacoes: todas, grupos: gs, criterios: deLinhas(crit), contato_privacidade: contato || null });
      await recarregar();
      setMsg("Configurações salvas.");
    } catch (err) {
      setErro((err as Error).message);
    }
  }

  return (
    <>
      <h1>Configurações</h1>
      <form className="cartao form" onSubmit={salvar}>
        <div className="duas">
          <label>Nome da academia<input required value={nome} onChange={(e) => setNome(e.target.value)} /></label>
          <label>Modalidade<input required value={modalidade} onChange={(e) => setModalidade(e.target.value)} /></label>
        </div>
        <h2 style={{ fontSize: ".95rem", marginTop: ".5rem" }}>Graduações</h2>
        {porCategoria ? (
          <>
            <p className="mudo" style={{ marginTop: 0 }}>Uma lista para cada categoria, uma graduação por linha, da menor para a maior. No cadastro do aluno, você escolhe a categoria e só aparecem as graduações dela.</p>
            <div className="duas">
              {grupos.map((g, i) => (
                <div className="painel" key={i}>
                  <label>Nome da categoria<input maxLength={40} value={g.nome} onChange={(e) => mudaGrupo(i, "nome", e.target.value)} /></label>
                  <label>Graduações<textarea rows={8} value={g.texto} onChange={(e) => mudaGrupo(i, "texto", e.target.value)} /></label>
                  {grupos.length > 2 && <button type="button" className="link" style={{ color: "var(--falta)" }} onClick={() => setGrupos(grupos.filter((_, j) => j !== i))}>Remover categoria</button>}
                </div>
              ))}
            </div>
            <div className="acoes">
              {grupos.length < 6 && <button type="button" onClick={() => setGrupos([...grupos, { nome: "", texto: "" }])}>+ Adicionar categoria</button>}
              <button type="button" className="link" onClick={desativarCategorias}>Voltar para lista única</button>
            </div>
          </>
        ) : (
          <label>
            Graduações (uma por linha, da menor para a maior)
            <textarea rows={9} value={grad} onChange={(e) => setGrad(e.target.value)} />
          </label>
        )}
        {!porCategoria && (
          <div className="acoes" style={{ marginTop: 0 }}>
            <button type="button" onClick={ativarCategorias}>Separar em Infantil e Adulto</button>
            <span className="mudo">Use quando crianças e adultos têm graduações diferentes.</span>
          </div>
        )}
        <label>
          Critérios de avaliação (uma por linha)
          <textarea rows={6} value={crit} onChange={(e) => setCrit(e.target.value)} />
        </label>
        <label>
          Contato para assuntos de privacidade (LGPD) — aparece na ficha de inscrição e na página dos pais
          <input placeholder="ex.: contato@suaacademia.com.br ou (27) 99999-9999" value={contato} onChange={(e) => setContato(e.target.value)} />
        </label>
        <p className="mudo">Use cordas, faixas, níveis ou o que fizer sentido na sua modalidade.</p>
        {erro && <p className="erro">{erro}</p>}
        {msg && <p className="ok-texto">{msg}</p>}
        <button className="primario">Salvar</button>
      </form>

      <AparenciaForm />
    </>
  );
}
