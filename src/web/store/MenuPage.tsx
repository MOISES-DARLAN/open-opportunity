import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { formatMoney } from "../../shared/money";
import { imageUrl } from "../api";
import { CartIcon, CheckIcon, DishIcon, SearchIcon } from "../ui/icons";
import { useStore } from "./StoreContext";
import { formatDay, formatTime, toMinutes } from "../../shared/hours";

function normalize(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

const shortWeekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function dayLabel(day: string): string {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  return `${shortWeekdays[weekday]} ${formatDay(day)}`;
}

export function MenuPage() {
  const { store, error, reload, cartCount, cartTotalCents, addLine } = useStore();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [addedId, setAddedId] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const addedTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(addedTimer.current), []);
  const [activeCategory, setActiveCategory] = useState<number | null>(null);

  const sections = useMemo(() => {
    if (!store) return [];
    const term = normalize(query.trim());
    return store.menu.categories
      .map((category) => ({
        category,
        products: store.menu.products.filter(
          (product) =>
            product.categoryId === category.id &&
            (!term || normalize(`${product.name} ${product.description}`).includes(term)),
        ),
      }))
      .filter((section) => section.products.length > 0);
  }, [store, query]);

  useEffect(() => {
    if (sections.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActiveCategory(Number((visible.target as HTMLElement).dataset.category));
      },
      { rootMargin: "-80px 0px -60% 0px" },
    );
    document.querySelectorAll("[data-category]").forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [sections]);

  if (error && !store) {
    return (
      <div className="loading" role="alert">
        <div style={{ textAlign: "center", display: "flex", flexDirection: "column", gap: 12 }}>
          <span>{error}</span>
          <button className="btn" onClick={reload}>Tentar de novo</button>
        </div>
      </div>
    );
  }
  if (!store) return <div className="loading">Carregando cardápio…</div>;

  const { settings, status } = store;
  const cover = imageUrl(settings.coverKey);
  const logo = imageUrl(settings.logoKey);

  return (
    <div className="shop">
      <header className="shop-cover">{cover && <img src={cover} alt="" />}</header>
      <div className="shop-head">
        <div className="shop-logo">{logo ? <img src={logo} alt="" /> : settings.name.slice(0, 1)}</div>
        <div style={{ minWidth: 0 }}>
          <h1 className="display" style={{ fontSize: 24, lineHeight: 1.1 }}>{settings.name}</h1>
          {settings.tagline && <p className="muted" style={{ margin: "4px 0 0", fontSize: 13 }}>{settings.tagline}</p>}
          <div className="shop-meta">
            <span className={status.open ? "status-open" : "status-closed"}>
              <span className="dot" />
              {status.label}
            </span>
            {settings.etaText && settings.deliveryEnabled && <><span aria-hidden="true">·</span><span>{settings.etaText}</span></>}
            {settings.minOrderCents > 0 && <><span aria-hidden="true">·</span><span>Mín. {formatMoney(settings.minOrderCents)}</span></>}
          </div>
        </div>
      </div>

      {status.holiday ? (
        <section className="holiday-box" aria-labelledby="titulo-fechado">
          <h2 id="titulo-fechado"><span className="holiday-dot" aria-hidden="true" />{status.label}</h2>
          <p>{status.detail ? `${status.detail}. ` : ""}Você pode olhar o cardápio, mas os pedidos estão pausados.</p>
          {store.specialDays.length > 1 && (
            <ul>
              {store.specialDays.slice(0, 4).map((day) => (
                <li key={day.day}>
                  <span>{dayLabel(day.day)}</span>
                  <span>{day.closed ? "Fechado" : `${formatTime(toMinutes(day.opens))} às ${formatTime(toMinutes(day.closes))}`}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        !status.open && <div className="closed-banner">A loja está fechada agora. Você pode olhar o cardápio, mas os pedidos voltam quando abrir.</div>
      )}

      <label className="search">
        <SearchIcon size={18} />
        <span className="sr-only">Buscar no cardápio</span>
        <input type="search" placeholder="Buscar no cardápio" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>

      {sections.length > 1 && (
        <nav className="chips" aria-label="Categorias">
          {sections.map(({ category }) => (
            <a
              key={category.id}
              href={`#cat-${category.id}`}
              className={activeCategory === category.id ? "active" : undefined}
              onClick={(event) => {
                event.preventDefault();
                document.getElementById(`cat-${category.id}`)?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              {category.name}
            </a>
          ))}
        </nav>
      )}

      {sections.length === 0 && (
        <p className="muted" style={{ padding: "32px 16px", textAlign: "center" }}>
          {query ? "Nada encontrado com esse nome." : "O cardápio ainda está sendo montado."}
        </p>
      )}

      {sections.map(({ category, products }) => (
        <section key={category.id} id={`cat-${category.id}`} data-category={category.id} className="menu-section">
          <h2 className="display">{category.name}</h2>
          <div className="product-grid">
            {products.map((product) => {
              const photo = imageUrl(product.imageKey);
              const hasOptions = product.optionGroupIds.length > 0;
              const added = addedId === product.id;
              const addToCart = () => {
                if (hasOptions) {
                  navigate(`/produto/${product.id}`);
                  return;
                }
                addLine({ productId: product.id, quantity: 1, options: [], note: "" });
                setAddedId(product.id);
                setAnnouncement(`${product.name} adicionado ao carrinho.`);
                window.clearTimeout(addedTimer.current);
                addedTimer.current = window.setTimeout(() => setAddedId(null), 1600);
              };
              const buyNow = () => {
                if (hasOptions) {
                  navigate(`/produto/${product.id}`);
                  return;
                }
                addLine({ productId: product.id, quantity: 1, options: [], note: "" });
                navigate("/carrinho");
              };
              return (
                <article key={product.id} className={product.available ? "product-card" : "product-card soldout"}>
                  <div className="photo">
                    {photo ? <img src={photo} alt="" loading="lazy" /> : <span className="photo-empty"><DishIcon size={34} /></span>}
                  </div>
                  <div className="info">
                    {product.available ? (
                      <Link to={`/produto/${product.id}`} className="name stretched">{product.name}</Link>
                    ) : (
                      <span className="name">{product.name}</span>
                    )}
                    {product.description && <span className="desc">{product.description}</span>}
                    <span className="price">{hasOptions && product.priceCents === 0 ? "Monte o seu" : formatMoney(product.priceCents)}</span>
                    {product.available ? (
                      <div className="buy-row">
                        <button type="button" className={added ? "cart-btn added" : "cart-btn"} onClick={addToCart}
                          aria-label={added ? `${product.name} adicionado ao carrinho` : hasOptions ? `Adicionar ${product.name} ao carrinho: escolher opções` : `Adicionar ${product.name} ao carrinho`}>
                          {added ? <CheckIcon size={20} /> : <CartIcon size={20} />}
                        </button>
                        <button type="button" className="buy-btn" onClick={buyNow} aria-label={hasOptions ? `Comprar agora ${product.name}: escolher opções` : `Comprar agora ${product.name}`}>
                          Comprar agora
                        </button>
                      </div>
                    ) : (
                      <div className="buy-row"><span className="tag">Esgotado</span></div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}

      <span className="sr-only" role="status" aria-live="polite">{announcement}</span>

      <footer className={cartCount > 0 ? "shop-footer with-cart" : "shop-footer"}>
        <strong>{settings.name}</strong>
        <nav aria-label="Rodapé">
          <Link to="/privacidade">Privacidade</Link>
        </nav>
      </footer>

      {cartCount > 0 && (
        <div className="cart-bar">
          <Link to="/carrinho">
            <span style={{ display: "flex", alignItems: "center" }}>
              <span className="cart-count">{cartCount}</span>
              Finalizar pedido
            </span>
            <span>{formatMoney(cartTotalCents)}</span>
          </Link>
        </div>
      )}
    </div>
  );
}
