import axios, { type AxiosError } from "axios"

import { friendlyApiMessage } from "@/shared/api/friendly-error"

/** Erreur rejetée par l'intercepteur d'`apiClient` : message déjà traduit, statut, code métier, erreur axios en `cause`. */
export class ApiError extends Error {
  readonly status?: number
  readonly code?: string
  readonly cause?: unknown

  constructor(message: string, options?: { status?: number; code?: string; cause?: unknown }) {
    super(message)
    this.name = "ApiError"
    this.status = options?.status
    this.code = options?.code
    this.cause = options?.cause
  }
}

/**
 * Lecture unique des erreurs d'API.
 *
 * L'intercepteur d'`apiClient` rejette une `ApiError` (message déjà traduit, statut, code) et garde
 * l'erreur axios d'origine dans `cause`. Tester `axios.isAxiosError(error)` sur l'erreur reçue
 * échoue donc toujours : le message du serveur était perdu au profit d'un texte générique, et les
 * tests de statut (403, 404) ne se déclenchaient jamais. Ces helpers lisent les deux formes.
 */
export const axiosErrorOf = (error: unknown): AxiosError | null => {
  const original = error instanceof ApiError ? error.cause : error
  return axios.isAxiosError(original) ? original : null
}

/** Statut HTTP de la réponse d'erreur, ou undefined si le serveur n'a pas répondu. */
export const apiErrorStatus = (error: unknown): number | undefined =>
  axiosErrorOf(error)?.response?.status ?? (error instanceof ApiError ? error.status : undefined)

/**
 * Le serveur n'a rien prouvé sur la session : réseau coupé, serveur injoignable ou en erreur (5xx).
 * Seul un refus explicite (401/403) prouve qu'elle est expirée ou révoquée.
 */
export const isNetworkUnavailable = (error: unknown): boolean => {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true
  const original = axiosErrorOf(error)
  return original !== null && (!original.response || original.response.status >= 500)
}

/** Aucune réponse du tout : appareil hors ligne, ou serveur jamais atteint. */
export const hasNoServerResponse = (error: unknown): boolean => {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true
  const original = axiosErrorOf(error)
  return original !== null && !original.response
}

/** Code métier renvoyé par l'API (`{ code }`), ou null. */
export const apiErrorCode = (error: unknown): string | null => {
  if (error instanceof ApiError && error.code) return error.code
  const code = (axiosErrorOf(error)?.response?.data as { code?: unknown } | undefined)?.code
  return typeof code === "string" ? code : null
}

/** Erreurs du moteur JavaScript ou du navigateur : leur texte (anglais, technique) n'est jamais affiché. */
const isRuntimeError = (error: Error): boolean =>
  error instanceof TypeError || error instanceof ReferenceError || error instanceof SyntaxError
  || error instanceof RangeError || error instanceof EvalError || error instanceof URIError
  || (typeof DOMException !== "undefined" && error instanceof DOMException)
  || error.name === "ZodError"

/**
 * Message à afficher à l'utilisateur pour une erreur quelconque :
 * - erreur d'API : message du serveur s'il est rédigé en français, sinon phrase adaptée au statut ;
 * - erreur levée volontairement par l'application (`new Error("…")`) : son message ;
 * - erreur technique (TypeError « crypto.randomUUID is not a function », DOMException…) : `fallback`.
 */
export function userMessageOf(error: unknown, fallback: string): string
export function userMessageOf(error: unknown, fallback?: undefined): string | undefined
export function userMessageOf(error: unknown, fallback?: string): string | undefined {
  if (error instanceof ApiError) return error.message
  const axiosError = axiosErrorOf(error)
  if (axiosError) {
    const data = axiosError.response?.data as { error?: unknown; message?: unknown } | undefined
    const server = typeof data?.error === "string" ? data.error : typeof data?.message === "string" ? data.message : undefined
    return friendlyApiMessage(server, axiosError.message, axiosError.response?.status)
  }
  if (error instanceof Error && !isRuntimeError(error) && error.message.trim()) return error.message
  return fallback
}
