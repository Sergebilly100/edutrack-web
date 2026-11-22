import { CalendarX, CheckCircle2, CircleX, Clock, CloudOff, MapPin } from "lucide-react"

import { Badge } from "@/components/ui/badge"

import type {
  MissingEndScanSession,
  TeacherContractType,
  ValidationCriterion,
  ValidationHistoryStatus,
  ValidationKind,
} from "../validations.api"
import { getEndScanStatus } from "../validations.helpers"

const KIND_LABEL: Record<ValidationKind, string> = {
  short_hours: "Heures courtes",
  gps_suspicious: "GPS suspect",
}

export function KindBadges({ kinds }: { kinds: ValidationCriterion[] | undefined | null }) {
  // Défensif : si la donnée provient d'un cache stale ou d'une réponse API
  // mal formée, on ne casse pas le rendu - on omet juste les badges.
  if (!Array.isArray(kinds) || kinds.length === 0) return null
  const hasShortHours = kinds.includes("short_hours")
  const hasGpsSuspicious = kinds.includes("gps_suspicious")
  const hasLateSync = kinds.includes("late_sync")
  const hasOffSchedule = kinds.includes("off_schedule")
  if (!hasShortHours && !hasGpsSuspicious && !hasLateSync && !hasOffSchedule) return null
  return (
    <div className="flex flex-wrap items-center gap-1">
      {hasShortHours && (
        <Badge
          variant="outline"
          className="border-amber-200 bg-amber-50 text-amber-900"
        >
          {/* <Clock className="mr-1 h-3 w-3" /> */}
          {KIND_LABEL.short_hours}
        </Badge>
      )}
      {hasGpsSuspicious && (
        <Badge
          variant="outline"
          className="border-rose-200 bg-rose-50 text-rose-700"
        >
          <MapPin className="mr-1 h-3 w-3" />
          {KIND_LABEL.gps_suspicious}
        </Badge>
      )}
      {hasLateSync && (
        <Badge
          variant="outline"
          className="border-rose-200 bg-rose-50 text-rose-700"
        >
          <CloudOff className="mr-1 h-3 w-3" />
          Synchro tardive
        </Badge>
      )}
      {hasOffSchedule && (
        <Badge
          variant="outline"
          className="border-rose-200 bg-rose-50 text-rose-700"
        >
          <CalendarX className="mr-1 h-3 w-3" />
          Hors jour prévu
        </Badge>
      )}
    </div>
  )
}

export function HistoryStatusBadge({
  status,
  kind,
  validatedHours,
  scheduleDurationMinutes,
}: {
  status: ValidationHistoryStatus
  kind: "short_hours" | "gps_suspicious"
  validatedHours?: number | null
  scheduleDurationMinutes?: number
}) {
  if (status === "approved") {
    let label = "Présence validée"
    let color_class = "border-emerald-200 bg-emerald-50 text-emerald-700"
    if (kind === "short_hours") {
      const scheduledH = (scheduleDurationMinutes ?? 0) / 60
      const isRealHours =
        validatedHours !== null &&
        validatedHours !== undefined &&
        validatedHours < scheduledH - 0.01
      label = isRealHours ? "Heure réelle accordée" : "Heure prévue accordée"
      color_class = isRealHours ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-amber-200 bg-amber-50 text-amber-900"
    }
    return (
      <Badge
        variant="outline"
        className={color_class}
      >
        <CheckCircle2 className="mr-1 h-3 w-3" />
        {label}
      </Badge>
    )
  }
  return (
    <Badge variant="outline" className="border-red-200 bg-red-50 text-red-700">
      <CircleX className="mr-1 h-3 w-3" />
      {kind === "short_hours" ? "Cours non comptabilisé" : "Marqué absent"}
    </Badge>
  )
}

export function EndScanStatusBadge({ session }: { session: MissingEndScanSession }) {
  const status = getEndScanStatus(session)

  if (status === "pending") {
    return (
      <Badge variant="outline" className="border-sky-200 bg-sky-50 text-sky-700">
        En attente
      </Badge>
    )
  }
  if (status === "cancelled") {
    return (
      <Badge variant="outline" className="border-gray-200 bg-gray-50 text-gray-600">
        Sanction annulée
      </Badge>
    )
  }
  if (status === "warned") {
    return (
      <Badge
        variant="outline"
        className="border-amber-200 bg-amber-50 text-amber-900"
      >
        Averti
      </Badge>
    )
  }
  return (
    <Badge variant="outline" className="border-red-200 bg-red-50 text-red-700">
      Sanctionné
    </Badge>
  )
}

/**
 * Rappelle qu'un professeur permanent a un salaire fixe : décider de ses heures n'a pas
 * d'impact financier (heure réelle et assiduité seulement). Rien n'est affiché pour un vacataire.
 */
export function ContractBadge({ type }: { type: TeacherContractType }) {
  if (type !== "permanent") return null
  return (
    <Badge variant="outline" className="border-blue-200 bg-blue-50 text-blue-900" title="Salaire fixe : les heures n'ont pas d'impact financier">
      Permanent · salaire fixe
    </Badge>
  )
}
