import type { CheckoutInput, DeliveryZone, Menu, PricedLine, PricedOrder, StoreSettings } from "./types";
import { formatMoney } from "./money";

export const limits = {
  maxItems: 40,
  maxQuantity: 50,
  maxNote: 140,
  maxName: 60,
  maxAddress: 160,
};

export class PricingError extends Error {}

type PricingSettings = Pick<
  StoreSettings,
  | "deliveryEnabled"
  | "pickupEnabled"
  | "payOnDeliveryCash"
  | "payOnDeliveryCard"
  | "minOrderCents"
  | "freeDeliveryAboveCents"
> & { pixEnabled: boolean };

function fail(message: string): never {
  throw new PricingError(message);
}

export function priceOrder(menu: Menu, zones: DeliveryZone[], settings: PricingSettings, input: CheckoutInput): PricedOrder {
  if (input.items.length === 0) fail("O carrinho está vazio.");
  if (input.items.length > limits.maxItems) fail("Itens demais no carrinho.");

  const products = new Map(menu.products.map((product) => [product.id, product]));
  const groups = new Map(menu.groups.map((group) => [group.id, group]));
  const lines: PricedLine[] = [];

  for (const item of input.items) {
    const product = products.get(item.productId);
    if (!product) fail("Um item do carrinho não existe mais no cardápio.");
    if (!product.available) fail(`${product.name} está esgotado.`);
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > limits.maxQuantity) {
      fail(`Quantidade inválida para ${product.name}.`);
    }
    if (item.note.length > limits.maxNote) fail("Observação longa demais.");

    const chosenByGroup = new Map<number, number>();
    const optionNames: string[] = [];
    let optionsCents = 0;
    const seen = new Set<number>();

    for (const choice of item.options) {
      if (seen.has(choice.optionId)) fail("Opção repetida no pedido.");
      seen.add(choice.optionId);
      const group = product.optionGroupIds
        .map((groupId) => groups.get(groupId))
        .find((candidate) => candidate?.options.some((option) => option.id === choice.optionId));
      if (!group) fail(`Opção inválida para ${product.name}.`);
      const option = group.options.find((candidate) => candidate.id === choice.optionId)!;
      if (!option.available) fail(`${option.name} está esgotado.`);
      if (!Number.isInteger(choice.quantity) || choice.quantity < 1) fail("Quantidade de opção inválida.");
      if (choice.quantity > 1 && !group.allowRepeat) fail(`${option.name} só pode ser escolhido uma vez.`);
      chosenByGroup.set(group.id, (chosenByGroup.get(group.id) ?? 0) + choice.quantity);
      optionsCents += option.priceCents * choice.quantity;
      optionNames.push(choice.quantity > 1 ? `${choice.quantity}× ${option.name}` : option.name);
    }

    for (const groupId of product.optionGroupIds) {
      const group = groups.get(groupId);
      if (!group) continue;
      const count = chosenByGroup.get(groupId) ?? 0;
      if (count < group.minSelect) fail(`Escolha ${group.name.toLowerCase()} em ${product.name}.`);
      if (count > group.maxSelect) fail(`Escolha no máximo ${group.maxSelect} em ${group.name.toLowerCase()}.`);
    }

    const unitPriceCents = product.priceCents + optionsCents;
    lines.push({
      productId: product.id,
      name: product.name,
      quantity: item.quantity,
      unitPriceCents,
      optionsText: optionNames.join(", "),
      note: item.note.trim(),
      lineTotalCents: unitPriceCents * item.quantity,
    });
  }

  const subtotalCents = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
  if (subtotalCents < settings.minOrderCents) fail(`O pedido mínimo é ${formatMoney(settings.minOrderCents)}.`);

  let deliveryCents = 0;
  let zoneName = "";
  if (input.fulfillment === "delivery") {
    if (!settings.deliveryEnabled) fail("A loja não está fazendo entregas.");
    if (input.address.trim().length < 5) fail("Informe o endereço de entrega.");
    const zone = zones.find((candidate) => candidate.id === input.zoneId && candidate.active);
    if (!zone) fail("Escolha um bairro atendido.");
    zoneName = zone.name;
    const free = settings.freeDeliveryAboveCents > 0 && subtotalCents >= settings.freeDeliveryAboveCents;
    deliveryCents = free ? 0 : zone.feeCents;
  } else if (!settings.pickupEnabled) {
    fail("A loja não está aceitando retirada.");
  }

  if (input.payment === "pix" && !settings.pixEnabled) fail("A loja não aceita Pix no momento.");
  if (input.payment === "cash" && !settings.payOnDeliveryCash) fail("A loja não aceita dinheiro.");
  if (input.payment === "card" && !settings.payOnDeliveryCard) fail("A loja não aceita cartão na entrega.");

  const totalCents = subtotalCents + deliveryCents;
  if (input.changeForCents !== null) {
    if (input.payment !== "cash") fail("Troco só vale para pagamento em dinheiro.");
    if (input.changeForCents < totalCents) fail("O valor para troco é menor que o total.");
  }

  return { lines, subtotalCents, deliveryCents, totalCents, zoneName };
}

export function cartLineCents(menu: Menu, productId: number, options: { optionId: number; quantity: number }[], quantity: number): number {
  const product = menu.products.find((candidate) => candidate.id === productId);
  if (!product) return 0;
  let unit = product.priceCents;
  for (const choice of options) {
    for (const group of menu.groups) {
      const option = group.options.find((candidate) => candidate.id === choice.optionId);
      if (option) unit += option.priceCents * choice.quantity;
    }
  }
  return unit * quantity;
}
