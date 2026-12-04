import { fmtData } from "../api";
import { useAuth } from "../auth";
import RenovarAssinatura from "../components/RenovarAssinatura";

const SITUACAO: Record<string, string> = {
  teste: "Em período de teste", ativa: "Assinatura ativa", tolerancia: "Assinatura vencida (em tolerância)", vencida: "Assinatura vencida",
  suspensa: "Acesso suspenso", cancelada: "Assinatura cancelada",
};

/** Página para renovar ou contratar: situação atual, WhatsApp e Pix pronto. */
export default function Renovar() {
  const { me } = useAuth();
  const a = me!.assinatura;
  return (
    <>
      <h1>Renovar assinatura</h1>
      <div className="cartao">
        <p style={{ marginTop: 0 }}>
          <b>{SITUACAO[a.estado] ?? a.estado}</b>
          {a.acesso_ate && <> · acesso até <b>{fmtData(a.acesso_ate)}</b></>}
          {a.estado === "tolerancia" && a.dias_restantes !== null && <> · bloqueia em {a.dias_restantes} dia(s)</>}
        </p>
        <RenovarAssinatura />
      </div>
    </>
  );
}
