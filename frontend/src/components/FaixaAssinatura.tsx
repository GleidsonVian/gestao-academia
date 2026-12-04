import { Link } from "react-router-dom";
import { useAuth } from "../auth";

/** Aviso no topo do painel: período de teste e tolerância após o vencimento, com atalho para renovar. */
export default function FaixaAssinatura() {
  const { me } = useAuth();
  const a = me!.assinatura;
  if (a.estado === "teste" && a.dias_restantes !== null)
    return (
      <div className="faixa">
        Período de teste: {a.dias_restantes === 0 ? "termina hoje" : `${a.dias_restantes} dia(s) restante(s)`}.{" "}
        <Link to="/renovar">Como contratar</Link>
      </div>
    );
  if (a.estado === "tolerancia")
    return (
      <div className="faixa aviso">
        <b>Assinatura vencida.</b> Regularize em até {a.dias_restantes} dia(s) para não perder o acesso ao painel.{" "}
        <Link to="/renovar">Renovar agora (WhatsApp e Pix)</Link>
      </div>
    );
  return null;
}
