import { describe, expect, it } from "vitest";
import { priceOrder, PricingError } from "../src/shared/pricing";
import type { CheckoutInput, DeliveryZone, Menu } from "../src/shared/types";

const menu: Menu = {
  categories: [{ id: 1, name: "Bolos", position: 0 }],
  products: [
    { id: 1, categoryId: 1, name: "Bolo de pote", description: "", priceCents: 1400, imageKey: null, available: true, position: 0, optionGroupIds: [1, 2] },
    { id: 2, categoryId: 1, name: "Brigadeiro", description: "", priceCents: 1100, imageKey: null, available: true, position: 1, optionGroupIds: [] },
    { id: 3, categoryId: 1, name: "Bolo de cenoura", description: "", priceCents: 1200, imageKey: null, available: false, position: 2, optionGroupIds: [] },
  ],
  groups: [
    {
      id: 1,
      name: "Sabor",
      minSelect: 1,
      maxSelect: 1,
      allowRepeat: false,
      options: [
        { id: 10, name: "Ninho", priceCents: 0, available: true },
        { id: 11, name: "Maracujá", priceCents: 0, available: false },
      ],
    },
    {
      id: 2,
      name: "Adicionais",
      minSelect: 0,
      maxSelect: 2,
      allowRepeat: true,
      options: [
        { id: 20, name: "Morango", priceCents: 300, available: true },
        { id: 21, name: "Granulado", priceCents: 150, available: true },
      ],
    },
  ],
};

const zones: DeliveryZone[] = [
  { id: 1, name: "Centro", feeCents: 500, active: true },
  { id: 2, name: "Distante", feeCents: 1500, active: false },
];

const settings = {
  deliveryEnabled: true,
  pickupEnabled: true,
  payOnDeliveryCash: true,
  payOnDeliveryCard: false,
  minOrderCents: 2000,
  freeDeliveryAboveCents: 0,
  pixEnabled: true,
};

function checkout(overrides: Partial<CheckoutInput> = {}): CheckoutInput {
  return {
    customerName: "Ana",
    customerPhone: "11987654321",
    fulfillment: "delivery",
    address: "Rua das Flores, 120",
    zoneId: 1,
    payment: "pix",
    changeForCents: null,
    items: [
      { productId: 1, quantity: 1, options: [{ optionId: 10, quantity: 1 }, { optionId: 20, quantity: 1 }], note: "" },
      { productId: 2, quantity: 1, options: [], note: "" },
    ],
    ...overrides,
  };
}

describe("priceOrder", () => {
  it("soma itens, opções e frete pelo cardápio salvo", () => {
    const order = priceOrder(menu, zones, settings, checkout());
    expect(order.subtotalCents).toBe(2800);
    expect(order.deliveryCents).toBe(500);
    expect(order.totalCents).toBe(3300);
    expect(order.lines[0].optionsText).toBe("Ninho, Morango");
    expect(order.zoneName).toBe("Centro");
  });

  it("multiplica pela quantidade", () => {
    const order = priceOrder(menu, zones, settings, checkout({ items: [{ productId: 2, quantity: 3, options: [], note: "" }] }));
    expect(order.subtotalCents).toBe(3300);
  });

  it("aceita adicional repetido quando o grupo permite", () => {
    const order = priceOrder(
      menu,
      zones,
      settings,
      checkout({ items: [{ productId: 1, quantity: 2, options: [{ optionId: 10, quantity: 1 }, { optionId: 20, quantity: 2 }], note: "" }] }),
    );
    expect(order.lines[0].unitPriceCents).toBe(2000);
    expect(order.subtotalCents).toBe(4000);
  });

  it("recusa escolha obrigatória faltando", () => {
    expect(() =>
      priceOrder(menu, zones, settings, checkout({ items: [{ productId: 1, quantity: 2, options: [], note: "" }] })),
    ).toThrow(PricingError);
  });

  it("recusa passar do máximo do grupo", () => {
    const items = [{ productId: 1, quantity: 2, options: [{ optionId: 10, quantity: 1 }, { optionId: 20, quantity: 2 }, { optionId: 21, quantity: 1 }], note: "" }];
    expect(() => priceOrder(menu, zones, settings, checkout({ items }))).toThrow(/no máximo 2/);
  });

  it("recusa produto e opção esgotados", () => {
    expect(() => priceOrder(menu, zones, settings, checkout({ items: [{ productId: 3, quantity: 2, options: [], note: "" }] }))).toThrow(/esgotado/);
    const items = [{ productId: 1, quantity: 2, options: [{ optionId: 11, quantity: 1 }], note: "" }];
    expect(() => priceOrder(menu, zones, settings, checkout({ items }))).toThrow(/esgotado/);
  });

  it("recusa opção de outro produto", () => {
    const items = [{ productId: 2, quantity: 2, options: [{ optionId: 20, quantity: 1 }], note: "" }];
    expect(() => priceOrder(menu, zones, settings, checkout({ items }))).toThrow(/Opção inválida/);
  });

  it("recusa pedido abaixo do mínimo", () => {
    expect(() => priceOrder(menu, zones, settings, checkout({ items: [{ productId: 2, quantity: 1, options: [], note: "" }] }))).toThrow(/pedido mínimo/);
  });

  it("recusa bairro inativo", () => {
    expect(() => priceOrder(menu, zones, settings, checkout({ zoneId: 2 }))).toThrow(/bairro/);
  });

  it("retirada não cobra frete", () => {
    const order = priceOrder(menu, zones, settings, checkout({ fulfillment: "pickup", zoneId: null, address: "" }));
    expect(order.deliveryCents).toBe(0);
    expect(order.totalCents).toBe(2800);
  });

  it("frete grátis acima do valor configurado", () => {
    const order = priceOrder(menu, zones, { ...settings, freeDeliveryAboveCents: 2500 }, checkout());
    expect(order.deliveryCents).toBe(0);
  });

  it("valida troco e forma de pagamento", () => {
    expect(() => priceOrder(menu, zones, settings, checkout({ payment: "card" }))).toThrow(/cartão/);
    expect(() => priceOrder(menu, zones, settings, checkout({ payment: "cash", changeForCents: 2000 }))).toThrow(/troco/);
    expect(() => priceOrder(menu, zones, settings, checkout({ payment: "pix", changeForCents: 5000 }))).toThrow(/Troco/);
    const order = priceOrder(menu, zones, settings, checkout({ payment: "cash", changeForCents: 5000 }));
    expect(order.totalCents).toBe(3300);
  });

  it("recusa Pix quando a loja não configurou a chave", () => {
    expect(() => priceOrder(menu, zones, { ...settings, pixEnabled: false }, checkout())).toThrow(/Pix/);
  });
});
