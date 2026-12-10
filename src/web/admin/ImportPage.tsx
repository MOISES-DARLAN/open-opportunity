import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import type { Menu } from "../../shared/types";
import { formatMoney } from "../../shared/money";
import { decodeSheet, productKey, readSheet, type SheetRow } from "../../shared/planilha";
import { api } from "../api";
import { DownloadIcon, UploadIcon } from "../ui/icons";
import { useSaveState } from "./fields";

type Mode = "somar" | "trocar";

interface Existing {
  priceCents: number;
}

function situation(row: SheetRow, existing: Map<string, Existing>): { text: string; kind: "new" | "same" | "change" | "problem" } {
  if (row.problem) return { text: row.problem, kind: "problem" };
  const found = existing.get(productKey(row.category, row.name));
  if (!found) return { text: "Novo", kind: "new" };
  if (found.priceCents !== row.priceCents) return { text: `Já existe · preço muda de ${formatMoney(found.priceCents)}`, kind: "change" };
  return { text: "Já existe", kind: "same" };
}

export function ImportPage() {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<SheetRow[] | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [mode, setMode] = useState<Mode>("somar");
  const [undoAt, setUndoAt] = useState<number | null>(null);
  const { busy, run, feedback } = useSaveState();

  useEffect(() => {
    api.get<Menu>("/api/admin/cardapio").then(setMenu);
    api.get<{ at: number | null }>("/api/admin/cardapio/desfazer").then((data) => setUndoAt(data.at));
  }, []);

  const existing = useMemo(() => {
    const map = new Map<string, Existing>();
    if (!menu) return map;
    const names = new Map(menu.categories.map((category) => [category.id, category.name]));
    for (const product of menu.products) map.set(productKey(names.get(product.categoryId) ?? "", product.name), { priceCents: product.priceCents });
    return map;
  }, [menu]);

  const good = rows?.filter((row) => !row.problem) ?? [];
  const problems = rows?.filter((row) => row.problem) ?? [];
  const categoriesCount = new Set(good.map((row) => productKey(row.category, ""))).size;
  const removedCount = mode === "trocar" ? [...existing.keys()].filter((key) => !good.some((row) => productKey(row.category, row.name) === key)).length : 0;
  const shown = onlyProblems ? problems : rows ?? [];

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    setReadError(null);
    if (file.size > 2_000_000) {
      setRows(null);
      setReadError("Arquivo grande demais. Use a planilha modelo, salva em CSV.");
      return;
    }
    const result = readSheet(decodeSheet(new Uint8Array(await file.arrayBuffer())));
    setRows(result.error ? null : result.rows);
    setReadError(result.error);
    setOnlyProblems(false);
  };

  const save = () =>
    run(async () => {
      const result = await api.post<{ created: number; updated: number; removed: number; menu: Menu }>("/api/admin/cardapio/importar", {
        mode,
        rows: good.map((row) => ({ category: row.category, name: row.name, description: row.description, priceCents: row.priceCents ?? 0, available: row.available })),
      });
      setMenu(result.menu);
      setRows(null);
      setFileName("");
      setUndoAt(Date.now());
      const parts = [`${result.created} novos`, `${result.updated} atualizados`];
      if (result.removed) parts.push(`${result.removed} removidos`);
      return parts.join(", ");
    }, "Cardápio gravado.");

  const undo = () =>
    run(async () => {
      setMenu(await api.post<Menu>("/api/admin/cardapio/desfazer", {}));
      setUndoAt(null);
    }, "Importação desfeita. O cardápio voltou a ser como antes.");

  return (
    <>
      <div className="admin-title">
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <Link to="/painel/cardapio" style={{ fontSize: 13, color: "var(--ink-2)" }}>‹ Cardápio</Link>
          <h1 className="display">Importar por planilha</h1>
        </div>
        <a className="btn btn-sm" href="/api/admin/cardapio/planilha" download><DownloadIcon size={16} /> Exportar cardápio atual</a>
      </div>
      {feedback}
      {undoAt && !rows && (
        <div className="auto-cancel">
          <span style={{ flex: 1 }}>A última importação pode ser desfeita. O cardápio volta a ser como era antes dela.</span>
          <button className="btn btn-sm" disabled={busy} onClick={undo}>Desfazer importação</button>
        </div>
      )}
      <ol className="import-steps">
        <li>
          <span className="group-kicker">Passo 1</span>
          <strong>Baixe a planilha modelo</strong>
          <a className="btn btn-sm" href="/api/admin/cardapio/planilha?modelo=1" download style={{ alignSelf: "flex-start" }}>Baixar modelo</a>
        </li>
        <li>
          <span className="group-kicker">Passo 2</span>
          <strong>Preencha e salve em CSV</strong>
          <span className="muted" style={{ fontSize: 13, lineHeight: 1.4 }}>Categoria, nome, descrição, preço e disponível. Fotos e opções continuam pelo painel.</span>
        </li>
        <li className={rows ? "done" : undefined}>
          <span className="group-kicker">Passo 3</span>
          <strong>Envie e confira</strong>
          <label className="btn btn-sm" style={{ alignSelf: "flex-start" }}>
            <UploadIcon size={16} /> {fileName ? "Trocar arquivo" : "Escolher arquivo"}
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(event) => pick(event.target.files?.[0])} />
          </label>
          {fileName && <span className="muted" style={{ fontSize: 13 }}>{fileName}</span>}
        </li>
      </ol>
      {readError && <div className="error-box" role="alert">{readError}</div>}

      {rows && (
        <>
          <section className="option-group" aria-labelledby="titulo-previa" style={{ margin: 0 }}>
            <div className="option-head" style={{ flexWrap: "wrap" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span className="group-kicker">Prévia · nada foi gravado ainda</span>
                <h2 className="group-title" id="titulo-previa">{good.length} produtos em {categoriesCount} {categoriesCount === 1 ? "categoria" : "categorias"}</h2>
              </div>
              {problems.length > 0 && (
                <div className="segmented" role="radiogroup" aria-label="Filtrar linhas">
                  <button role="radio" aria-checked={!onlyProblems} onClick={() => setOnlyProblems(false)}>Todas ({rows.length})</button>
                  <button role="radio" aria-checked={onlyProblems} onClick={() => setOnlyProblems(true)}>Com problema ({problems.length})</button>
                </div>
              )}
            </div>
            <div style={{ overflowX: "auto" }}>
              <table className="table import-table">
                <thead>
                  <tr><th>Linha</th><th>Categoria</th><th>Nome</th><th style={{ textAlign: "right" }}>Preço</th><th>Situação</th></tr>
                </thead>
                <tbody>
                  {shown.map((row) => {
                    const state = situation(row, existing);
                    return (
                      <tr key={row.line} className={state.kind === "problem" ? "problem" : undefined}>
                        <td className="muted">{row.line}</td>
                        <td>{row.category}</td>
                        <th scope="row">{row.name || "—"}</th>
                        <td style={{ textAlign: "right" }}>{row.priceCents !== null ? formatMoney(row.priceCents) : "—"}</td>
                        <td><span className={`tag ${state.kind === "problem" ? "tag-dark" : state.kind === "new" ? "tag-ok" : ""}`}>{state.text}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel import-save" aria-label="Como gravar">
            <fieldset>
              <legend>Como gravar</legend>
              <label className={mode === "somar" ? "choice on" : "choice"}>
                <input type="radio" name="modo" checked={mode === "somar"} onChange={() => setMode("somar")} />
                Somar ao cardápio atual
              </label>
              <label className={mode === "trocar" ? "choice on" : "choice"}>
                <input type="radio" name="modo" checked={mode === "trocar"} onChange={() => setMode("trocar")} />
                Trocar o cardápio inteiro
              </label>
            </fieldset>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
              <button className="btn btn-primary btn-lg" disabled={busy || good.length === 0} onClick={save}>
                {busy ? "Gravando…" : `Gravar ${good.length} ${good.length === 1 ? "produto" : "produtos"}`}
              </button>
              <span className="muted" style={{ fontSize: 12, textAlign: "right" }}>
                {problems.length > 0 && `${problems.length} ${problems.length === 1 ? "linha com problema fica" : "linhas com problema ficam"} de fora. `}
                {removedCount > 0 && `${removedCount} produtos que não estão na planilha serão apagados. `}
                Dá para desfazer depois.
              </span>
            </div>
          </section>
        </>
      )}
    </>
  );
}
