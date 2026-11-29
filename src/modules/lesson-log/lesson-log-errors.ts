import { apiErrorCode, apiErrorStatus, userMessageOf } from "@/shared/api/api-error"

/** Message d'erreur de l'API (français) ou message par défaut. */
export const errorMessageOf = (error: unknown, fallback: string): string => userMessageOf(error, fallback)

export const errorCodeOf = (error: unknown): string | null => apiErrorCode(error)

export const isForbidden = (error: unknown): boolean => apiErrorStatus(error) === 403
