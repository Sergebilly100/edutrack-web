import { z } from "zod"
import { PHONE_CI_REGEX } from "@/shared/utils/phone"

export type ParentAccessChannel = "sms" | "email"
/** Voie choisie pour transmettre un accès : envoi, ou remise en main propre sans notification. */
export type ParentAccessDelivery = ParentAccessChannel | "manual"

export const isUsablePhone = (phone: string) => PHONE_CI_REGEX.test(phone)
export const isUsableEmail = (email: string | null) => z.email().safeParse(email).success
