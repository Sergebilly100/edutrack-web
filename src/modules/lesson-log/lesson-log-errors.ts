import axios from "axios"

/** Message d'erreur de l'API (français, champ `error`) ou message par défaut. */
export const errorMessageOf = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error)) {
    if (!error.response) return "Vous êtes hors ligne ou le serveur ne répond pas. Réessayez."
    const message = (error.response.data as { error?: unknown } | undefined)?.error
    if (typeof message === "string" && message.trim()) return message
  }
  return fallback
}

export const errorCodeOf = (error: unknown): string | null =>
  axios.isAxiosError(error) && typeof (error.response?.data as { code?: unknown } | undefined)?.code === "string"
    ? (error.response!.data as { code: string }).code
    : null

export const isForbidden = (error: unknown): boolean => axios.isAxiosError(error) && error.response?.status === 403
