export type PixKeyType = "cpf" | "cnpj" | "phone" | "email" | "random";
export type Fulfillment = "delivery" | "pickup";
export type Payment = "pix" | "cash" | "card";
export type SoldOutMode = "dim" | "hide";

export type OrderStatus =
  | "aguardando_pagamento"
  | "confirmado"
  | "em_preparo"
  | "a_caminho"
  | "entregue"
  | "cancelado";

export interface StoreSettings {
  name: string;
  tagline: string;
  logoKey: string | null;
  coverKey: string | null;
  accent: string;
  whatsapp: string;
  address: string;
  pixKeyType: PixKeyType;
  pixKey: string;
  pixName: string;
  pixCity: string;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  payOnDeliveryCash: boolean;
  payOnDeliveryCard: boolean;
  minOrderCents: number;
  freeDeliveryAboveCents: number;
  etaText: string;
  soldOutMode: SoldOutMode;
  closedNow: boolean;
  pixAutoCancelMinutes: number;
  privacyText: string;
  timezone: string;
}

export interface OpeningRange {
  weekday: number;
  opens: string;
  closes: string;
}

export interface SpecialDay {
  day: string;
  closed: boolean;
  opens: string;
  closes: string;
  note: string;
}

export interface Category {
  id: number;
  name: string;
  position: number;
}

export interface Product {
  id: number;
  categoryId: number;
  name: string;
  description: string;
  priceCents: number;
  imageKey: string | null;
  available: boolean;
  position: number;
  optionGroupIds: number[];
}

export interface Option {
  id: number;
  name: string;
  priceCents: number;
  available: boolean;
}

export interface OptionGroup {
  id: number;
  name: string;
  minSelect: number;
  maxSelect: number;
  allowRepeat: boolean;
  options: Option[];
}

export interface DeliveryZone {
  id: number;
  name: string;
  feeCents: number;
  active: boolean;
}

export interface Menu {
  categories: Category[];
  products: Product[];
  groups: OptionGroup[];
}

export interface CartOptionInput {
  optionId: number;
  quantity: number;
}

export interface CartItemInput {
  productId: number;
  quantity: number;
  options: CartOptionInput[];
  note: string;
}

export interface CheckoutInput {
  customerName: string;
  customerPhone: string;
  fulfillment: Fulfillment;
  address: string;
  zoneId: number | null;
  payment: Payment;
  changeForCents: number | null;
  items: CartItemInput[];
}

export interface PricedLine {
  productId: number;
  name: string;
  quantity: number;
  unitPriceCents: number;
  optionsText: string;
  note: string;
  lineTotalCents: number;
}

export interface PricedOrder {
  lines: PricedLine[];
  subtotalCents: number;
  deliveryCents: number;
  totalCents: number;
  zoneName: string;
}

export interface PublicStore {
  settings: Omit<StoreSettings, "pixKey" | "pixKeyType" | "pixName" | "pixCity" | "privacyText" | "timezone" | "closedNow" | "address"> & {
    pixEnabled: boolean;
  };
  status: OpenStatus;
  hours: OpeningRange[];
  specialDays: SpecialDay[];
  menu: Menu;
  zones: DeliveryZone[];
}

export interface OpenStatus {
  open: boolean;
  label: string;
  detail?: string;
  holiday?: boolean;
}

export interface PublicOrderItem {
  name: string;
  quantity: number;
  optionsText: string;
  note: string;
  lineTotalCents: number;
}

export interface PublicOrder {
  code: string;
  status: OrderStatus;
  createdAt: number;
  firstName: string;
  fulfillment: Fulfillment;
  zoneName: string;
  payment: Payment;
  items: PublicOrderItem[];
  subtotalCents: number;
  deliveryCents: number;
  totalCents: number;
  pixPayload: string | null;
  payDeadline: number | null;
  storeName: string;
  storeWhatsapp: string;
  accent: string;
  cancelReason: string;
}

export interface AdminOrder {
  id: number;
  code: string;
  createdAt: number;
  updatedAt: number;
  status: OrderStatus;
  customerName: string;
  customerPhone: string;
  fulfillment: Fulfillment;
  address: string;
  zoneName: string;
  payment: Payment;
  changeForCents: number | null;
  subtotalCents: number;
  deliveryCents: number;
  totalCents: number;
  cancelReason: string;
  paidAt: number | null;
  items: PublicOrderItem[];
}
