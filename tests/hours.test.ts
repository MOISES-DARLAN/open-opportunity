import { describe, expect, it } from "vitest";
import { nationalHolidays, openStatus, upcomingSpecials } from "../src/shared/hours";
import { normalizeBrazilPhone, formatBrazilPhone } from "../src/shared/phone";
import { canMove, initialStatus } from "../src/shared/status";
import { formatMoney, parseMoney } from "../src/shared/money";
import type { OpeningRange, SpecialDay } from "../src/shared/types";

const tz = "America/Sao_Paulo";
const at = (iso: string) => new Date(`${iso}-03:00`);

const weekdays: OpeningRange[] = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, opens: "10:00", closes: "22:00" }));

describe("openStatus", () => {
  it("aberto dentro do horário", () => {
    expect(openStatus(weekdays, at("2026-12-09T15:00:00"), tz, false)).toEqual({ open: true, label: "Aberto até 22h" });
  });

  it("fechado antes de abrir, abre hoje", () => {
    expect(openStatus(weekdays, at("2026-12-09T08:30:00"), tz, false).label).toBe("Fechado · abre hoje às 10h");
  });

  it("fechado à noite, abre amanhã", () => {
    expect(openStatus(weekdays, at("2026-12-09T23:00:00"), tz, false).label).toBe("Fechado · abre amanhã às 10h");
  });

  it("fim de semana mostra o dia da reabertura", () => {
    expect(openStatus(weekdays, at("2026-12-12T12:00:00"), tz, false).label).toBe("Fechado · abre segunda às 10h");
  });

  it("horário que passa da meia-noite", () => {
    const night: OpeningRange[] = [{ weekday: 5, opens: "18:00", closes: "02:00" }];
    expect(openStatus(night, at("2026-12-12T01:00:00"), tz, false)).toEqual({ open: true, label: "Aberto até 2h" });
  });

  it("botão fechar agora vence o horário", () => {
    expect(openStatus(weekdays, at("2026-12-09T15:00:00"), tz, true).open).toBe(false);
  });

  it("sem horários cadastrados fica fechado", () => {
    expect(openStatus([], at("2026-12-09T15:00:00"), tz, false).open).toBe(false);
  });
});

describe("telefone", () => {
  it("normaliza com DDI 55", () => {
    expect(normalizeBrazilPhone("(11) 9 8765-4321")).toBe("5511987654321");
    expect(normalizeBrazilPhone("+55 11 98765-4321")).toBe("5511987654321");
    expect(normalizeBrazilPhone("1234")).toBeNull();
  });

  it("formata para exibir", () => {
    expect(formatBrazilPhone("5511987654321")).toBe("(11) 98765-4321");
  });
});

describe("status", () => {
  it("Pix começa aguardando pagamento, entrega começa confirmado", () => {
    expect(initialStatus("pix")).toBe("aguardando_pagamento");
    expect(initialStatus("cash")).toBe("confirmado");
  });

  it("só anda um passo por vez, cancelar sempre pode até finalizar", () => {
    expect(canMove("aguardando_pagamento", "confirmado")).toBe(true);
    expect(canMove("aguardando_pagamento", "entregue")).toBe(false);
    expect(canMove("em_preparo", "cancelado")).toBe(true);
    expect(canMove("entregue", "cancelado")).toBe(false);
  });
});

describe("dinheiro", () => {
  it("formata e lê valores em reais", () => {
    expect(formatMoney(3300)).toBe("R$ 33,00");
    expect(parseMoney("R$ 1.234,50")).toBe(123450);
    expect(parseMoney("14")).toBe(1400);
    expect(parseMoney("abc")).toBeNull();
  });
});

describe("dias especiais", () => {
  const natal: SpecialDay = { day: "2026-12-25", closed: true, opens: "", closes: "", note: "Natal" };
  const vespera: SpecialDay = { day: "2026-12-24", closed: false, opens: "09:00", closes: "14:00", note: "Véspera de Natal" };

  it("fechado no feriado mesmo sendo dia útil", () => {
    const status = openStatus(weekdays, at("2026-12-25T15:00:00"), tz, false, [natal]);
    expect(status.open).toBe(false);
    expect(status.label).toBe("Fechado hoje · Natal");
    expect(status.holiday).toBe(true);
    expect(status.detail).toBe("Abre segunda às 10h");
  });

  it("horário especial troca o horário normal", () => {
    expect(openStatus(weekdays, at("2026-12-24T13:00:00"), tz, false, [vespera]).label).toBe("Aberto até 14h");
    expect(openStatus(weekdays, at("2026-12-24T15:00:00"), tz, false, [vespera]).open).toBe(false);
  });

  it("véspera avisa que amanhã não abre", () => {
    expect(openStatus(weekdays, at("2026-12-24T20:00:00"), tz, false, [vespera, natal]).label).toBe("Fechado · abre segunda às 10h");
  });

  it("dia especial aberto num domingo", () => {
    const domingo: SpecialDay = { day: "2026-12-13", closed: false, opens: "10:00", closes: "12:00", note: "" };
    expect(openStatus(weekdays, at("2026-12-13T11:00:00"), tz, false, [domingo]).open).toBe(true);
  });

  it("lista só os próximos dias especiais", () => {
    const antigo: SpecialDay = { ...natal, day: "2026-11-02" };
    expect(upcomingSpecials([natal, antigo, vespera], at("2026-12-20T10:00:00"), tz).map((day) => day.day)).toEqual(["2026-12-24", "2026-12-25"]);
  });

  it("feriados nacionais com Páscoa móvel", () => {
    const days = nationalHolidays(2027).map((holiday) => holiday.day);
    expect(days).toContain("2027-03-26");
    expect(days).toContain("2027-05-27");
    expect(days).toContain("2027-12-25");
  });
});
