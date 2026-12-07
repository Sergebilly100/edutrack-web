import { CircleAlert, CircleCheck } from "lucide-react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"
import type { FinancialStatus } from "@/modules/finance/finance.api"
import { computeAge, formatFullDate, percent } from "@/modules/students/profile/profile.helpers"
import { ToneBadge } from "@/modules/students/profile/components/profile-shared"
import { formatFcfa } from "@/shared/utils/formatting"
import { IdentityValue } from "@/shared/components/IdentityFields"
import { SEX_LABELS, formatNationality } from "@/shared/lib/identity"
import { formatInitials, formatPersonName } from "@/shared/utils/person-name"
import { StatusPill, type StatusTone } from "@/shared/components/StatusPill"
import type { StudentDetail } from "@/modules/students/students.api"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { formatIvorianPhone, phoneHref } from "@/shared/utils/phone"

type HeaderStudent = Pick<
  StudentDetail,
  "firstName" | "lastName" | "matricule" | "birthDate" | "sex" | "nationality" | "birthPlace" | "isActive"
  | "parentName" | "parentPhone" | "parentEmail"
>

export type StudentProfileHeaderProps = {
  student: HeaderStudent
  className: string | null
  yearLabel: string | null | undefined
  /** Redoublant : undefined = champ masqué (archive d'une année qui n'est pas la dernière confirmée). */
  isRepeating?: boolean | null
  /** Montants de l'année : undefined tant que non chargés ou non autorisés → bandeau financier masqué. */
  finance?: Pick<FinancialStatus, "totalDue" | "confirmedPaid" | "remainingDue" | "standing">
  financeLoading?: boolean
  lastPaymentDate?: string | null
}

function IdentityItem({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm font-semibold">{children}</dd>
    </div>
  )
}

export function FinanceBanner({ finance, lastPaymentDate, yearLabel }: {
  finance: NonNullable<StudentProfileHeaderProps["finance"]>
  lastPaymentDate?: string | null
  yearLabel?: string | null
}) {
  const studentLabels = useStudentLabels()
  const late = finance.standing === "late"
  const ratio = percent(finance.confirmedPaid, finance.totalDue)
  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]" aria-label={`Situation financière de l’${studentLabels.singularLower}`} data-tour="student-detail-finance">
      <div className={cn("flex items-center gap-3 rounded-lg border p-4 sm:p-5", late ? "border-amber-300 bg-amber-50 text-amber-950 dark:bg-amber-950/40 dark:text-amber-100" : "border-green-300 bg-green-50 text-green-950 dark:bg-green-950/40 dark:text-green-100")}>
        <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", late ? "bg-amber-100 text-amber-900" : "bg-green-100 text-green-900")}>
          {late ? <CircleAlert className="h-5 w-5" aria-hidden="true" /> : <CircleCheck className="h-5 w-5" aria-hidden="true" />}
        </span>
        <div>
          <p className="text-sm">Situation financière{yearLabel ? ` · ${yearLabel}` : ""}</p>
          <p className="text-lg font-semibold">{late ? "Échéances en retard" : "Échéances à jour"}</p>
          <p className="text-sm">{late ? "Une régularisation est attendue." : "Aucune échéance en attente de règlement."}</p>
        </div>
      </div>
      <div className="rounded-lg border bg-card p-4 sm:p-5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm">Payé {formatFcfa(finance.confirmedPaid)} sur {formatFcfa(finance.totalDue)}</p>
          <p className="text-sm font-semibold tabular-nums">{ratio} %</p>
        </div>
        <Progress value={ratio} className="mt-2 h-2.5" aria-label={`Scolarité payée à ${ratio} %`} />
        <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2">
          <div>
            <dt className="text-sm text-muted-foreground">Reste sur l’année</dt>
            <dd className="text-lg font-semibold tabular-nums">{formatFcfa(finance.remainingDue)}</dd>
          </div>
          {lastPaymentDate ? (
            <div>
              <dt className="text-sm text-muted-foreground">Dernier paiement</dt>
              <dd className="text-lg font-semibold">{formatFullDate(lastPaymentDate)}</dd>
            </div>
          ) : null}
        </dl>
      </div>
    </div>
  )
}

export function StudentProfileHeader({ student, className, yearLabel, isRepeating, finance, financeLoading, lastPaymentDate }: StudentProfileHeaderProps) {
  const studentLabels = useStudentLabels()
  const age = computeAge(student.birthDate)
  const bornLabel = student.sex === "F" ? "née" : student.sex === "M" ? "né" : "né(e)"
  const fullName = formatPersonName({ lastName: student.lastName, firstName: student.firstName })
  const phone = student.parentPhone?.trim() || null
  const email = student.parentEmail?.trim() || null
  const meta = [
    className ?? "Classe indisponible",
    yearLabel,
    student.matricule ? `Matricule ${student.matricule}` : null,
    age !== null ? `${age} ans${student.birthDate ? ` (${bornLabel} le ${new Date(`${student.birthDate.slice(0, 10)}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" })})` : ""}` : null,
  ].filter(Boolean).join(" · ")

  return (
    <>
      <section className="rounded-lg border bg-card shadow-sm" data-tour="student-detail-profile" aria-label={`Identité de l’${studentLabels.singularLower}`}>
        <div className="grid gap-5 p-4 md:grid-cols-[minmax(0,1fr)_20rem] md:p-6">
          <div className="flex min-w-0 items-start gap-4">
            <Avatar className="h-14 w-14 sm:h-16 sm:w-16" aria-hidden="true">
              <AvatarFallback className="bg-brand-soft text-lg font-extrabold text-brand-strong">{formatInitials({ lastName: student.lastName, firstName: student.firstName })}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <div className="flex-1 items-center gap-2">
                <h2 className="text-xl font-extrabold leading-7">{fullName}</h2>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {student.matricule ? <p className="truncate text-sm text-muted-foreground">{`Matricule ${student.matricule}`}</p> : null}
                <StatusPill tone="neutral" className="bg-neutral-soft text-neutral-strong">{className ?? "Classe indisponible"}</StatusPill>
                <StatusPill tone="neutral" className="bg-neutral-soft text-neutral-strong">{yearLabel ?? "Année scolaire indisponible"}</StatusPill>
              </div>
              <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2" aria-label="Identité">
                <IdentityItem label="Date de naissance"><IdentityValue empty="—">{student.birthDate ? `${new Date(`${student.birthDate.slice(0, 10)}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" })}` : null}</IdentityValue></IdentityItem>
                <IdentityItem label="Sexe"><IdentityValue empty="—">{student.sex ? SEX_LABELS[student.sex] : null}</IdentityValue></IdentityItem>
                <IdentityItem label="Lieu de naissance"><IdentityValue empty="—">{student.birthPlace}</IdentityValue></IdentityItem>
                <IdentityItem label="Nationalité"><IdentityValue empty="—">{formatNationality(student.nationality, student.sex)}</IdentityValue></IdentityItem>
                {isRepeating !== undefined ? (
                  <IdentityItem label="Redoublant"><IdentityValue empty="—">{isRepeating === null ? null : isRepeating ? "Oui" : "Non"}</IdentityValue></IdentityItem>
                ) : null}
              </dl>
            </div>
          </div>
          <div className="min-w-0 border-t pt-4 md:border-l md:border-t-0 md:pl-6 md:pt-0" aria-label="Parent principal">
            <p className="text-sm text-muted-foreground">Parent principal</p>
            <p className="mt-0.5 truncate text-sm font-semibold">{student.parentName?.trim() || "—"}</p>
            {phone ? (
              <a href={phoneHref(phone)} className="inline-flex min-h-10 items-center text-base font-semibold text-primary underline-offset-2 hover:underline">{formatIvorianPhone(phone)}</a>
            ) : <p className="text-base font-semibold">—</p>}
            {email ? <p className="truncate text-sm text-muted-foreground">{email}</p> : null}
          </div>
        </div>
      </section>
      {financeLoading ? <div className="mt-4 h-28 animate-pulse rounded-lg bg-muted" role="status" aria-label="Chargement de la situation financière" /> : null}
      {finance ? <FinanceBanner finance={finance} lastPaymentDate={lastPaymentDate} yearLabel={yearLabel} /> : null}
    </>
  )
}
