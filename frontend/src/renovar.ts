import { brl, fmtData, type Assinatura } from "./api";
import { linkWhats } from "./contato";

export type Renovacao = {
  whatsapp: string | null;
  whatsapp_formatado: string | null;
  pix: { copia_e_cola: string; beneficiario: string; valor_centavos: number | null; identificador: string } | null;
};

/** Mensagem pronta para o WhatsApp do dono, conforme a situação da assinatura. */
export function mensagemRenovacao(o: { usuario: string; academia: string; assinatura: Assinatura; jaPaguei: boolean; valorCentavos?: number | null }): string {
  const { usuario, academia, assinatura: a, jaPaguei, valorCentavos } = o;
  const quem = `Olá! Aqui é ${usuario}, da ${academia}.`;
  if (jaPaguei) {
    const valor = valorCentavos ? ` de ${brl(valorCentavos)}` : "";
    return `${quem} Acabei de fazer o Pix${valor} da mensalidade do sistema. Segue o comprovante em anexo. Pode liberar meu acesso?`;
  }
  if (a.estado === "teste") return `${quem} Estou testando o sistema e quero contratar. Como faço?`;
  if (a.estado === "suspensa" || a.estado === "cancelada") return `${quem} Meu acesso ao sistema está bloqueado. Pode me ajudar?`;
  const data = a.acesso_ate ? ` em ${fmtData(a.acesso_ate)}` : "";
  return `${quem} Meu acesso ao sistema venceu${data} e quero renovar. Como faço o pagamento?`;
}

/** Link do WhatsApp do dono já com a mensagem; null se o número não foi configurado. */
export const linkContato = (whatsapp: string | null, mensagem: string) => linkWhats(whatsapp, mensagem);
