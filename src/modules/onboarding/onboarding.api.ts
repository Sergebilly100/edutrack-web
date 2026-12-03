import { WELCOME_PATH } from "@/modules/welcome/welcome.paths"
import { apiClient as api } from "@/shared/api/client"

export type SchoolInfoPayload = {
  name: string
  address: string
  phone: string
}

export type SchoolInfoResponse = {
  id?: string
  name?: string
  address?: string
  phone?: string
  onboarding_completed?: boolean
  use_real_hours?: boolean
  geo_check_enabled?: boolean
}

export type OnboardingStatus = {
  schoolId: string
  schoolInfoComplete: boolean
  activeYear: boolean
  levels: boolean
  subjects: boolean
  rooms: boolean
  fees: boolean
  teachers: boolean
  missing: string[]
  canComplete: boolean
  /** Reprise de l’assistant : présentation déjà quittée, et dernière étape affichée. */
  introSeen?: boolean
  currentStep?: number | null
}

export const fetchSchoolInfo = () =>
  api.get<SchoolInfoResponse>("/school/info").then((response) => response.data)

/**
 * Accueil du directeur tant que la configuration n'est pas terminée : la présentation s'il ne l'a
 * pas encore quittée (avec ou sans premier mot de passe à changer), puis l'assistant.
 */
export const resolveDirectorHomeRoute = async (): Promise<"/dashboard" | "/onboarding" | typeof WELCOME_PATH> => {
  try {
    const school = await fetchSchoolInfo()
    if (school.onboarding_completed === true) return "/dashboard"
    const status = await fetchOnboardingStatus()
    return status.introSeen ? "/onboarding" : WELCOME_PATH
  } catch {
    return "/onboarding"
  }
}

export const patchSchoolInfo = (payload: SchoolInfoPayload) =>
  api.patch<SchoolInfoResponse>("/school/info", payload).then((response) => response.data)

export const fetchOnboardingStatus = () =>
  api.get<OnboardingStatus>("/school/onboarding-status").then((response) => response.data)

export const saveOnboardingProgress = (progress: { introSeen?: true; currentStep?: number }) =>
  api.patch("/school/onboarding-progress", progress).then(() => undefined)

export const completeOnboarding = () =>
  api.patch<SchoolInfoResponse>("/school/onboarding-complete").then((response) => response.data)
