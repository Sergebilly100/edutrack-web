import { useQuery } from "@tanstack/react-query"

import { listPayments } from "@/modules/finance/finance.api"
import { getStudentDossier, listStudentReportCards } from "@/modules/students/students.api"

/**
 * Requêtes partagées entre l'en-tête, le fil d'activité et les onglets : les clés sont
 * identiques partout, donc une donnée n'est chargée qu'une fois (source unique des montants).
 */
export function useYearPayments(studentId: string, schoolYearId: string | null | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["students", studentId, "year-payments", schoolYearId],
    queryFn: () => listPayments(studentId, schoolYearId ?? ""),
    enabled: enabled && Boolean(studentId) && Boolean(schoolYearId),
  })
}

export function usePublishedReportCards(studentId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["students", studentId, "published-report-cards"],
    queryFn: () => listStudentReportCards(studentId),
    enabled: enabled && Boolean(studentId),
  })
}

export function useStudentDossier(studentId: string, enabled = true) {
  return useQuery({
    queryKey: ["students", "dossier", studentId],
    queryFn: () => getStudentDossier(studentId),
    enabled: enabled && studentId.trim().length > 0,
  })
}
