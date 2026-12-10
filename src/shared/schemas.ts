import { z } from "zod";
import { limits } from "./pricing";

const id = z.number().int().positive();
const cents = z.number().int().min(0).max(10_000_000);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const imageKey = z.string().regex(/^[a-z0-9]{24}\.(webp|jpg|png)$/).nullable();

export const checkoutSchema = z.object({
  customerName: z.string().trim().min(2).max(limits.maxName),
  customerPhone: z.string().trim().min(8).max(20),
  fulfillment: z.enum(["delivery", "pickup"]),
  address: z.string().trim().max(limits.maxAddress),
  zoneId: id.nullable(),
  payment: z.enum(["pix", "cash", "card"]),
  changeForCents: cents.nullable(),
  items: z
    .array(
      z.object({
        productId: id,
        quantity: z.number().int().min(1).max(limits.maxQuantity),
        options: z.array(z.object({ optionId: id, quantity: z.number().int().min(1).max(20) })).max(40),
        note: z.string().max(limits.maxNote),
      }),
    )
    .min(1)
    .max(limits.maxItems),
  website: z.string().max(0).optional(),
});

export const settingsSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    tagline: z.string().trim().max(120),
    logoKey: imageKey,
    coverKey: imageKey,
    accent: color,
    whatsapp: z.string().trim().max(20),
    address: z.string().trim().max(160),
    pixKeyType: z.enum(["cpf", "cnpj", "phone", "email", "random"]),
    pixKey: z.string().trim().max(77),
    pixName: z.string().trim().max(60),
    pixCity: z.string().trim().max(40),
    deliveryEnabled: z.boolean(),
    pickupEnabled: z.boolean(),
    payOnDeliveryCash: z.boolean(),
    payOnDeliveryCard: z.boolean(),
    minOrderCents: cents,
    freeDeliveryAboveCents: cents,
    etaText: z.string().trim().max(40),
    soldOutMode: z.enum(["dim", "hide"]),
    closedNow: z.boolean(),
    pixAutoCancelMinutes: z.union([z.literal(0), z.literal(60), z.literal(120), z.literal(360)]),
    privacyText: z.string().max(6000),
    timezone: z.string().max(60),
  })
  .partial();

export const passwordSchema = z.string().min(10, "A senha precisa ter pelo menos 10 caracteres.").max(200);

export const setupSchema = z.object({
  code: z.string().min(1).max(200),
  email: z.string().trim().toLowerCase().email().max(120),
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().max(120),
  password: z.string().max(200),
  code: z.string().regex(/^\d{6}$/).optional(),
});

export const categorySchema = z.object({ name: z.string().trim().min(1).max(60) });

export const productSchema = z.object({
  categoryId: id,
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(400),
  priceCents: cents,
  imageKey,
  available: z.boolean(),
  optionGroupIds: z.array(id).max(10),
});

export const optionGroupSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    minSelect: z.number().int().min(0).max(20),
    maxSelect: z.number().int().min(1).max(20),
    allowRepeat: z.boolean(),
    options: z
      .array(
        z.object({
          id: id.optional(),
          name: z.string().trim().min(1).max(60),
          priceCents: cents,
          available: z.boolean(),
        }),
      )
      .min(1)
      .max(40),
  })
  .refine((group) => group.minSelect <= group.maxSelect, { message: "O mínimo não pode passar do máximo." });

export const zonesSchema = z.array(
  z.object({
    name: z.string().trim().min(1).max(60),
    feeCents: cents,
    active: z.boolean(),
  }),
).max(200);

export const hoursSchema = z
  .array(z.object({ weekday: z.number().int().min(0).max(6), opens: time, closes: time }))
  .max(50);

export const specialDaySchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  closed: z.boolean(),
  opens: z.string().max(5),
  closes: z.string().max(5),
  note: z.string().trim().max(40),
});

export const specialDaysSchema = z.array(specialDaySchema).max(60);

export const pushSubscriptionSchema = z.object({
  endpoint: z.string().max(1000),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
  label: z.string().trim().max(60),
});

export const importSchema = z.object({
  mode: z.enum(["somar", "trocar"]),
  rows: z
    .array(
      z.object({
        category: z.string().trim().min(1).max(60),
        name: z.string().trim().min(1).max(80),
        description: z.string().trim().max(400),
        priceCents: cents,
        available: z.boolean(),
      }),
    )
    .min(1)
    .max(500),
});

export const orderIdsSchema = z.object({ ids: z.array(id).max(500) });

export const statusChangeSchema = z.object({
  status: z.enum(["aguardando_pagamento", "confirmado", "em_preparo", "a_caminho", "entregue", "cancelado"]),
  reason: z.string().trim().max(200).optional(),
});
