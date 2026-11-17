import { beforeEach, describe, expect, it, vi } from "vitest"

const { getMock, postMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
}))

vi.mock("@/shared/api/client", () => {
  return {
    apiClient: {
      get: getMock,
      post: postMock,
    },
  }
})

import {
  exportSubscriptionsRevenue,
  getSubscriptionsRevenueStats,
  listSubscriptionCreators,
  listSubscriptionParents,
  sendPendingParentAccess,
  resetParentSubscriptionPassword,
} from "@/modules/subscriptions/subscriptions.api"

describe("subscriptions.api", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe("exportSubscriptionsRevenue", () => {
    it("n'ajoute le visa du chef de l'établissement que si l'option est cochée", async () => {
      postMock.mockResolvedValue({ data: { jobId: 7 } })

      await expect(exportSubscriptionsRevenue({ periodFrom: "2026-09", periodTo: "2026-11" })).resolves.toEqual({ jobId: "7" })
      expect(postMock).toHaveBeenLastCalledWith("/subscriptions/revenue/export", { periodFrom: "2026-09", periodTo: "2026-11", includeChiefBox: false })

      await exportSubscriptionsRevenue({ periodFrom: "2026-09", periodTo: "2026-11", includeChiefBox: true })
      expect(postMock).toHaveBeenLastCalledWith("/subscriptions/revenue/export", { periodFrom: "2026-09", periodTo: "2026-11", includeChiefBox: true })
    })
  })

  describe("listSubscriptionParents", () => {
    it("transmet created_by quand fourni", async () => {
      getMock.mockResolvedValueOnce({ data: { data: [], pagination: {} } })

      await listSubscriptionParents({ created_by: "11111111-1111-1111-1111-111111111111" })

      expect(getMock).toHaveBeenCalledWith("/subscriptions/parents", {
        params: { page: 1, limit: 100, created_by: "11111111-1111-1111-1111-111111111111" },
      })
    })

    it("omet created_by quand absent", async () => {
      getMock.mockResolvedValueOnce({ data: { data: [], pagination: {} } })

      await listSubscriptionParents({})

      expect(getMock).toHaveBeenCalledWith("/subscriptions/parents", {
        params: { page: 1, limit: 100 },
      })
    })
  })

  describe("listSubscriptionCreators", () => {
    it("retourne la liste des créateurs depuis data.data", async () => {
      getMock.mockResolvedValueOnce({
        data: { data: [{ id: "u-1", name: "Awa" }, { id: "u-2", name: "Brou" }] },
      })

      const result = await listSubscriptionCreators()

      expect(getMock).toHaveBeenCalledWith("/subscriptions/creators")
      expect(result).toEqual([{ id: "u-1", name: "Awa" }, { id: "u-2", name: "Brou" }])
    })
  })

  it("envoie uniquement les IDs de parents sélectionnés", async () => {
    postMock.mockResolvedValueOnce({
      data: { queued: 1, items: [{ parentId: "parent-1", status: "queued" }] },
    })

    const result = await sendPendingParentAccess(["parent-1"])

    expect(postMock).toHaveBeenCalledWith("/subscriptions/parents/access/send", {
      parent_ids: ["parent-1"],
    })
    expect(result.queued).toBe(1)
  })

  it("transmet les canaux choisis pour une seule rotation", async () => {
    postMock.mockResolvedValueOnce({ data: { new_temp_password: "SAFE234567", channels: [] } })
    const result = await resetParentSubscriptionPassword("parent-1", ["sms", "email"])
    expect(postMock).toHaveBeenCalledWith(
      "/subscriptions/parents/parent-1/reset-password",
      { channels: ["sms", "email"], manual_only: false },
      { signal: undefined }
    )
    expect(result.new_temp_password).toBe("SAFE234567")
  })

  it("transmet la remise physique sans canal de notification", async () => {
    postMock.mockResolvedValueOnce({ data: { new_temp_password: "SAFE234567", channels: [] } })
    await resetParentSubscriptionPassword("parent-1", [], true)
    expect(postMock).toHaveBeenCalledWith(
      "/subscriptions/parents/parent-1/reset-password",
      { channels: [], manual_only: true },
      { signal: undefined }
    )
  })

  it("requests revenue stats for the selected month and normalizes missing fields", async () => {
    getMock.mockResolvedValueOnce({
      data: {
        subscriptions_active_count: "8",
        subscriptions_new_this_month: "2",
        total_collected_fcfa: "120000",
        commission_due_fcfa: "18000",
        commission_paid_fcfa: "5000",
        commission_remaining_fcfa: "13000",
        commission_pct: "15",
        isReverseOverdue: true,
        overdueMonths: [{ month: "2026-04", amount: "50000", dueDate: "2026-04-15", daysPastDue: "26" }],
      },
    })

    const stats = await getSubscriptionsRevenueStats("2026-05")

    expect(getMock).toHaveBeenCalledWith("/subscriptions/revenue/summary", { params: { month: "2026-05" } })
    expect(stats.collectedAmount).toBe(120000)
    expect(stats.activeSubscribers).toBe(8)
    expect(stats.newSubscribers).toBe(2)
    expect(stats.schoolGain).toBe(102000)
    expect(stats.edutrackCommission).toBe(18000)
    expect(stats.commissionPaid).toBe(5000)
    expect(stats.remainingToReverse).toBe(13000)
    expect(stats.nextReverseDate).toBeNull()
    expect(stats.overdueMonths[0]).toMatchObject({
      month: "2026-04",
      amount: 50000,
      daysPastDue: 26,
    })
  })
})
