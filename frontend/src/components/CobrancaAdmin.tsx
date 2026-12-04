import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";

type Dados = { whatsapp: string; whatsapp_formatado: string | null; pix_chave: string; pix_nome: string; pix_cidade: string };

/** Dados que aparecem para quem está com o acesso vencido: seu WhatsApp e o Pix já preenchido. Ficam no banco, não no código. */
export default function CobrancaAdmin() {
  const [d, setD] = useState<Dados | null>(null);
  const [f, setF] = useState({ whatsapp: "", pix_chave: "", pix_nome: "", pix_cidade: "" });
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [aberto, setAberto] = useState<boolean | null>(null); // null = abre sozinho só enquanto falta preencher

  useEffect(() => {
    api.get<Dados>("/admin/cobranca").then((r) => { setD(r); setF({ whatsapp: r.whatsapp, pix_chave: r.pix_chave, pix_nome: r.pix_nome, pix_cidade: r.pix_cidade }); })
      .catch((e: Error) => setErro(e.message));
  }, []);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(""); setMsg(""); setSalvando(true);
    try {
      const r = await api.put<Dados>("/admin/cobranca", f);
      setD(r);
      setF({ whatsapp: r.whatsapp, pix_chave: r.pix_chave, pix_nome: r.pix_nome, pix_cidade: r.pix_cidade });
      setAberto(true); // continua aberto para mostrar a confirmação
      setMsg("Dados de cobrança salvos. Já aparecem na tela de login e para quem está com o acesso vencido.");
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  const configurado = !!d && (!!d.whatsapp || !!d.pix_chave);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <details className="cartao" open={aberto ?? (!!d && !configurado)} onToggle={(e) => setAberto((e.target as HTMLDetailsElement).open)}>
      <summary style={{ cursor: "pointer", fontWeight: 700 }}>
        Dados de cobrança (WhatsApp e Pix) {d && (configurado ? <span className="selo ok">configurado</span> : <span className="selo aviso">falta preencher</span>)}
      </summary>
      <p className="mudo">
        Aparecem na tela de login, nas faixas de aviso e na tela de bloqueio de quem está com o acesso vencido. O Pix sai com o <b>valor da mensalidade</b> de cada academia,
        uma mensagem e um identificador (GA + número da academia) para você saber quem pagou. Ficam guardados no banco, não no código do GitHub.
      </p>
      <form className="form" onSubmit={salvar}>
        <div className="duas">
          <label>Seu WhatsApp (com DDD)
            <input inputMode="tel" placeholder="ex.: 5527999999999" value={f.whatsapp} onChange={set("whatsapp")} />
          </label>
          <label>Chave Pix
            <input placeholder="CPF/CNPJ só números, e-mail, +55DDDnúmero ou chave aleatória" value={f.pix_chave} onChange={set("pix_chave")} />
          </label>
          <label>Nome do recebedor (até 25 letras)
            <input maxLength={25} placeholder="como aparece no banco" value={f.pix_nome} onChange={set("pix_nome")} />
          </label>
          <label>Cidade do recebedor (até 15 letras)
            <input maxLength={15} placeholder="ex.: Vitória" value={f.pix_cidade} onChange={set("pix_cidade")} />
          </label>
        </div>
        <p className="mudo" style={{ marginTop: 0 }}>Se a chave Pix for um telefone, escreva com <b>+55</b> e o DDD (ex.: +5527999999999). Deixe tudo vazio para esconder WhatsApp e Pix.</p>
        {erro && <p className="erro">{erro}</p>}
        {msg && <p className="ok-texto">{msg}</p>}
        <div className="acoes">
          <button className="primario" disabled={salvando}>{salvando ? "Salvando…" : "Salvar dados de cobrança"}</button>
          <Link className="botao" to="/renovar">Ver como a academia vê</Link>
        </div>
      </form>
    </details>
  );
}
