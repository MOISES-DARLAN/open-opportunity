import type { Fulfillment, OrderStatus, Payment } from "./types";

export const pixLateMinutes = 20;
export const pixUnpaidReason = "Pix não pago";

export function pixLateFor(order: { status: OrderStatus; payment: Payment; createdAt: number }, now: number): number | null {
  if (order.status !== "aguardando_pagamento" || order.payment !== "pix") return null;
  const minutes = Math.floor((now - order.createdAt) / 60_000);
  return minutes >= pixLateMinutes ? minutes : null;
}

export function payDeadline(createdAt: number, autoCancelMinutes: number): number | null {
  return autoCancelMinutes > 0 ? createdAt + autoCancelMinutes * 60_000 : null;
}

export const activeStatuses: OrderStatus[] = ["aguardando_pagamento", "confirmado", "em_preparo", "a_caminho"];

export function statusLabel(status: OrderStatus, fulfillment: Fulfillment): string {
  switch (status) {
    case "aguardando_pagamento":
      return "Aguardando pagamento";
    case "confirmado":
      return "Confirmado";
    case "em_preparo":
      return "Em preparo";
    case "a_caminho":
      return fulfillment === "delivery" ? "Saiu para entrega" : "Pronto para retirar";
    case "entregue":
      return fulfillment === "delivery" ? "Entregue" : "Retirado";
    case "cancelado":
      return "Cancelado";
  }
}

export function initialStatus(payment: Payment): OrderStatus {
  return payment === "pix" ? "aguardando_pagamento" : "confirmado";
}

const nextStatus: Record<OrderStatus, OrderStatus | null> = {
  aguardando_pagamento: "confirmado",
  confirmado: "em_preparo",
  em_preparo: "a_caminho",
  a_caminho: "entregue",
  entregue: null,
  cancelado: null,
};

export function nextStatusOf(status: OrderStatus): OrderStatus | null {
  return nextStatus[status];
}

export function canMove(from: OrderStatus, to: OrderStatus): boolean {
  if (from === "entregue" || from === "cancelado") return false;
  if (to === "cancelado") return true;
  return nextStatus[from] === to;
}

export function nextActionLabel(status: OrderStatus, fulfillment: Fulfillment): string | null {
  switch (status) {
    case "aguardando_pagamento":
      return "Marcar como pago";
    case "confirmado":
      return "Começar preparo";
    case "em_preparo":
      return fulfillment === "delivery" ? "Saiu para entrega" : "Pronto para retirar";
    case "a_caminho":
      return fulfillment === "delivery" ? "Marcar entregue" : "Marcar retirado";
    default:
      return null;
  }
}

export function paymentLabel(payment: Payment): string {
  switch (payment) {
    case "pix":
      return "Pix";
    case "cash":
      return "Dinheiro na entrega";
    case "card":
      return "Cartão na entrega";
  }
}

export const statusProgress: Record<OrderStatus, number> = {
  aguardando_pagamento: 1,
  confirmado: 2,
  em_preparo: 3,
  a_caminho: 4,
  entregue: 4,
  cancelado: 0,
};
