import { z } from "zod"

export type ParentAccessChannel = "sms" | "email"
/** Voie choisie pour transmettre un accès : envoi, ou remise en main propre sans notification. */
export type ParentAccessDelivery = ParentAccessChannel | "manual"

export const isUsablePhone = (phone: string) => /^225\d{10}$/.test(phone)
export const isUsableEmail = (email: string | null) => z.email().safeParse(email).success
