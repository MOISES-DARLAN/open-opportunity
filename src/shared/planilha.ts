import { formatMoney, parseMoney } from "./money";

export interface SheetRow {
  line: number;
  category: string;
  name: string;
  description: string;
  priceCents: number | null;
  available: boolean;
  problem: string | null;
}

export interface ImportRow {
  category: string;
  name: string;
  description: string;
  priceCents: number;
  available: boolean;
}

export const sheetHeader = ["categoria", "nome", "descricao", "preco", "disponivel"];
export const maxImportRows = 500;

export function decodeSheet(bytes: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes);
  }
  return text.replace(/^\uFEFF/, "");
}

function plain(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

function detectSeparator(firstLine: string): string {
  const counts = [";", ",", "\t"].map((separator) => ({ separator, count: firstLine.split(separator).length }));
  return counts.sort((a, b) => b.count - a.count)[0].separator;
}

export function parseCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const separator = detectSeparator(firstLine);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"';
        index++;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"' && cell === "") quoted = true;
    else if (char === separator) {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((value) => value.trim() !== ""));
}

function readAvailable(text: string): boolean {
  const value = plain(text);
  return !["nao", "n", "0", "false", "esgotado", "indisponivel"].includes(value);
}

export function readSheet(text: string): { rows: SheetRow[]; error: string | null } {
  const table = parseCsv(text);
  if (table.length === 0) return { rows: [], error: "A planilha está vazia." };
  const header = table[0].map(plain);
  const column = (names: string[]) => header.findIndex((value) => names.includes(value));
  const columns = {
    category: column(["categoria"]),
    name: column(["nome", "produto"]),
    description: column(["descricao"]),
    price: column(["preco", "valor"]),
    available: column(["disponivel"]),
  };
  if (columns.category < 0 || columns.name < 0 || columns.price < 0) {
    return { rows: [], error: "Não achei as colunas categoria, nome e preço na primeira linha. Use a planilha modelo." };
  }
  if (table.length - 1 > maxImportRows) return { rows: [], error: `A planilha tem mais de ${maxImportRows} produtos. Divida em partes.` };
  const rows = table.slice(1).map((cells, index): SheetRow => {
    const read = (position: number) => (position >= 0 ? (cells[position] ?? "").trim() : "");
    const priceText = read(columns.price);
    const priceCents = priceText ? parseMoney(priceText) : null;
    const category = read(columns.category).slice(0, 60);
    const name = read(columns.name);
    const description = read(columns.description);
    let problem: string | null = null;
    if (!name) problem = "Falta o nome";
    else if (name.length > 80) problem = "Nome muito comprido";
    else if (!category) problem = "Falta a categoria";
    else if (!priceText) problem = "Falta o preço";
    else if (priceCents === null || priceCents > 10_000_000) problem = "Preço inválido";
    else if (description.length > 400) problem = "Descrição muito comprida";
    return {
      line: index + 2,
      category,
      name,
      description,
      priceCents,
      available: columns.available >= 0 ? readAvailable(read(columns.available)) : true,
      problem,
    };
  });
  const seen = new Map<string, number>();
  for (const row of rows) {
    if (row.problem) continue;
    const key = `${plain(row.category)}|${plain(row.name)}`;
    if (seen.has(key)) row.problem = `Repetido da linha ${seen.get(key)}`;
    else seen.set(key, row.line);
  }
  return { rows, error: null };
}

export function productKey(category: string, name: string): string {
  return `${plain(category)}|${plain(name)}`;
}

function cellText(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[;"\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function writeSheet(rows: ImportRow[]): string {
  const lines = [sheetHeader.join(";")];
  for (const row of rows) {
    const price = formatMoney(row.priceCents).replace(/^R\$\s?/, "");
    lines.push([row.category, row.name, row.description, price, row.available ? "sim" : "não"].map(cellText).join(";"));
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
