import { z } from "zod";

const optStr = z
  .string()
  .optional()
  .transform((v) => (v === "" ? undefined : v));
const optId = z
  .union([z.coerce.number().int().positive(), z.literal("")])
  .optional()
  .transform((v) => (v === "" || v === undefined ? null : Number(v)));

export const projectSchema = z.object({
  name: z.string().min(1, "Bắt buộc").max(300),
  shortName: optStr,
  description: optStr,
  status: z.enum(["active", "on_hold", "done", "archived"]).optional(),
  color: optStr,
});

export const personSchema = z.object({
  name: z.string().min(1, "Bắt buộc").max(200),
  kind: z.enum(["internal", "partner", "role"]).optional(),
  departmentId: optId,
  telegramChatId: optStr,
});

export const departmentSchema = z.object({
  name: z.string().min(1, "Bắt buộc").max(200),
  color: optStr,
});

export const labelSchema = z.object({
  name: z.string().min(1, "Bắt buộc").max(100),
  color: z
    .enum([
      "gray",
      "brown",
      "orange",
      "yellow",
      "green",
      "blue",
      "purple",
      "pink",
      "red",
      "indigo",
    ])
    .optional(),
});

// RHF holds the *input* shape (fields are strings, "" for empty); the resolver
// produces the transformed *output* shape on submit. Use z.input for the form
// generic so register/reset/defaultValues line up with what the inputs store.
export type ProjectForm = z.input<typeof projectSchema>;
export type PersonForm = z.input<typeof personSchema>;
export type DepartmentForm = z.input<typeof departmentSchema>;
export type LabelForm = z.input<typeof labelSchema>;
