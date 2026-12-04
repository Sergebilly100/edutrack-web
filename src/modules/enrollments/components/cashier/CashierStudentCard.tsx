import { Ban, CheckCircle2, Clock } from "lucide-react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Card } from "@/components/ui/card"
import { StatusPill, type StatusTone } from "@/shared/components/StatusPill"
import { getInitials } from "@/shared/utils/avatar"
import { formatPersonName } from "@/shared/utils/person-name"
import type { EnrollmentPaymentSummary } from "../../enrollments.api"
import { enrollmentStatusLabel } from "../../enrollments.helpers"

const statusPill: Record<EnrollmentPaymentSummary["enrollment"]["status"], { tone: StatusTone; icon: typeof Clock; className?: string }> = {
  pending_cashier: { tone: "warning", icon: Clock, className: "bg-warning-soft text-warning-strong dark:bg-warning-soft dark:text-warning-strong" },
  pending_dossier: { tone: "warning", icon: Clock, className: "bg-warning-soft text-warning-strong dark:bg-warning-soft dark:text-warning-strong" },
  confirmed: { tone: "success", icon: CheckCircle2, className: "bg-success-soft text-success-soft-foreground dark:bg-success-soft dark:text-success-soft-foreground" },
  blocked_unpaid: { tone: "danger", icon: Ban, className: "bg-danger-soft text-danger-strong dark:bg-danger-soft dark:text-danger-strong" },
}

const chip = "bg-neutral-soft text-neutral-strong"

export function CashierStudentCard({ summary }: { summary: EnrollmentPaymentSummary }) {
  const { enrollment } = summary
  const name = formatPersonName({ lastName: enrollment.studentLastName, firstName: enrollment.studentFirstName })
  const status = statusPill[enrollment.status]
  return (
    <Card className="flex items-center gap-4 rounded-card p-5 shadow-card sm:p-6">
      <Avatar className="h-14 w-14 sm:h-16 sm:w-16" aria-hidden="true">
        <AvatarFallback className="bg-brand-soft text-lg font-extrabold text-brand-strong">{getInitials(name || "?")}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-xl font-extrabold leading-7" title={name}>{name}</h2>
        {summary.studentMatricule ? <p className="truncate text-sm text-muted-foreground">Matricule {summary.studentMatricule}</p> : null}
        <div className="mt-2 flex flex-wrap gap-2">
          {enrollment.className ? <StatusPill tone="neutral" className={chip}>{enrollment.className}</StatusPill> : null}
          {enrollment.schoolYearLabel ? <StatusPill tone="neutral" className={chip}>{enrollment.schoolYearLabel}</StatusPill> : null}
          <StatusPill tone={status.tone} icon={status.icon} className={status.className}>{enrollmentStatusLabel[enrollment.status]}</StatusPill>
        </div>
      </div>
    </Card>
  )
}
