import { TabsList, TabsTrigger } from "@/components/ui/tabs"
import { formatFcfa } from "@/shared/utils/formatting"
import type { SalaryTypeSummary } from "@/modules/salaries/salaries.helpers"

type SalaryTypeTabsListProps = {
  vacataire: SalaryTypeSummary
  permanent: SalaryTypeSummary
}

function SalaryTypeTab({ value, label, summary }: { value: string; label: string; summary: SalaryTypeSummary }) {
  return (
    <TabsTrigger value={value} className="min-h-12 gap-2 px-4" data-testid={`salaries-tab-${value}`}>
      <span>{label}</span>
      {summary.toPayCount > 0 ? (
        <>
          <span
            aria-hidden="true"
            className="inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-amber-100 px-1.5 text-xs font-semibold text-amber-900"
          >
            {summary.toPayCount}
          </span>
          <span className="sr-only">({summary.toPayCount} à payer)</span>
        </>
      ) : null}
      <span className="hidden text-xs font-normal text-muted-foreground md:inline">
        {summary.toPayCount > 0 ? `${formatFcfa(summary.remainingFcfa)} à payer` : "Tout réglé"}
      </span>
    </TabsTrigger>
  )
}

/** Même présentation que les onglets des autres écrans, avec le nombre de fiches à payer et le reste dû. */
export function SalaryTypeTabsList({ vacataire, permanent }: SalaryTypeTabsListProps) {
  return (
    <TabsList
      data-tour="salaries-type-tabs"
      className="grid h-auto w-full grid-cols-2 gap-1 rounded-xl border border-border bg-muted/50 p-1 sm:inline-grid sm:w-auto"
    >
      <SalaryTypeTab value="vacataire" label="Vacataires" summary={vacataire} />
      <SalaryTypeTab value="permanent" label="Permanents" summary={permanent} />
    </TabsList>
  )
}
