import type { PeriodDateValues } from "@/shared/lib/academic-calendar"

export const dateKeys = ["startDate", "reviewStartDate", "endDate"] as const satisfies ReadonlyArray<keyof PeriodDateValues>
export const dateLabels = { startDate: "Début de période", reviewStartDate: "Début de revue (arrêt des notes)", endDate: "Fin de période" }
export const dateHelp = {
  startDate: "Premier jour couvert par la période.",
  reviewStartDate: "Ouvre la conduite et la préparation des bulletins. Les notes restent modifiables jusqu’à la validation de chaque matière.",
  endDate: "Borne finale, égale ou postérieure au début de revue (date d'arrêt des notes).",
}
