import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { formatMoney } from "../../shared/money";
import type { OptionGroup } from "../../shared/types";
import { imageUrl } from "../api";
import { BackIcon, CartIcon } from "../ui/icons";
import { useStore } from "./StoreContext";

type Choices = Record<number, number>;

function groupRule(group: OptionGroup): string {
  if (group.minSelect === group.maxSelect) return `Escolha ${group.maxSelect}`;
  if (group.minSelect === 0) return `Até ${group.maxSelect}`;
  return `Escolha de ${group.minSelect} a ${group.maxSelect}`;
}

export function ProductPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { store, addLine } = useStore();
  const [choices, setChoices] = useState<Record<number, Choices>>({});
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);

  const product = store?.menu.products.find((candidate) => candidate.id === Number(id));
  const groups = useMemo(
    () =>
      (product?.optionGroupIds ?? [])
        .map((groupId) => store?.menu.groups.find((group) => group.id === groupId))
        .filter((group): group is OptionGroup => Boolean(group && group.options.length > 0)),
    [product, store],
  );

  if (!store) return <div className="loading">Carregando…</div>;
  if (!product || !product.available) {
    return (
      <div className="loading" style={{ flexDirection: "column", gap: 12 }}>
        <span>Este produto não está disponível.</span>
        <Link className="btn" to="/">Voltar ao cardápio</Link>
      </div>
    );
  }

  const countIn = (groupId: number) => Object.values(choices[groupId] ?? {}).reduce((sum, value) => sum + value, 0);
  const missing = groups.filter((group) => countIn(group.id) < group.minSelect);

  const setOption = (group: OptionGroup, optionId: number, value: number) => {
    setChoices((current) => {
      const groupChoices = { ...(current[group.id] ?? {}) };
      if (group.maxSelect === 1 && !group.allowRepeat) {
        return { ...current, [group.id]: value > 0 ? { [optionId]: 1 } : {} };
      }
      const others = Object.entries(groupChoices).reduce((sum, [key, count]) => (Number(key) === optionId ? sum : sum + count), 0);
      const allowed = Math.max(0, Math.min(value, group.maxSelect - others));
      if (allowed === 0) delete groupChoices[optionId];
      else groupChoices[optionId] = allowed;
      return { ...current, [group.id]: groupChoices };
    });
  };

  const options = Object.values(choices).flatMap((groupChoices) =>
    Object.entries(groupChoices).map(([optionId, count]) => ({ optionId: Number(optionId), quantity: count })),
  );
  const unitCents =
    product.priceCents +
    options.reduce((sum, choice) => {
      const option = groups.flatMap((group) => group.options).find((candidate) => candidate.id === choice.optionId);
      return sum + (option?.priceCents ?? 0) * choice.quantity;
    }, 0);

  const add = (goToCart: boolean) => {
    setTried(true);
    if (missing.length > 0) {
      document.getElementById(`grupo-${missing[0].id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    addLine({ productId: product.id, quantity, options, note: note.trim() });
    if (goToCart) navigate("/carrinho");
    else if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
    else navigate("/");
  };

  const photo = imageUrl(product.imageKey);

  return (
    <div className="sheet">
      <Link to="/" className="icon-btn sheet-back" aria-label="Voltar ao cardápio">
        <BackIcon />
      </Link>
      {photo ? (
        <div className="photo sheet-photo">
          <img src={photo} alt="" />
        </div>
      ) : (
        <div style={{ height: 76 }} />
      )}
      <div className="sheet-body">
        <h1 className="display" style={{ fontSize: 26 }}>{product.name}</h1>
        {product.description && <p className="muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.45 }}>{product.description}</p>}
        {product.priceCents > 0 && <p style={{ margin: "4px 0 0", fontWeight: 600 }}>{formatMoney(product.priceCents)}</p>}
      </div>

      {groups.map((group) => {
        const count = countIn(group.id);
        const single = group.maxSelect === 1 && !group.allowRepeat;
        const required = group.minSelect > 0;
        const satisfied = count >= group.minSelect;
        return (
          <section key={group.id} id={`grupo-${group.id}`} role="group" aria-labelledby={`titulo-grupo-${group.id}`}
            className={`option-group${required ? " is-required" : ""}${tried && !satisfied ? " is-missing" : ""}`}>
            <div className="option-head">
              <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                <span className="group-kicker">{single || required ? "Escolha" : "Adicione se quiser"}</span>
                <span className="group-title" id={`titulo-grupo-${group.id}`}>{group.name}</span>
                <span className="group-rule">{groupRule(group)}{!single && !required ? ` · ${count} de ${group.maxSelect}` : ""}</span>
              </div>
              {required ? (
                <span className={`required${satisfied ? " done" : ""}`} style={tried && !satisfied ? { background: "var(--danger)" } : undefined}>
                  {satisfied ? "Pronto" : "Obrigatório"}
                </span>
              ) : (
                <span className="optional-tag">Opcional</span>
              )}
            </div>
            {group.options.map((option) => {
              const selected = choices[group.id]?.[option.id] ?? 0;
              const priceText = option.priceCents > 0 ? `+ ${formatMoney(option.priceCents)}` : "";
              if (single) {
                return (
                  <label key={option.id} className="option-row">
                    <span style={{ display: "flex", flexDirection: "column" }}>
                      <span>{option.name}</span>
                      {priceText && <span className="muted" style={{ fontSize: 13 }}>{priceText}</span>}
                    </span>
                    <input
                      type={required ? "radio" : "checkbox"}
                      name={`grupo-${group.id}`}
                      checked={selected > 0}
                      onChange={(event) => setOption(group, option.id, event.target.checked ? 1 : 0)}
                    />
                  </label>
                );
              }
              if (!group.allowRepeat) {
                const full = count >= group.maxSelect && selected === 0;
                return (
                  <label key={option.id} className="option-row" style={full ? { opacity: 0.5 } : undefined}>
                    <span style={{ display: "flex", flexDirection: "column" }}>
                      <span>{option.name}</span>
                      {priceText && <span className="muted" style={{ fontSize: 13 }}>{priceText}</span>}
                    </span>
                    <input type="checkbox" disabled={full} checked={selected > 0} onChange={(event) => setOption(group, option.id, event.target.checked ? 1 : 0)} />
                  </label>
                );
              }
              return (
                <div key={option.id} className="option-row">
                  <span style={{ display: "flex", flexDirection: "column" }}>
                    <span>{option.name}</span>
                    {priceText && <span className="muted" style={{ fontSize: 13 }}>{priceText}</span>}
                  </span>
                  <span className="stepper">
                    {selected > 0 && (
                      <>
                        <button type="button" aria-label={`Tirar ${option.name}`} onClick={() => setOption(group, option.id, selected - 1)}>−</button>
                        <span>{selected}</span>
                      </>
                    )}
                    <button type="button" className="add" aria-label={`Pôr ${option.name}`} disabled={count >= group.maxSelect} onClick={() => setOption(group, option.id, selected + 1)}>+</button>
                  </span>
                </div>
              );
            })}
          </section>
        );
      })}

      <section className="option-group" aria-labelledby="titulo-observacao" style={{ marginBottom: 24 }}>
        <div className="option-head">
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span className="group-kicker">Algum pedido especial?</span>
            <label className="group-title" id="titulo-observacao" htmlFor="observacao">Observação</label>
          </div>
          <span className="optional-tag">Opcional</span>
        </div>
        <div className="note-body">
          <textarea id="observacao" className="textarea" maxLength={140} placeholder="Ex.: sem cebola, caprichar no recheio" value={note} onChange={(event) => setNote(event.target.value)} />
        </div>
      </section>

      <div className="bottom-bar">
        <div className="qty-box">
          <button type="button" aria-label="Diminuir quantidade" onClick={() => setQuantity((value) => Math.max(1, value - 1))}>−</button>
          <span style={{ fontWeight: 600, minWidth: 16, textAlign: "center" }} aria-live="polite">{quantity}</span>
          <button type="button" aria-label="Aumentar quantidade" onClick={() => setQuantity((value) => Math.min(50, value + 1))}>+</button>
        </div>
        <button type="button" className="cart-btn cart-btn-lg" onClick={() => add(false)} aria-label="Adicionar ao carrinho e continuar comprando">
          <CartIcon size={22} />
        </button>
        <button type="button" className="buy-btn buy-btn-lg" onClick={() => add(true)}>
          <span>{missing.length > 0 && tried ? `Escolha ${missing[0].name.toLowerCase()}` : "Comprar agora"}</span>
          <span className="buy-btn-price">{formatMoney(unitCents * quantity)}</span>
        </button>
      </div>
    </div>
  );
}
