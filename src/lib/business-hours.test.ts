import { describe, expect, it } from "vitest";
import { addBusinessMinutes, businessMinutesBetween, easterSunday, isBusinessDay, isHoliday } from "./business-hours";

// Cuiabá é UTC−4 o ano todo: 7h local = 11h UTC; 15h local = 19h UTC.
const local = (iso: string) => new Date(`${iso}-04:00`);
const show = (d: Date) => new Date(d.getTime() - 4 * 3_600_000).toISOString().slice(0, 16);

describe("Páscoa e feriados", () => {
  it("acha o domingo de Páscoa", () => {
    expect(easterSunday(2025)).toEqual({ year: 2025, month: 4, day: 20 });
    expect(easterSunday(2026)).toEqual({ year: 2026, month: 4, day: 5 });
    expect(easterSunday(2027)).toEqual({ year: 2027, month: 3, day: 28 });
  });

  it("reconhece feriados fixos e a Sexta-feira Santa", () => {
    expect(isHoliday({ year: 2026, month: 12, day: 25 })).toBe(true);
    expect(isHoliday({ year: 2026, month: 9, day: 7 })).toBe(true);
    expect(isHoliday({ year: 2026, month: 4, day: 3 })).toBe(true);
    expect(isHoliday({ year: 2026, month: 12, day: 24 })).toBe(false);
  });

  it("fim de semana e feriado não são dia útil", () => {
    expect(isBusinessDay({ year: 2026, month: 12, day: 19 })).toBe(false); // sábado
    expect(isBusinessDay({ year: 2026, month: 12, day: 20 })).toBe(false); // domingo
    expect(isBusinessDay({ year: 2026, month: 12, day: 21 })).toBe(true); // segunda
    expect(isBusinessDay({ year: 2026, month: 12, day: 25 })).toBe(false); // Natal (sexta)
  });
});

describe("addBusinessMinutes", () => {
  it("dentro do expediente, soma direto", () => {
    expect(show(addBusinessMinutes(local("2026-12-21T09:00:00"), 60))).toBe("2026-12-21T10:00");
  });

  it("terminar às 15h em ponto fica às 15h", () => {
    expect(show(addBusinessMinutes(local("2026-12-21T07:00:00"), 480))).toBe("2026-12-21T15:00");
  });

  it("passa do fim do expediente e continua no próximo dia útil às 7h", () => {
    expect(show(addBusinessMinutes(local("2026-12-21T14:00:00"), 120))).toBe("2026-12-22T08:00");
  });

  it("sexta à tarde atravessa o fim de semana", () => {
    expect(show(addBusinessMinutes(local("2026-12-18T14:00:00"), 120))).toBe("2026-12-21T08:00");
  });

  it("aberto no sábado conta a partir de segunda às 7h", () => {
    expect(show(addBusinessMinutes(local("2026-12-19T10:00:00"), 60))).toBe("2026-12-21T08:00");
  });

  it("aberto antes das 7h conta a partir das 7h; depois das 15h, do dia seguinte", () => {
    expect(show(addBusinessMinutes(local("2026-12-21T06:00:00"), 60))).toBe("2026-12-21T08:00");
    expect(show(addBusinessMinutes(local("2026-12-21T16:00:00"), 60))).toBe("2026-12-22T08:00");
  });

  it("pula feriado", () => {
    // quinta 24/12 às 14h: 60 min até 15h, o resto cai na segunda 28/12 (25/12 é Natal).
    expect(show(addBusinessMinutes(local("2026-12-24T14:00:00"), 120))).toBe("2026-12-28T08:00");
  });

  it("24 horas de expediente são três dias úteis", () => {
    expect(show(addBusinessMinutes(local("2026-12-21T09:00:00"), 24 * 60))).toBe("2026-12-24T09:00");
  });

  it("zero minuto fora do expediente vai para a próxima abertura", () => {
    expect(show(addBusinessMinutes(local("2026-12-19T10:00:00"), 0))).toBe("2026-12-21T07:00");
  });

  it("recusa minutos inválidos", () => {
    expect(() => addBusinessMinutes(new Date(), -1)).toThrow();
    expect(() => addBusinessMinutes(new Date(), Number.NaN)).toThrow();
  });
});

describe("businessMinutesBetween", () => {
  it("conta só o expediente", () => {
    expect(businessMinutesBetween(local("2026-12-18T14:00:00"), local("2026-12-21T08:00:00"))).toBe(120);
    expect(businessMinutesBetween(local("2026-12-19T08:00:00"), local("2026-12-20T20:00:00"))).toBe(0);
  });

  it("é o inverso de addBusinessMinutes", () => {
    const from = local("2026-12-17T10:30:00");
    const due = addBusinessMinutes(from, 1440);
    expect(businessMinutesBetween(from, due)).toBe(1440);
  });
});
