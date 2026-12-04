import { apiErrorCode, axiosErrorOf } from "@/shared/api/api-error"

/** Le serveur refuse un doublon certain (`blocked`) ou demande confirmation pour un doublon probable. */
export type PaymentDuplicateError = {
  kind: "blocked" | "probable"
  /** Case en cause ; null quand seuls le montant et la date se ressemblent. */
  field: "schoolReceiptReference" | "providerReference" | null
}

export const readPaymentDuplicate = (error: unknown): PaymentDuplicateError | null => {
  const code = apiErrorCode(error)
  if (code !== "PAYMENT_REFERENCE_ALREADY_USED" && code !== "PAYMENT_POSSIBLE_DUPLICATE") return null
  const data = axiosErrorOf(error)?.response?.data as { context?: { field?: unknown } } | undefined
  const field = data?.context?.field
  return {
    kind: code === "PAYMENT_POSSIBLE_DUPLICATE" ? "probable" : "blocked",
    field: field === "schoolReceiptReference" || field === "providerReference" ? field : null,
  }
}
