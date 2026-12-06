import { describe, expect, it } from "vitest"

import { actionItemToNotification, DASHBOARD_ACTION_ROUTES } from "../dashboard-action-notifications"

const item = (type: string) => ({ id: type, type, referenceId: null, priority: "medium" as const, message: "Message.", generatedAt: "2026-11-08" })

describe("actions prioritaires : routes et titres", () => {
  it("les actions de configuration et de conduite ont une route", () => {
    for (const type of ["config_active_year", "config_document_identity", "config_fees", "config_grading_periods", "config_levels",
      "config_reminder_rules", "config_required_documents", "config_risk_rules", "config_rooms", "config_schedule",
      "config_school_info", "config_subjects", "config_teachers"]) expect(DASHBOARD_ACTION_ROUTES[type], type).toBeDefined()
    expect(DASHBOARD_ACTION_ROUTES.conduct_decision_pending.href).toBe("/academic/conduct")
  })

  it("chaque type a un titre lisible et un lien interne, jamais le titre générique", () => {
    for (const type of Object.keys(DASHBOARD_ACTION_ROUTES)) {
      const notification = actionItemToNotification(item(type))
      expect(notification.title, type).not.toBe("Action à traiter")
      expect(notification.targetHref, type).toMatch(/^\//)
      expect(notification.actionLabel, type).not.toBe("Consulter")
    }
  })

  it("les réglages ouvrent le bon onglet des paramètres", () => {
    expect(DASHBOARD_ACTION_ROUTES.config_fees.href).toBe("/settings?tab=finance")
    expect(DASHBOARD_ACTION_ROUTES.config_required_documents.href).toBe("/settings?tab=scolarite")
    expect(DASHBOARD_ACTION_ROUTES.config_reminder_rules.href).toBe("/settings?tab=relances")
    expect(DASHBOARD_ACTION_ROUTES.config_risk_rules.href).toBe("/settings?tab=risques")
    expect(DASHBOARD_ACTION_ROUTES.config_document_identity.href).toBe("/settings?tab=general")
  })

  it("QR de salle à régénérer : notification de la cloche renvoyant vers Salles & QR", () => {
    const notification = actionItemToNotification({
      ...item("room_qr_regenerate"),
      message: "Le QR de la salle Salle 101 a été scanné 2 600 fois : régénérez-le puis imprimez le nouveau code.",
    })
    expect(notification.title).toBe("QR de salle à régénérer")
    expect(notification.message).toContain("Salle 101")
    expect(notification.targetHref).toBe("/rooms")
    expect(notification.actionLabel).toBe("Régénérer le QR")
  })

  it("une alerte non écartable reste marquée comme telle ; par défaut une alerte s'écarte", () => {
    expect(actionItemToNotification({ ...item("validations_pending"), dismissible: false }).dismissible).toBe(false)
    expect(actionItemToNotification(item("teacher_absences_high")).dismissible).toBe(true)
  })
})

describe("actions prioritaires : terme de l’école", () => {
  const univ = { singular: "Étudiant", plural: "Étudiants", singularLower: "étudiant", pluralLower: "étudiants" }

  it("une école du supérieur lit « étudiant » dans le titre, le message et le bouton", () => {
    const notification = actionItemToNotification({ ...item("student_at_risk"), message: "3 élèves à risque cette semaine." }, univ)
    expect(notification.message).toBe("3 étudiants à risque cette semaine.")
    expect(notification.title).toBe("Étudiants à risque")
    expect(notification.actionLabel).toBe("Voir les étudiants à suivre")
  })

  it("sans terme fourni, le texte reste celui du serveur", () => {
    expect(actionItemToNotification({ ...item("student_at_risk"), message: "3 élèves à risque." }).message).toBe("3 élèves à risque.")
  })
})
