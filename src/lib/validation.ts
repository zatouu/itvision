import { z } from 'zod'

const pricingPercentageSchema = z.number().finite().min(0).max(100)

export const pricingDefaultsUpdateSchema = z.object({
  defaultExchangeRate: z.number().finite().min(1).optional(),
  defaultServiceFeeRate: pricingPercentageSchema.optional(),
  singleImportServiceFeeRate: pricingPercentageSchema.optional(),
  defaultInsuranceRate: pricingPercentageSchema.optional(),
  defaultB2BDiscountPercent: z.number().finite().min(1).max(50).optional(),
  inlandTransportCny: z.number().finite().min(0).max(200).optional(),
  marketUnitDiscountPercent: z.number().finite().min(0).max(30).optional(),
  smallLotFeeFcfa: z.number().finite().min(0).max(20_000).optional(),
  smallLotExemptionFcfa: z.number().finite().min(0).max(500_000).optional(),
  serviceFeeTiers: z.array(z.object({
    minAmount: z.number().finite().int().min(0),
    maxAmount: z.number().finite().int().min(0).optional(),
    feeRate: pricingPercentageSchema,
    label: z.string().trim().min(1).max(100),
    description: z.string().trim().max(500),
  }).strict()).min(1).max(20)
    .refine(tiers => tiers.length > 0 && tiers[0].minAmount === 0, 'Le premier palier doit commencer à 0 FCFA.')
    .refine(tiers => tiers.every((tier, index) => index === 0 || tier.minAmount > tiers[index - 1].minAmount), 'Les seuils des paliers doivent être strictement croissants.')
    .optional(),
}).strict().refine(data => Object.values(data).some(value => value !== undefined), 'Aucun réglage fourni.')

export const orderCreateSchema = z.object({
  cart: z.array(
    z.object({
      id: z.string().min(1),
      qty: z.number().int().min(1).default(1),
      name: z.string().optional(),
      variantId: z.string().max(128).optional(),
      variantIds: z.array(z.string().max(128)).max(10).optional(),
      variantLabels: z.array(z.string().max(200)).max(10).optional(),
      shipping: z.record(z.string(), z.any()).optional(),
    })
  ).min(1),
  name: z.string().min(2),
  phone: z.string().min(8),
  email: z.string().email().optional().or(z.literal('')),
  address: z.object({
    region: z.string().min(1),
    department: z.string().min(1),
    neighborhood: z.string().min(1),
    street: z.string().min(1),
    city: z.string().optional(),
    postalCode: z.string().optional(),
    country: z.string().optional(),
    additionalInfo: z.string().optional(),
    notes: z.string().optional(),
  }),
  shippingMethod: z.string().optional(),
  grainsAmount: z.number().int().min(0).optional(),
  promo: z.object({ code: z.string(), discount: z.number().min(0) }).optional(),
})

export const paymentInitSchema = z.object({
  orderId: z.string().min(1),
  provider: z.enum(['wave', 'orange_money', 'free_money', 'cash', 'wave_qr']),
  clientPhone: z.string().min(8),
  phase: z.enum(['deposit', 'balance', 'full']).optional().default('full'),
  token: z.string().optional(),
})

export const offerPaymentInitSchema = z.object({
  offerId: z.string().min(1),
  provider: z.enum(['wave', 'orange_money', 'free_money', 'cash', 'wave_qr']),
  clientPhone: z.string().min(8).optional(),
  phase: z.enum(['deposit', 'balance', 'full']).optional().default('full'),
  useEscrow: z.boolean().optional(),
})

export function validate<T>(schema: z.ZodSchema<T>, data: unknown): { success: true; data: T } | { success: false; error: string } {
  const result = schema.safeParse(data)
  if (!result.success) {
    return { success: false, error: result.error.issues.map((e: any) => `${e.path?.join('.')}: ${e.message}`).join(', ') }
  }
  return { success: true, data: result.data }
}
