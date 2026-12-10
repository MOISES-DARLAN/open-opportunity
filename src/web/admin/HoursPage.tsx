import { useEffect, useState } from "react";
import type { OpeningRange } from "../../shared/types";
import { api } from "../api";
import { CloseIcon } from "../ui/icons";
import { useAdmin } from "./AdminContext";
import { useSaveState } from "./fields";
import { SpecialDaysPanel } from "./SpecialDaysPanel";

const dayNames = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

export function HoursPage() {
  const { settings, saveSettings } = useAdmin();
  const [ranges, setRanges] = useState<OpeningRange[] | null>(null);
  const { busy, run, feedback } = useSaveState();

  useEffect(() => {
    api.get<OpeningRange[]>("/api/admin/horarios").then(setRanges);
  }, []);

  if (!ranges || !settings) return <div className="loading">Carregando…</div>;

  const save = () => run(async () => setRanges(await api.put<OpeningRange[]>("/api/admin/horarios", ranges)));
  const updateRange = (target: OpeningRange, changes: Partial<OpeningRange>) => setRanges(ranges.map((range) => (range === target ? { ...range, ...changes } : range)));

  return (
    <>
      <div className="admin-title">
        <h1 className="display">Horários</h1>
        <button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? "Salvando…" : "Salvar horários"}</button>
      </div>
      {feedback}
      <section className="panel" aria-label="Pausa">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div>
            <h2>{settings.closedNow ? "Pedidos pausados agora" : "Recebendo pedidos no horário"}</h2>
            <p className="muted" style={{ margin: "4px 0 0", fontSize: 13 }}>Use a pausa para um imprevisto. Ela vale até você voltar a receber.</p>
          </div>
          <button className="btn" onClick={() => run(() => saveSettings({ closedNow: !settings.closedNow }), settings.closedNow ? "Loja aberta de novo." : "Pedidos pausados.")}>
            {settings.closedNow ? "Voltar a receber" : "Pausar pedidos"}
          </button>
        </div>
      </section>
      <section className="panel" aria-label="Horários por dia">
        <h2>Horário de cada dia</h2>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>Um dia pode ter mais de um turno (ex.: almoço e noite). Se fechar depois da meia-noite, coloque o horário do dia seguinte (ex.: 18:00 às 02:00).</p>
        {dayNames.map((dayName, weekday) => {
          const dayRanges = ranges.filter((range) => range.weekday === weekday);
          return (
            <div key={weekday} style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", borderTop: "1px solid var(--line-soft)", paddingTop: 12 }}>
              <strong style={{ width: 90 }}>{dayName}</strong>
              {dayRanges.length === 0 && <span className="muted" style={{ fontSize: 14 }}>Fechado</span>}
              {dayRanges.map((range, index) => (
                <span key={index} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <input className="input" type="time" style={{ width: 120 }} aria-label={`${dayName}, abre`} value={range.opens} onChange={(event) => updateRange(range, { opens: event.target.value })} />
                  às
                  <input className="input" type="time" style={{ width: 120 }} aria-label={`${dayName}, fecha`} value={range.closes} onChange={(event) => updateRange(range, { closes: event.target.value })} />
                  <button className="icon-btn" style={{ width: 36, height: 36, background: "transparent" }} aria-label={`Remover turno de ${dayName}`} onClick={() => setRanges(ranges.filter((item) => item !== range))}><CloseIcon size={16} /></button>
                </span>
              ))}
              <button className="btn btn-sm" onClick={() => setRanges([...ranges, { weekday, opens: "10:00", closes: "22:00" }])}>{dayRanges.length ? "Mais um turno" : "Abrir neste dia"}</button>
            </div>
          );
        })}
      </section>
      <SpecialDaysPanel />
    </>
  );
}
