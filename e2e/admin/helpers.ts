import { expect, type APIRequestContext, type Page } from "@playwright/test"

export const ADMIN_IDENTIFIER = process.env.E2E_ADMIN_IDENTIFIER ?? "admin@edutrack.ci"
export const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "Test1234!"
export const ADMIN_SCHEMA = process.env.E2E_ADMIN_SCHEMA_NAME ?? "school_sainte_marie"
export const API_BASE_URL = process.env.E2E_API_URL ?? process.env.VITE_API_URL ?? "http://localhost:3000/api/v1"

type LoginPayload = {
  accessToken: string
}

let cachedAdminAuth: { token: string; expiresAt: number } | null = null

type CreateSchoolPayload = {
  name: string
  subdomain: string
  city: string
  teaching_type: "primaire" | "secondaire" | "superieur" | "mixte"
  address: string
  // Étape 2 de la création : plan personnalisé de l'école.
  plan_config: {
    amount_fcfa: number
    billing_cycle: "monthly" | "quarterly" | "semiannual" | "annual"
    max_teachers: number
    max_staff: number
    sms_mode: SmsMode
    commission_pct?: number
  }
  active_school_year: string
  director_name: string
  director_phone: string
  director_email?: string
}

type SmsMode = "disabled" | "free" | "subscription"

type CreateSchoolResponse = {
  tenantId: string
}

export type AdminApiAuth = {
  headers: Record<string, string>
}

export const loginAsAdminUI = async (page: Page) => {
  await page.goto("/admin/login")
  await page.getByLabel("Identifiant", { exact: true }).fill(ADMIN_IDENTIFIER)
  await page.getByLabel("Mot de passe", { exact: true }).fill(ADMIN_PASSWORD)
  await page.getByRole("button", { name: "Se connecter" }).click()
  await expect(page).toHaveURL(/\/admin$/)
}

export const createAdminApiAuth = async (request: APIRequestContext): Promise<AdminApiAuth> => {
  if (cachedAdminAuth && Date.now() < cachedAdminAuth.expiresAt) {
    return {
      headers: {
        Authorization: `Bearer ${cachedAdminAuth.token}`,
      },
    }
  }

  const loginResponse = await request.post(`${API_BASE_URL}/auth/login/admin`, {
    headers: {
      "x-tenant-schema": ADMIN_SCHEMA,
    },
    data: {
      identifier: ADMIN_IDENTIFIER,
      password: ADMIN_PASSWORD,
    },
  })

  expect(loginResponse.ok(), "Admin API login failed").toBeTruthy()
  const payload = (await loginResponse.json()) as LoginPayload
  expect(typeof payload.accessToken).toBe("string")
  expect(payload.accessToken.length).toBeGreaterThan(0)
  cachedAdminAuth = {
    token: payload.accessToken,
    expiresAt: Date.now() + 10 * 60 * 1000,
  }

  return {
    headers: {
      Authorization: `Bearer ${payload.accessToken}`,
    },
  }
}

export const createSchoolViaApi = async (
  request: APIRequestContext,
  auth: AdminApiAuth,
  smsMode: SmsMode = "free"
) => {
  const uniq = Date.now()
  const schoolName = `E2E Admin School ${uniq}`
  const currentYear = new Date().getUTCFullYear()
  const payload: CreateSchoolPayload = {
    name: schoolName,
    subdomain: `e2e-admin-${uniq}`,
    city: "Abidjan",
    address: "Rue de la recette QA",
    teaching_type: "secondaire",
    plan_config: {
      amount_fcfa: 90000,
      billing_cycle: "quarterly",
      max_teachers: 30,
      max_staff: 5,
      sms_mode: smsMode,
      ...(smsMode === "subscription" ? { commission_pct: 20 } : {}),
    },
    active_school_year: `09/${currentYear} - 06/${currentYear + 1}`,
    director_name: `Directeur E2E ${uniq}`,
    director_phone: `22507${String(uniq).slice(-8)}`,
    director_email: `directeur.${uniq}@edutrack.ci`,
  }

  const createResponse = await request.post(`${API_BASE_URL}/admin/schools`, {
    headers: auth.headers,
    data: payload,
  })

  expect(createResponse.ok(), await createResponse.text()).toBeTruthy()
  const created = (await createResponse.json()) as CreateSchoolResponse

  return {
    schoolName,
    tenantId: created.tenantId,
  }
}
