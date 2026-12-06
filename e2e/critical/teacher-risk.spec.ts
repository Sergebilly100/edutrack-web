import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import { returningUser } from "../ui-helpers"

test("C13 : configure les retards et ouvre leur motif depuis le dashboard sur Android", async ({ page }) => {
  await returningUser(page)
  await page.goto("/login")
  await page.getByLabel("Identifiant", { exact: true }).fill("2250701234567")
  await page.getByLabel("Mot de passe", { exact: true }).fill("director2024")
  await page.getByRole("button", { name: "Se connecter" }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  // La tolérance de retard ne se règle plus dans la règle de risque mais dans Paramètres › Général
  // (« Retard des enseignants ») ; à 0 minute, le pointage du jour compte comme retard.
  await page.goto("/settings?tab=general")
  const tolerance = page.getByLabel("Tolérance de retard (minutes)")
  await expect(tolerance).not.toHaveValue("")
  if (await tolerance.inputValue() !== "0") {
    await tolerance.fill("0")
    const toleranceSaved = page.waitForResponse((response) => response.url().endsWith("/permissions/config/school") && response.request().method() === "PATCH")
    await page.locator("[data-tour='settings-teacher-late-tolerance']").getByRole("button", { name: "Enregistrer" }).click()
    expect((await toleranceSaved).status()).toBe(200)
    await expect(page.getByText("Tolérance de retard enregistrée", { exact: true })).toBeVisible()
  }
  await page.getByRole("tab", { name: "Risques", exact: true }).click()
  const rule = page.getByRole("form", { name: "Retards professeur", exact: true })
  await expect(rule.getByLabel("Nombre de retards")).toHaveValue("")
  await rule.getByLabel("Nombre de retards").fill("1")
  await rule.getByRole("checkbox").check()
  const savedResponse = page.waitForResponse((response) => response.url().endsWith("/risk/rules/teacher/lateness") && response.request().method() === "PUT")
  await rule.getByRole("button", { name: "Enregistrer : Retards professeur", exact: true }).click()
  const saved = await savedResponse
  expect(saved.status()).toBe(200)
  await expect(page.getByText("Règle de risque enregistrée", { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  // Le parcours utilise l'API réelle et le même job que la production, sur le tenant QA jetable.
  const headers = await saved.request().allHeaders()
  const token = headers.authorization?.replace(/^Bearer /, "")
  const claims = token ? JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString()) as { schemaName?: string } : {}
  const schema = headers["x-tenant-schema"] ?? claims.schemaName
  expect(schema).toMatch(/^school_test_/)
  // Audit T12 (C5) : créneau du professeur QA réellement tenu aujourd'hui (mêmes conditions que l'API,
  // F-T7-05) ; les specs précédentes de la passe ajoutent ou remplacent des créneaux.
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "--eval", `
    import { withTenantSchema } from './src/shared/database/db.ts';
    import { buildAttendanceService } from './src/modules/attendance/attendance.service.ts';
    import { buildRiskService } from './src/modules/risk/risk.service.ts';
    import { runDashboardActionsForSchema } from './src/modules/dashboard-actions/dashboard-actions.worker.ts';
    import { sql } from 'drizzle-orm';
    const schema = process.env.E2E_SCHEMA_NAME;
    if (!schema?.startsWith('school_test_')) throw new Error('Disposable schema required');
    await withTenantSchema(schema, async (db) => {
      const { rows } = await db.execute(sql\`SELECT s.id, t.user_id FROM schedules s INNER JOIN teachers t ON t.id=s.teacher_id INNER JOIN schedule_periods sp ON sp.id=s.schedule_period_id WHERE t.username='qa.teacher' AND s.is_active AND sp.is_active AND CURRENT_DATE BETWEEN sp.valid_from AND sp.valid_to AND (s.start_date IS NULL OR s.start_date <= CURRENT_DATE) AND (s.end_date IS NULL OR s.end_date > CURRENT_DATE) AND NOT EXISTS (SELECT 1 FROM schedule_exceptions se WHERE se.schedule_id=s.id AND se.exception_date=CURRENT_DATE) ORDER BY s.created_at ASC, s.id LIMIT 1\`);
      if (!rows[0]) { const all = await db.execute(sql\`SELECT s.is_active, s.start_date::text, s.end_date::text, s.day_of_week, s.subject_id IS NOT NULL AS has_subject, sp.name, sp.is_active AS period_active, sp.valid_from::text, sp.valid_to::text FROM schedules s JOIN teachers t ON t.id=s.teacher_id JOIN schedule_periods sp ON sp.id=s.schedule_period_id WHERE t.username='qa.teacher'\`); throw new Error('Aucun créneau du professeur QA tenu aujourd’hui : ' + JSON.stringify(all.rows)); }
      await buildAttendanceService(db).checkIn({ scheduleId: rows[0].id }, { schemaName: schema, userId: rows[0].user_id });
      await buildRiskService(db).recalculateTeachers();
    });
    await runDashboardActionsForSchema({ schemaName: schema });
    await runDashboardActionsForSchema({ schemaName: schema });
    process.exit(0);
  `], { cwd: fileURLToPath(new URL("../../../edutrack-api", import.meta.url)), env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL_TEST, E2E_SCHEMA_NAME: schema }, stdio: "pipe" })

  const actionResponse = await page.request.get(`${process.env.E2E_API_URL}/dashboard/action-items`, { headers: { authorization: headers.authorization! } })
  expect(actionResponse.status()).toBe(200)
  expect((await actionResponse.json()).items.filter((item: { type: string }) => item.type === "teacher_at_risk")).toHaveLength(1)

  await page.goto("/dashboard")
  await page.getByRole("button", { name: "Mettre à jour les données" }).click()
  // Audit T12 (C5) : le tableau de bord détaille les professeurs par signal (« Retards répétés »).
  await page.getByRole("link", { name: /^1 Retards répétés/ }).click()
  await expect(page).toHaveURL(/\/dashboard\/risks\?tab=teachers&signal=lateness$/)
  await expect(page.getByRole("tab", { name: "Professeurs" })).toHaveAttribute("aria-selected", "true")
  const row = page.getByRole("row").filter({ hasText: "Integration Teacher" })
  await expect(row).toHaveCount(1)
  await expect(row.getByText("Retards", { exact: true })).toBeVisible()
  await expect(row.getByText("Absences", { exact: true })).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
});
