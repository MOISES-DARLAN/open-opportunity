import { describe, expect, it } from "vitest";
import { buildPixPayload, crc16, normalizePixKey, toPixText } from "../src/shared/pix";

describe("crc16", () => {
  it("bate com o exemplo do manual do Banco Central", () => {
    const body =
      "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304";
    expect(crc16(body)).toBe("1D3D");
  });

  it("bate com o valor de referência CRC-16/CCITT-FALSE", () => {
    expect(crc16("123456789")).toBe("29B1");
  });
});

describe("normalizePixKey", () => {
  it("aceita CPF com pontuação", () => {
    expect(normalizePixKey("cpf", "123.456.789-09")).toBe("12345678909");
  });

  it("coloca +55 no celular", () => {
    expect(normalizePixKey("phone", "(11) 98765-4321")).toBe("+5511987654321");
    expect(normalizePixKey("phone", "+55 11 98765-4321")).toBe("+5511987654321");
  });

  it("recusa chaves inválidas", () => {
    expect(normalizePixKey("cpf", "123")).toBeNull();
    expect(normalizePixKey("email", "sem-arroba")).toBeNull();
    expect(normalizePixKey("random", "abc")).toBeNull();
  });
});

describe("buildPixPayload", () => {
  const payload = buildPixPayload({
    keyType: "email",
    key: "Loja@Exemplo.com",
    name: "Doce Quintal Confeitaria Artesanal",
    city: "São José dos Campos",
    amountCents: 3300,
    txid: "K7M2Q8",
  });

  it("leva o valor exato", () => {
    expect(payload).toContain("540533.00");
  });

  it("leva o código do pedido como identificação", () => {
    expect(payload).toContain("62100506K7M2Q8");
  });

  it("corta nome e cidade nos limites do padrão, sem acento", () => {
    expect(payload).toContain("5925DOCE QUINTAL CONFEITARIA");
    expect(payload).toContain("6015SAO JOSE DOS CA");
  });

  it("termina com um CRC válido", () => {
    const body = payload.slice(0, -4);
    expect(payload.slice(-4)).toBe(crc16(body));
  });

  it("guarda a chave em minúsculas", () => {
    expect(payload).toContain("0116loja@exemplo.com");
  });
});

describe("toPixText", () => {
  it("remove acentos e símbolos", () => {
    expect(toPixText("Açaí & Cia.", 25)).toBe("ACAI CIA");
  });
});
