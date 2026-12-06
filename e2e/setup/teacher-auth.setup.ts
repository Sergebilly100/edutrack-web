import { mkdir } from "node:fs/promises"
import path from "node:path"

import { expect, test, type Page } from "@playwright/test"
import { returningUser } from "../ui-helpers"

const AUTH_DIR = path.resolve(process.cwd(), "e2e/.auth")

const loginAndSaveState = async (input: {
  identifier: string
  password: string
  schemaName: string
  expectedPath: string
  storagePath: string
}, page: Page) => {
  await returningUser(page)
  await page.goto("/login")
  await page.getByLabel("Identifiant").fill(input.identifier)
  await page.getByLabel("Mot de passe").fill(input.password)
  const schemaInput = page.getByLabel("Schéma tenant")
  if (await schemaInput.count()) {
    await schemaInput.fill(input.schemaName)
  }
  await page.getByRole("button", { name: "Se connecter" }).click()
  await page.waitForURL(`**${input.expectedPath}**`)
  await expect(page).toHaveURL(new RegExp(input.expectedPath.replace("/", "\\/")))
  await page.context().storageState({ path: input.storagePath })
}

test.skip(process.env.E2E_RUN_AUTH_SETUP !== "true", "Set E2E_RUN_AUTH_SETUP=true to run real auth setup")

test("setup teacher auth state", async ({ page }) => {
  await mkdir(AUTH_DIR, { recursive: true })
  const storagePath = path.join(AUTH_DIR, "teacher.json")

  await loginAndSaveState(
    {
      identifier: process.env.E2E_TEACHER_IDENTIFIER ?? "kouadio.nguessan@sainte-marie.ci",
      password: process.env.E2E_TEACHER_PASSWORD ?? "Test1234!",
      schemaName: process.env.E2E_SCHEMA_NAME ?? "school_sainte_marie",
      expectedPath: "/attendance",
      storagePath,
    },
    page
  )
})
