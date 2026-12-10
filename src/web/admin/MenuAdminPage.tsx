import { Link } from "react-router";
import { useEffect, useRef, useState } from "react";
import { formatMoney } from "../../shared/money";
import type { Menu, OptionGroup, Product } from "../../shared/types";
import { api, imageUrl, uploadImage } from "../api";
import { CloseIcon, DownIcon, UpIcon } from "../ui/icons";
import { MoneyInput, useSaveState } from "./fields";

type Draft = Omit<Product, "id" | "position"> & { id: number | null };

function emptyDraft(categoryId: number): Draft {
  return { id: null, categoryId, name: "", description: "", priceCents: 0, imageKey: null, available: true, optionGroupIds: [] };
}

function move<T>(list: T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const copy = [...list];
  [copy[index], copy[target]] = [copy[target], copy[index]];
  return copy;
}

export function MenuAdminPage() {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editingGroup, setEditingGroup] = useState<OptionGroup | "new" | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.get<Menu>("/api/admin/cardapio").then(setMenu).catch((reason: Error) => setError(reason.message));
  }, []);

  const act = async (action: () => Promise<Menu>) => {
    setError(null);
    try {
      setMenu(await action());
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  if (!menu) return <div className="loading">{error ?? "Carregando cardápio…"}</div>;

  const addCategory = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!newCategory.trim()) return;
    await act(() => api.post<Menu>("/api/admin/categorias", { name: newCategory.trim() }));
    setNewCategory("");
  };

  return (
    <>
      <div className="admin-title">
        <h1 className="display">Cardápio</h1>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link className="btn btn-sm" to="/painel/cardapio/importar">Importar planilha</Link>
          <button className="btn btn-sm" onClick={() => setEditingGroup("new")}>Novo grupo de opções</button>
          <button className="btn btn-sm btn-dark" disabled={menu.categories.length === 0} onClick={() => setDraft(emptyDraft(menu.categories[0].id))}>Novo produto</button>
        </div>
      </div>
      {error && <div className="error-box" role="alert">{error}</div>}

      <div className="split">
        <div className="grow">
          {menu.categories.length === 0 && (
            <div className="panel">
              <h2>Comece criando uma categoria</h2>
              <p className="muted" style={{ margin: 0 }}>Exemplos: Bolos, Lanches, Bebidas, Sobremesas.</p>
            </div>
          )}
          {menu.categories.map((category, index) => {
            const products = menu.products.filter((product) => product.categoryId === category.id);
            return (
              <section key={category.id} className="card" style={{ overflow: "hidden", border: 0 }}>
                <div className="list-head">
                  <h2 style={{ fontSize: 15, flex: 1 }}>{category.name}</h2>
                  <span className="muted" style={{ fontSize: 13 }}>{products.length} {products.length === 1 ? "produto" : "produtos"}</span>
                  <button className="icon-btn" style={{ width: 36, height: 36, background: "transparent" }} aria-label={`Subir ${category.name}`} disabled={index === 0}
                    onClick={() => act(() => api.post<Menu>("/api/admin/categorias/ordem", { ids: move(menu.categories, index, -1).map((item) => item.id) }))}>
                    <UpIcon size={18} />
                  </button>
                  <button className="icon-btn" style={{ width: 36, height: 36, background: "transparent" }} aria-label={`Descer ${category.name}`} disabled={index === menu.categories.length - 1}
                    onClick={() => act(() => api.post<Menu>("/api/admin/categorias/ordem", { ids: move(menu.categories, index, 1).map((item) => item.id) }))}>
                    <DownIcon size={18} />
                  </button>
                  <button className="btn btn-sm btn-ghost" onClick={() => {
                    const name = window.prompt("Novo nome da categoria", category.name);
                    if (name && name.trim()) act(() => api.put<Menu>(`/api/admin/categorias/${category.id}`, { name: name.trim() }));
                  }}>Renomear</button>
                  {products.length === 0 && (
                    <button className="btn btn-sm btn-ghost" style={{ color: "var(--danger)" }} onClick={() => act(() => api.delete<Menu>(`/api/admin/categorias/${category.id}`))}>Apagar</button>
                  )}
                </div>
                {products.map((product, productIndex) => {
                  const photo = imageUrl(product.imageKey);
                  const selected = draft?.id === product.id;
                  return (
                    <div key={product.id} className="list-row" style={selected ? { background: "var(--accent-soft)", boxShadow: "inset 3px 0 0 var(--accent)" } : undefined}>
                      <div className="photo" style={{ width: 44, height: 44, borderRadius: 4, fontSize: 9, flexShrink: 0 }}>{photo ? <img src={photo} alt="" /> : "sem foto"}</div>
                      <button style={{ flex: 1, textAlign: "left", border: 0, background: "none", padding: 0, fontSize: 14, fontWeight: 600, color: product.available ? "var(--ink)" : "var(--muted)" }}
                        onClick={() => setDraft({ ...product })}>
                        {product.name}
                        <span className="row-price-inline">{formatMoney(product.priceCents)}</span>
                        {product.optionGroupIds.length > 0 && <span className="muted" style={{ fontWeight: 400, fontSize: 12, display: "block" }}>{product.optionGroupIds.length} grupo(s) de opções</span>}
                      </button>
                      <span className="row-price" style={{ fontSize: 14, whiteSpace: "nowrap" }}>{formatMoney(product.priceCents)}</span>
                      <label className="switch" style={{ fontSize: 13 }} aria-label={`${product.name} disponível`}>
                        <input type="checkbox" checked={product.available}
                          onChange={(event) => act(() => api.post<Menu>(`/api/admin/produtos/${product.id}/disponivel`, { available: event.target.checked }))} />
                        <span className="switch-text" style={{ width: 72 }}>{product.available ? "Disponível" : "Esgotado"}</span>
                      </label>
                      <span style={{ display: "flex" }}>
                        <button className="icon-btn" style={{ width: 32, height: 32, background: "transparent" }} aria-label={`Subir ${product.name}`} disabled={productIndex === 0}
                          onClick={() => act(() => api.post<Menu>("/api/admin/produtos/ordem", { ids: move(products, productIndex, -1).map((item) => item.id) }))}><UpIcon size={16} /></button>
                        <button className="icon-btn" style={{ width: 32, height: 32, background: "transparent" }} aria-label={`Descer ${product.name}`} disabled={productIndex === products.length - 1}
                          onClick={() => act(() => api.post<Menu>("/api/admin/produtos/ordem", { ids: move(products, productIndex, 1).map((item) => item.id) }))}><DownIcon size={16} /></button>
                      </span>
                    </div>
                  );
                })}
                {products.length > 0 || (
                  <div className="list-row muted" style={{ fontSize: 13 }}>
                    Nenhum produto. <button className="btn btn-sm btn-ghost" onClick={() => setDraft(emptyDraft(category.id))}>Adicionar</button>
                  </div>
                )}
              </section>
            );
          })}
          <form className="panel" onSubmit={addCategory} style={{ flexDirection: "row", alignItems: "flex-end", gap: 10, flexWrap: "wrap" }}>
            <label className="field" style={{ flex: 1, minWidth: 200 }}>
              Nova categoria
              <input className="input" maxLength={60} placeholder="Ex.: Bebidas" value={newCategory} onChange={(event) => setNewCategory(event.target.value)} />
            </label>
            <button className="btn">Criar categoria</button>
          </form>

          {menu.groups.length > 0 && (
            <section className="panel">
              <h2>Grupos de opções</h2>
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>Um grupo pode ser usado em vários produtos. Ex.: "Sabor", "Tamanho", "Adicionais".</p>
              {menu.groups.map((group) => {
                const used = menu.products.filter((product) => product.optionGroupIds.includes(group.id)).length;
                return (
                  <div key={group.id} style={{ border: "1px solid var(--line)", borderRadius: 4, padding: "10px 12px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                    <span style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 14 }}>
                      <strong>{group.name}</strong>
                      <span className="muted" style={{ fontSize: 12 }}>
                        {group.minSelect > 0 ? "Obrigatório" : "Opcional"} · até {group.maxSelect} · {group.options.length} opções · usado em {used} produto(s)
                      </span>
                    </span>
                    <button className="btn btn-sm" onClick={() => setEditingGroup(group)}>Editar</button>
                  </div>
                );
              })}
            </section>
          )}
        </div>

        {draft && (
          <ProductEditor
            key={draft.id ?? "novo"}
            draft={draft}
            menu={menu}
            onClose={() => setDraft(null)}
            onSaved={(next) => { setMenu(next); setDraft(null); }}
            onNewGroup={() => setEditingGroup("new")}
            onEditGroup={setEditingGroup}
          />
        )}
      </div>

      {editingGroup && (
        <GroupDialog
          group={editingGroup === "new" ? null : editingGroup}
          onClose={() => setEditingGroup(null)}
          onSaved={(next, groupId) => {
            setMenu(next);
            setEditingGroup(null);
            if (draft && groupId && editingGroup === "new") setDraft({ ...draft, optionGroupIds: [...draft.optionGroupIds, groupId] });
          }}
          onDeleted={(next) => {
            setMenu(next);
            setEditingGroup(null);
            if (draft) setDraft({ ...draft, optionGroupIds: draft.optionGroupIds.filter((id) => next.groups.some((group) => group.id === id)) });
          }}
        />
      )}
    </>
  );
}

function ProductEditor({ draft: initial, menu, onClose, onSaved, onNewGroup, onEditGroup }: {
  draft: Draft;
  menu: Menu;
  onClose: () => void;
  onSaved: (menu: Menu) => void;
  onNewGroup: () => void;
  onEditGroup: (group: OptionGroup) => void;
}) {
  const [draft, setDraft] = useState<Draft>(initial);
  const [uploading, setUploading] = useState(false);
  const { busy, run, feedback, setMessage } = useSaveState();

  useEffect(() => {
    setDraft((current) => ({ ...current, optionGroupIds: initial.optionGroupIds }));
  }, [initial.optionGroupIds]);

  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = panel.current;
    if (element && element.getBoundingClientRect().top > window.innerHeight - 120) element.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const photo = imageUrl(draft.imageKey);
  const update = (changes: Partial<Draft>) => setDraft((current) => ({ ...current, ...changes }));

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const body = { ...draft, id: undefined };
    run(async () => {
      const next = draft.id
        ? await api.put<Menu>(`/api/admin/produtos/${draft.id}`, body)
        : await api.post<Menu>("/api/admin/produtos", body);
      onSaved(next);
    });
  };

  const remove = () => {
    if (!draft.id || !window.confirm(`Apagar "${draft.name}"? Os pedidos antigos continuam guardados.`)) return;
    run(async () => onSaved(await api.delete<Menu>(`/api/admin/produtos/${draft.id}`)));
  };

  return (
    <aside ref={panel} className="side panel product-editor" aria-label={draft.id ? "Editar produto" : "Novo produto"} style={{ position: "sticky", top: 16 }}>
      <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="dialog-head">
          <h2 className="display" style={{ fontSize: 20 }}>{draft.id ? "Editar produto" : "Novo produto"}</h2>
          <button type="button" className="icon-btn" style={{ width: 36, height: 36, background: "var(--panel-ground)" }} aria-label="Fechar" onClick={onClose}><CloseIcon size={18} /></button>
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          <label className="photo" style={{ width: 96, height: 96, borderRadius: 4, fontSize: 11, flexShrink: 0, cursor: "pointer", textAlign: "center" }}>
            {photo ? <img src={photo} alt="Foto do produto" /> : uploading ? "Enviando…" : "Enviar foto"}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              setUploading(true);
              try {
                update({ imageKey: await uploadImage(file) });
              } catch (reason) {
                setMessage({ kind: "error", text: (reason as Error).message });
              } finally {
                setUploading(false);
              }
            }} />
          </label>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
            <label className="field">Nome<input className="input" required maxLength={80} value={draft.name} onChange={(event) => update({ name: event.target.value })} /></label>
            <label className="field">Preço<MoneyInput label="Preço" cents={draft.priceCents} onChange={(priceCents) => update({ priceCents })} /></label>
          </div>
        </div>
        {photo && <button type="button" className="btn btn-sm btn-ghost" style={{ alignSelf: "flex-start" }} onClick={() => update({ imageKey: null })}>Tirar foto</button>}
        <label className="field">Descrição<textarea className="textarea" maxLength={400} value={draft.description} onChange={(event) => update({ description: event.target.value })} /></label>
        <label className="field">
          Categoria
          <select className="select" value={draft.categoryId} onChange={(event) => update({ categoryId: Number(event.target.value) })}>
            {menu.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
        <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
          <legend style={{ fontSize: 13, fontWeight: 600, paddingBottom: 8 }}>Grupos de opções</legend>
          {menu.groups.length === 0 && <span className="hint">Nenhum grupo ainda. Crie um para sabores, tamanhos ou adicionais.</span>}
          {menu.groups.map((group) => (
            <div key={group.id} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14 }}>
              <input
                type="checkbox"
                id={`grupo-${group.id}`}
                style={{ width: 18, height: 18 }}
                checked={draft.optionGroupIds.includes(group.id)}
                onChange={(event) => update({ optionGroupIds: event.target.checked ? [...draft.optionGroupIds, group.id] : draft.optionGroupIds.filter((id) => id !== group.id) })}
              />
              <label htmlFor={`grupo-${group.id}`} style={{ flex: 1 }}>
                {group.name} <span className="muted" style={{ fontSize: 12 }}>· {group.minSelect > 0 ? "obrigatório" : "opcional"} · até {group.maxSelect}</span>
              </label>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => onEditGroup(group)}>Editar</button>
            </div>
          ))}
          <button type="button" className="btn btn-sm" style={{ borderStyle: "dashed" }} onClick={onNewGroup}>Criar grupo de opções</button>
        </fieldset>
        <label className="switch"><input type="checkbox" checked={draft.available} onChange={(event) => update({ available: event.target.checked })} />Disponível para venda</label>
        {feedback}
        <button className="btn btn-primary btn-lg" disabled={busy || uploading}>{busy ? "Salvando…" : "Salvar produto"}</button>
        {draft.id && <button type="button" className="btn btn-sm btn-ghost" style={{ color: "var(--danger)" }} onClick={remove}>Apagar produto</button>}
      </form>
    </aside>
  );
}

interface OptionDraft {
  id?: number;
  name: string;
  priceCents: number;
  available: boolean;
}

function GroupDialog({ group, onClose, onSaved, onDeleted }: {
  group: OptionGroup | null;
  onClose: () => void;
  onSaved: (menu: Menu, id: number | undefined) => void;
  onDeleted: (menu: Menu) => void;
}) {
  const [name, setName] = useState(group?.name ?? "");
  const [required, setRequired] = useState((group?.minSelect ?? 1) > 0);
  const [maxSelect, setMaxSelect] = useState(group?.maxSelect ?? 1);
  const [allowRepeat, setAllowRepeat] = useState(group?.allowRepeat ?? false);
  const [options, setOptions] = useState<OptionDraft[]>(group?.options.map((option) => ({ ...option })) ?? [{ name: "", priceCents: 0, available: true }]);
  const { busy, run, feedback } = useSaveState();

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const body = {
      name: name.trim(),
      minSelect: required ? Math.min(1, maxSelect) : 0,
      maxSelect,
      allowRepeat: maxSelect > 1 && allowRepeat,
      options: options.filter((option) => option.name.trim()).map((option) => ({ ...option, name: option.name.trim() })),
    };
    run(async () => {
      const result = group
        ? await api.put<{ menu: Menu; id: number }>(`/api/admin/grupos/${group.id}`, body)
        : await api.post<{ menu: Menu; id: number }>("/api/admin/grupos", body);
      onSaved(result.menu, result.id);
    });
  };

  const remove = () => {
    if (!group || !window.confirm(`Apagar o grupo "${group.name}"? Ele sai de todos os produtos.`)) return;
    run(async () => onDeleted(await api.delete<Menu>(`/api/admin/grupos/${group.id}`)));
  };

  return (
    <div className="dialog-backdrop" onKeyDown={(event) => event.key === "Escape" && onClose()} onClick={(event) => event.target === event.currentTarget && onClose()}>
      <form className="dialog" role="dialog" aria-modal="true" aria-labelledby="grupo-titulo" onSubmit={save}>
        <div className="dialog-head">
          <h2 id="grupo-titulo" className="display" style={{ fontSize: 22 }}>{group ? "Editar grupo de opções" : "Novo grupo de opções"}</h2>
          <button type="button" className="icon-btn" style={{ background: "var(--panel-ground)" }} aria-label="Fechar" onClick={onClose}><CloseIcon /></button>
        </div>
        <label className="field">Nome do grupo<input className="input" required maxLength={60} placeholder="Ex.: Sabor, Tamanho, Adicionais" value={name} onChange={(event) => setName(event.target.value)} /></label>
        <div style={{ display: "flex", gap: 20, flexWrap: "wrap", alignItems: "center" }}>
          <label className="switch"><input type="checkbox" checked={required} onChange={(event) => setRequired(event.target.checked)} />Obrigatório escolher</label>
          <label className="field" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            Até
            <input className="input" type="number" min={1} max={20} style={{ width: 72 }} value={maxSelect} onChange={(event) => setMaxSelect(Math.max(1, Math.min(20, Number(event.target.value) || 1)))} />
            escolha(s)
          </label>
          {maxSelect > 1 && <label className="switch"><input type="checkbox" checked={allowRepeat} onChange={(event) => setAllowRepeat(event.target.checked)} />Pode repetir a mesma opção</label>}
        </div>
        <div className="field">
          Opções
          {options.map((option, index) => (
            <div key={option.id ?? `novo-${index}`} style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input className="input" aria-label={`Opção ${index + 1}`} placeholder="Nome da opção" maxLength={60} value={option.name}
                onChange={(event) => setOptions(options.map((item, position) => (position === index ? { ...item, name: event.target.value } : item)))} />
              <div style={{ width: 120 }}>
                <MoneyInput label={`Preço extra da opção ${index + 1}`} cents={option.priceCents}
                  onChange={(priceCents) => setOptions(options.map((item, position) => (position === index ? { ...item, priceCents } : item)))} />
              </div>
              <label className="switch" title="Disponível">
                <input type="checkbox" aria-label={`Opção ${index + 1} disponível`} checked={option.available}
                  onChange={(event) => setOptions(options.map((item, position) => (position === index ? { ...item, available: event.target.checked } : item)))} />
              </label>
              <button type="button" className="icon-btn" style={{ width: 36, height: 36, background: "transparent" }} aria-label={`Remover opção ${index + 1}`} disabled={options.length === 1}
                onClick={() => setOptions(options.filter((_, position) => position !== index))}><CloseIcon size={16} /></button>
            </div>
          ))}
          <span className="hint">Preço extra em branco = sem custo. O interruptor marca se a opção está disponível.</span>
          <button type="button" className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setOptions([...options, { name: "", priceCents: 0, available: true }])}>Mais uma opção</button>
        </div>
        {feedback}
        <button className="btn btn-dark btn-lg" disabled={busy}>{busy ? "Salvando…" : "Salvar grupo"}</button>
        {group && <button type="button" className="btn btn-sm btn-ghost" style={{ color: "var(--danger)" }} onClick={remove}>Apagar grupo</button>}
      </form>
    </div>
  );
}
