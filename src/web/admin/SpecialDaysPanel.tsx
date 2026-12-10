import { useEffect, useState } from "react";
import type { SpecialDay } from "../../shared/types";
import { addDays, formatDay, formatTime, nationalHolidays, toMinutes } from "../../shared/hours";
import { api } from "../api";
import { CloseIcon } from "../ui/icons";
import { useSaveState } from "./fields";

const shortWeekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function todayText(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function dayLabel(day: string): string {
  return `${shortWeekdays[new Date(`${day}T12:00:00Z`).getUTCDay()]} ${formatDay(day)}`;
}

export function SpecialDaysPanel() {
  const [days, setDays] = useState<SpecialDay[] | null>(null);
  const [draft, setDraft] = useState({ day: "", closed: true, opens: "09:00", closes: "14:00", note: "" });
  const { busy, run, feedback } = useSaveState();

  useEffect(() => {
    api.get<SpecialDay[]>("/api/admin/dias-especiais").then(setDays);
  }, []);

  if (!days) return null;

  const today = todayText();
  const upcoming = days.filter((day) => day.day >= today);
  const save = (next: SpecialDay[], message: string) =>
    run(async () => setDays(await api.put<SpecialDay[]>("/api/admin/dias-especiais", next.filter((day) => day.day >= addDays(today, -1)))), message);

  const add = async () => {
    if (!draft.day) return;
    const others = upcoming.filter((day) => day.day !== draft.day);
    const entry: SpecialDay = { ...draft, note: draft.note.trim() };
    if (await save([...others, entry].sort((a, b) => a.day.localeCompare(b.day)), `${formatDay(draft.day)} salvo.`)) {
      setDraft({ ...draft, day: "", note: "" });
    }
  };

  const addHolidays = () => {
    const limit = addDays(today, 365);
    const year = Number(today.slice(0, 4));
    const taken = new Set(upcoming.map((day) => day.day));
    const holidays = [...nationalHolidays(year), ...nationalHolidays(year + 1)]
      .filter((holiday) => holiday.day >= today && holiday.day <= limit && !taken.has(holiday.day))
      .map((holiday) => ({ day: holiday.day, closed: true, opens: "", closes: "", note: holiday.note }));
    if (holidays.length === 0) return;
    save([...upcoming, ...holidays].sort((a, b) => a.day.localeCompare(b.day)), `${holidays.length} feriados adicionados. Tire os dias em que você abre.`);
  };

  return (
    <section className="option-group is-required special-days" aria-labelledby="titulo-especiais" style={{ margin: 0 }}>
      <div className="option-head" style={{ flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span className="group-kicker">Vale mais que o horário normal</span>
          <h2 className="group-title" id="titulo-especiais">Dias fechados e horários especiais</h2>
        </div>
        <button className="btn btn-sm" disabled={busy} onClick={addHolidays}>Pôr feriados nacionais</button>
      </div>
      <form
        className="special-form"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <label className="field">
          Data
          <input className="input" type="date" required min={today} value={draft.day} onChange={(event) => setDraft({ ...draft, day: event.target.value })} />
        </label>
        <label className="field">
          Como fica
          <select className="select" value={draft.closed ? "fechado" : "especial"} onChange={(event) => setDraft({ ...draft, closed: event.target.value === "fechado" })}>
            <option value="fechado">Fechado o dia todo</option>
            <option value="especial">Horário especial</option>
          </select>
        </label>
        {!draft.closed && (
          <>
            <label className="field">
              Abre
              <input className="input" type="time" required value={draft.opens} onChange={(event) => setDraft({ ...draft, opens: event.target.value })} />
            </label>
            <label className="field">
              Fecha
              <input className="input" type="time" required value={draft.closes} onChange={(event) => setDraft({ ...draft, closes: event.target.value })} />
            </label>
          </>
        )}
        <label className="field special-note">
          Aviso para a cliente
          <input className="input" maxLength={40} placeholder="Ex.: Natal" value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} />
        </label>
        <button className="btn btn-primary" type="submit" disabled={busy || !draft.day}>Adicionar</button>
      </form>
      {feedback && <div style={{ padding: "0 14px" }}>{feedback}</div>}
      {upcoming.length === 0 ? (
        <p className="muted" style={{ margin: 0, padding: "4px 14px 16px", fontSize: 14 }}>Nenhuma data marcada.</p>
      ) : (
        <ul className="special-list">
          {upcoming.map((day) => (
            <li key={day.day}>
              <strong>{dayLabel(day.day)}</strong>
              {day.closed ? <span className="tag tag-dark">Fechado</span> : <span className="tag tag-cta">{formatTime(toMinutes(day.opens))} às {formatTime(toMinutes(day.closes))}</span>}
              <span className="special-text">{day.note}</span>
              <button className="icon-btn" aria-label={`Tirar ${formatDay(day.day)}`} disabled={busy} onClick={() => save(upcoming.filter((item) => item.day !== day.day), `${formatDay(day.day)} removido.`)}>
                <CloseIcon size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
