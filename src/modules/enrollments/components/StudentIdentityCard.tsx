import { Ban, CheckCircle2, Clock } from "lucide-react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Card } from "@/components/ui/card"
import { StatusPill, type StatusTone } from "@/shared/components/StatusPill"
import { getInitials } from "@/shared/utils/avatar"
import { formatPersonName } from "@/shared/utils/person-name"
import type { EnrollmentStatus } from "../enrollments.api"
import { enrollmentStatusLabel } from "../enrollments.helpers"

const statusPill: Record<EnrollmentStatus, { tone: StatusTone; icon: typeof Clock; className?: string }> = {
  pending_cashier: { tone: "warning", icon: Clock, className: "bg-warning-soft text-warning-strong dark:bg-warning-soft dark:text-warning-strong" },
  pending_dossier: { tone: "warning", icon: Clock, className: "bg-warning-soft text-warning-strong dark:bg-warning-soft dark:text-warning-strong" },
  confirmed: { tone: "success", icon: CheckCircle2, className: "bg-success-soft text-success-soft-foreground dark:bg-success-soft dark:text-success-soft-foreground" },
  blocked_unpaid: { tone: "danger", icon: Ban, className: "bg-danger-soft text-danger-strong dark:bg-danger-soft dark:text-danger-strong" },
}

const chip = "bg-neutral-soft text-neutral-strong"

export function StudentIdentityCard({ lastName, firstName, matricule, missingMatriculeLabel, className, schoolYearLabel, status }: {
  lastName: string
  firstName: string
  matricule: string | null | undefined
  /** Texte affiché sans matricule ; absent, la ligne est masquée. */
  missingMatriculeLabel?: string
  className: string | null
  schoolYearLabel: string | null
  status: EnrollmentStatus | null
}) {
  const name = formatPersonName({ lastName, firstName })
  const pill = status ? statusPill[status] : null
  const matriculeLine = matricule ? `Matricule ${matricule}` : missingMatriculeLabel
  return (
    <Card className="flex items-center gap-4 rounded-md p-5 shadow-card sm:p-6">
      <Avatar className="h-14 w-14 sm:h-16 sm:w-16" aria-hidden="true">
        <AvatarFallback className="bg-brand-soft text-lg font-extrabold text-brand-strong">{getInitials(name || "?")}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-xl font-extrabold leading-7" title={name}>{name}</h2>
        {matriculeLine ? <p className="truncate text-sm text-muted-foreground">{matriculeLine}</p> : null}
        <div className="mt-2 flex flex-wrap gap-2">
          {className ? <StatusPill tone="neutral" className={chip}>{className}</StatusPill> : null}
          {schoolYearLabel ? <StatusPill tone="neutral" className={chip}>{schoolYearLabel}</StatusPill> : null}
          {status && pill ? <StatusPill tone={pill.tone} icon={pill.icon} className={pill.className}>{enrollmentStatusLabel[status]}</StatusPill> : null}
        </div>
      </div>
    </Card>
  )
}
