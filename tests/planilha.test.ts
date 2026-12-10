import { describe, expect, it } from "vitest";
import { decodeSheet, parseCsv, readSheet, writeSheet } from "../src/shared/planilha";

describe("planilha do cardápio", () => {
  it("lê o CSV do Excel brasileiro com ponto e vírgula", () => {
    const { rows, error } = readSheet("Categoria;Nome;Descrição;Preço;Disponível\r\nBolos;Bolo de pote;Massa fofinha;14,00;sim\r\nDoces;Pudim;;;sim\r\nBebidas;Suco;;cinco;não\r\n");
    expect(error).toBeNull();
    expect(rows[0]).toMatchObject({ line: 2, category: "Bolos", name: "Bolo de pote", priceCents: 1400, available: true, problem: null });
    expect(rows[1].problem).toBe("Falta o preço");
    expect(rows[2].problem).toBe("Preço inválido");
    expect(rows[2].available).toBe(false);
  });

  it("aceita vírgula, aspas e quebra de linha dentro da célula", () => {
    const table = parseCsv('categoria,nome,descricao,preco\nBolos,"Bolo ""da vó""","linha 1\nlinha 2","R$ 1.234,50"\n');
    expect(table[1]).toEqual(["Bolos", 'Bolo "da vó"', "linha 1\nlinha 2", "R$ 1.234,50"]);
    expect(readSheet('categoria,nome,descricao,preco\nBolos,"Bolo","x","R$ 1.234,50"\n').rows[0].priceCents).toBe(123450);
  });

  it("entende acentos salvos no formato antigo do Excel", () => {
    const bytes = new Uint8Array([0x50, 0x72, 0x65, 0xe7, 0x6f]);
    expect(decodeSheet(bytes)).toBe("Preço");
  });

  it("acusa colunas faltando e produtos repetidos", () => {
    expect(readSheet("produto;valor\nx;1").error).not.toBeNull();
    const { rows } = readSheet("categoria;nome;preco\nBolos;Bolo;10\nbolos;BOLO;12\n");
    expect(rows[1].problem).toBe("Repetido da linha 2");
  });

  it("exporta sem deixar fórmula entrar e lê de volta igual", () => {
    const text = writeSheet([
      { category: "Bolos", name: "=HYPERLINK(\"x\")", description: "a; b", priceCents: 1450, available: true },
      { category: "Doces", name: "Pudim", description: "", priceCents: 900, available: false },
    ]);
    expect(text).toContain("'=HYPERLINK");
    const { rows } = readSheet(text.replace(/^\uFEFF/, ""));
    expect(rows[0].description).toBe("a; b");
    expect(rows[0].priceCents).toBe(1450);
    expect(rows[1].available).toBe(false);
  });
});
