import { useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../auth";

type Situacao = { carregado: boolean; alunos: number };

/** Dados inventados na sua própria conta, só para testar. Só o que este botão criou é removido. */
export default function ExemploAdmin() {
  const { recarregar } = useAuth();
  const [s, setS] = useState<Situacao | null>(null);
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const ler = () => api.get<Situacao>("/admin/exemplo").then(setS).catch((e: Error) => setErro(e.message));
  useEffect(() => { ler(); }, []);

  async function agir(carregar: boolean) {
    if (!carregar && !confirm("Remover os dados de exemplo? Apaga os alunos de exemplo, suas chamadas e avaliações. Seus dados reais não são tocados.")) return;
    setErro(""); setMsg(""); setOcupado(true);
    try {
      if (carregar) {
        const r = await api.post<{ alunos: number; turmas: number; aulas: number }>("/admin/exemplo");
        setMsg(`Pronto: ${r.alunos} alunos, ${r.turmas} turmas e ${r.aulas} aulas com chamada. Veja em Alunos, Chamada e Documentos.`);
      } else {
        const r = await api.del<{ alunos: number }>("/admin/exemplo");
        setMsg(`Removido: ${r.alunos} alunos de exemplo (com chamadas, avaliações e turmas).`);
      }
      await ler(); await recarregar();
    } catch (e) { setErro((e as Error).message); }
    finally { setOcupado(false); }
  }

  return (
    <details className="cartao">
      <summary style={{ cursor: "pointer", fontWeight: 700 }}>
        Dados de exemplo para testar {s && (s.carregado ? <span className="selo aviso">carregados ({s.alunos} alunos)</span> : <span className="selo">não carregados</span>)}
      </summary>
      <p className="mudo">
        Cria na <b>sua</b> conta 18 alunos inventados (infantil e adulto), 2 turmas, 6 semanas de chamadas e avaliações, com telefones fictícios.
        Tudo fica marcado como exemplo e o botão de remover apaga só isso. Para ver o infantil e o adulto separados, configure as categorias em Configurações antes.
      </p>
      {erro && <p className="erro">{erro}</p>}
      {msg && <p className="ok-texto">{msg}</p>}
      <div className="acoes">
        <button className="primario" disabled={ocupado || !s || s.carregado} onClick={() => agir(true)}>{ocupado ? "Aguarde…" : "Carregar dados de exemplo"}</button>
        <button className="perigo" disabled={ocupado || !s || !s.carregado} onClick={() => agir(false)}>Remover dados de exemplo</button>
      </div>
    </details>
  );
}
