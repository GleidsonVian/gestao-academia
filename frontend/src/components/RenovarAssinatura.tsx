import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { api, brl } from "../api";
import { useAuth } from "../auth";
import { linkContato, mensagemRenovacao, type Renovacao } from "../renovar";

/** Como renovar: WhatsApp do responsável pelo sistema e Pix já preenchido (valor da mensalidade, QR code e copia e cola). */
export default function RenovarAssinatura() {
  const { me } = useAuth();
  const [d, setD] = useState<Renovacao | null>(null);
  const [erro, setErro] = useState("");
  const [qr, setQr] = useState("");
  const [copiado, setCopiado] = useState(false);

  useEffect(() => { api.get<Renovacao>("/api/renovar").then(setD).catch((e: Error) => setErro(e.message)); }, []);
  useEffect(() => {
    if (!d?.pix) return setQr("");
    QRCode.toDataURL(d.pix.copia_e_cola, { margin: 1, width: 240, errorCorrectionLevel: "M" }).then(setQr).catch(() => setQr(""));
  }, [d?.pix?.copia_e_cola]); // eslint-disable-line react-hooks/exhaustive-deps

  async function copiar() {
    try { await navigator.clipboard.writeText(d!.pix!.copia_e_cola); setCopiado(true); setTimeout(() => setCopiado(false), 2500); }
    catch { setErro("Não consegui copiar. Segure no código abaixo, selecione tudo e copie."); }
  }

  if (erro && !d) return <p className="erro">{erro}</p>;
  if (!d) return <p className="mudo">Carregando…</p>;

  const base = { usuario: me!.usuario.nome, academia: me!.academia.nome, assinatura: me!.assinatura };
  const falar = linkContato(d.whatsapp, mensagemRenovacao({ ...base, jaPaguei: false }));
  const comprovante = linkContato(d.whatsapp, mensagemRenovacao({ ...base, jaPaguei: true, valorCentavos: d.pix?.valor_centavos }));

  if (!d.whatsapp && !d.pix) {
    return <p className="mudo">{me!.assinatura.contato ? <>Para renovar, fale com: <b>{me!.assinatura.contato}</b>.</> : "Para renovar, fale com o responsável pelo sistema."}</p>;
  }

  return (
    <div style={{ textAlign: "left" }}>
      {d.whatsapp && (
        <div className="painel" style={{ marginTop: 0 }}>
          <b>Fale comigo no WhatsApp</b>
          <p style={{ margin: ".4rem 0" }}>{d.whatsapp_formatado}</p>
          <div className="acoes" style={{ marginTop: 0 }}>
            <a className="botao primario" href={falar!} target="_blank" rel="noreferrer">Chamar no WhatsApp</a>
          </div>
        </div>
      )}

      {d.pix && (
        <div className="painel">
          <b>Pagar por Pix</b>
          <p style={{ margin: ".4rem 0" }}>
            {d.pix.valor_centavos ? <>Valor: <b>{brl(d.pix.valor_centavos)}</b> · </> : <>Informe o valor combinado ao pagar · </>}
            Recebedor: <b>{d.pix.beneficiario}</b>
          </p>
          <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", alignItems: "flex-start" }}>
            {qr && <img src={qr} alt="QR code do Pix" width={200} height={200} style={{ background: "#fff", borderRadius: 8, padding: 4 }} />}
            <div style={{ flex: "1 1 220px", minWidth: 0 }}>
              <p className="mudo" style={{ marginTop: 0 }}>No celular: toque em <b>Copiar Pix</b>, abra o app do seu banco e escolha <b>Pix → Copia e Cola</b>. No computador: aponte a câmera do celular para o QR code.</p>
              <div className="acoes" style={{ marginTop: 0 }}>
                <button className="primario" onClick={copiar}>{copiado ? "Copiado!" : "Copiar Pix (copia e cola)"}</button>
              </div>
              <textarea readOnly rows={3} value={d.pix.copia_e_cola} onFocus={(e) => e.target.select()} style={{ marginTop: ".5rem", fontFamily: "monospace", fontSize: ".75rem" }} aria-label="Código Pix copia e cola" />
            </div>
          </div>
          {d.whatsapp && (
            <div className="acoes">
              <a className="botao" href={comprovante!} target="_blank" rel="noreferrer">Já paguei: enviar comprovante no WhatsApp</a>
            </div>
          )}
          <p className="mudo" style={{ marginBottom: 0 }}>Depois de pagar, envie o comprovante para eu liberar o acesso. O código Pix já leva o identificador <b>{d.pix.identificador}</b> da sua academia.</p>
        </div>
      )}
      {erro && <p className="erro">{erro}</p>}
    </div>
  );
}
