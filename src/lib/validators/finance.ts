import { z } from "zod";

export const INVOICE_STATUSES = [
  "PENDING",
  "PARTIAL",
  "PAID",
  "OVERDUE",
  "CANCELLED",
] as const;

export const PAYMENT_METHODS = [
  "CASH",
  "BANK_TRANSFER",
  "CARD",
  "UPI",
  "CHEQUE",
  "ONLINE",
] as const;

export const createFeeHeadSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(20)
    .regex(/^[A-Z0-9_-]+$/),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).optional().nullable(),
  isRecurring: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
});

export const updateFeeHeadSchema = createFeeHeadSchema.partial().extend({
  id: z.string().cuid(),
});

export const createFeeStructureSchema = z.object({
  name: z.string().trim().min(3).max(150),
  courseId: z.string().cuid(),
  academicYearId: z.string().cuid(),
  semester: z.coerce.number().int().min(1).max(16).default(1),
  dueDate: z.coerce.date(),
  lateFeePerDay: z.coerce.number().min(0).max(10000).default(0),
  items: z
    .array(
      z.object({
        feeHeadId: z.string().cuid(),
        amount: z.coerce.number().positive("Amount must be greater than 0"),
        isOptional: z.boolean().optional().default(false),
      })
    )
    .min(1, "At least one fee head item is required"),
});

export const generateBatchInvoicesSchema = z.object({
  mode: z.literal("BATCH"),
  feeStructureId: z.string().cuid(),
  dueDate: z.coerce.date().optional(),
  includeOptional: z.boolean().optional().default(false),
});

export const createSingleInvoiceSchema = z.object({
  mode: z.literal("SINGLE").optional().default("SINGLE"),
  studentId: z.string().cuid(),
  academicYearId: z.string().cuid(),
  semester: z.coerce.number().int().min(1).max(16).default(1),
  dueDate: z.coerce.date(),
  discountAmount: z.coerce.number().min(0).default(0),
  lateFeeAmount: z.coerce.number().min(0).default(0),
  notes: z.string().trim().max(400).optional().nullable(),
  items: z
    .array(
      z.object({
        feeHeadId: z.string().cuid().optional().nullable(),
        label: z.string().trim().min(2).max(120),
        amount: z.coerce.number().positive("Item amount must be positive"),
      })
    )
    .min(1, "At least one invoice line item is required"),
});

export const updateInvoiceSchema = z.object({
  discountAmount: z.coerce.number().min(0).optional(),
  lateFeeAmount: z.coerce.number().min(0).optional(),
  dueDate: z.coerce.date().optional(),
  status: z.enum(["CANCELLED"]).optional(),
  notes: z.string().trim().max(400).optional().nullable(),
});

export const recordPaymentSchema = z.object({
  invoiceId: z.string().cuid("Invoice is required"),
  amount: z.coerce.number().positive("Payment amount must be greater than zero"),
  paymentMethod: z.enum(PAYMENT_METHODS),
  transactionRef: z.string().trim().max(100).optional().nullable(),
  paymentDate: z.coerce.date().optional(),
  remarks: z.string().trim().max(300).optional().nullable(),
});
