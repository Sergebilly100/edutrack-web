import { expect, test, type Page } from "@playwright/test"

import { loginAsTeacherUI, mockTeacherFlowApis, toDateKey } from "./helpers"

const ROOM_TOKEN = "room-qr-token-e2e"
/** Code de secours de ROOM_TOKEN, calculé par deriveRoomManualCode côté API. */
const ROOM_MANUAL_CODE = "CZSG-85WQ"

/**
 * Imite html5-qrcode : après l'ouverture, la bibliothèque rappelle le décodage à
 * chaque image (≈ 10 par seconde) tant que stop() n'a pas été appelé.
 */
const installDecodingCamera = async (page: Page) => {
  await page.addInitScript((token: string) => {
    class MockHtml5Qrcode {
      static async getCameras() {
        return [{ id: "camera-1", label: "Back camera" }]
      }

      private timer: number | null = null

      constructor(private elementId: string) {}

      async start(_config: unknown, _scan: unknown, onDecoded: (text: string) => void) {
        const container = document.getElementById(this.elementId)
        container?.appendChild(document.createElement("video"))
        this.timer = window.setInterval(() => onDecoded(token), 100)
      }

      async stop() {
        if (this.timer !== null) window.clearInterval(this.timer)
        this.timer = null
      }

      async clear() {
        return undefined
      }
    }

    ;(window as Window & { __EDUTRACK_HTML5_QRCODE__?: unknown }).__EDUTRACK_HTML5_QRCODE__ = MockHtml5Qrcode
  }, ROOM_TOKEN)
}

test.describe("Scan QR caméra du professeur", () => {
  test("début de cours : le scan confirmé ouvre la question de l'appel", async ({ page }) => {
    await installDecodingCamera(page)
    const { slot } = await mockTeacherFlowApis(page)
    await loginAsTeacherUI(page)

    await page.getByTestId(`teacher-start-course-${slot.id}`).click()
    await page.getByTestId("teacher-checkin-submit").click()
    await expect(page.getByTestId("teacher-checkin-step-2")).toBeVisible()

    await page.getByTestId("teacher-qr-open-camera").click()

    await expect(page.getByRole("button", { name: "Faire l'appel maintenant" })).toBeVisible()
    await page.getByRole("button", { name: "Faire l'appel maintenant" }).click()
    await expect(page.getByTestId("teacher-checkin-step-3")).toBeVisible()
  })

  test("début au code de secours puis fin au scan caméra : la même salle est acceptée", async ({ page }) => {
    await installDecodingCamera(page)
    const { slot } = await mockTeacherFlowApis(page)
    await page.route("**/api/v1/attendance/check-out", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: { actualMinutes: 50 } }) })
    })
    await loginAsTeacherUI(page)

    // Début : caméra indisponible, le prof tape le code imprimé sous le QR (dérivé du jeton de la salle).
    await page.getByTestId(`teacher-start-course-${slot.id}`).click()
    await page.getByTestId("teacher-checkin-submit").click()
    await page.getByTestId("teacher-qr-manual-input").fill(ROOM_MANUAL_CODE)
    await page.getByTestId("teacher-qr-manual-submit").click()
    await page.getByRole("button", { name: "Faire l'appel maintenant" }).click()

    const list = page.getByTestId("teacher-student-list")
    await expect(list).toBeVisible()
    for (const button of await list.getByRole("button", { name: "Présent" }).all()) await button.click()
    await page.getByTestId("teacher-students-submit").click()
    await expect(page.getByTestId("teacher-checkin-flow")).toHaveCount(0)

    // Fin : la caméra lit le QR, qui contient le jeton complet de la même salle.
    await page.getByTestId(`teacher-course-card-${slot.id}`).getByRole("button", { name: /terminer/i }).first().click()
    await expect(page.getByTestId("teacher-checkin-step-4")).toBeVisible()
    await page.getByTestId("teacher-qr-open-camera").click()

    await expect(page.getByTestId("teacher-finish-course-submit")).toBeVisible()
  })

  test("fin de cours : le scan confirmé mène au bouton « Terminer le cours »", async ({ page }) => {
    await installDecodingCamera(page)
    const today = toDateKey(new Date())
    const { slot } = await mockTeacherFlowApis(page, {
      attendance: [
        {
          schedule_id: "slot-e2e-today",
          status: "present",
          date: today,
          student_rollcall_done: true,
        },
      ],
    })
    await page.route("**/api/v1/attendance/check-out", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: { actualMinutes: 50 } }) })
    })
    await loginAsTeacherUI(page)

    await page.getByTestId(`teacher-course-card-${slot.id}`).getByRole("button", { name: /terminer/i }).first().click()
    await expect(page.getByTestId("teacher-checkin-step-4")).toBeVisible()

    await page.getByTestId("teacher-qr-open-camera").click()

    await expect(page.getByTestId("teacher-finish-course-submit")).toBeVisible()
    await page.getByTestId("teacher-finish-course-submit").click()
    await expect(page.getByTestId("teacher-checkin-flow")).toHaveCount(0)
  })
})
