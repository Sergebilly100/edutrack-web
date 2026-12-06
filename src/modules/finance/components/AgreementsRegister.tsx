import { useEffect, useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { keepPreviousWithin } from "@/shared/lib/query-placeholder"
import { Link, useSearchParams } from "react-router-dom"
import { Plus, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/use-toast"
import type { StudentItem } from "@/modules/students/students.api"
import { EmptyState } from "@/shared/components/EmptyState"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { useDebounce } from "@/shared/hooks/useDebounce"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { formatFcfa } from "@/shared/utils/formatting"
import { getStudentTuitionSchedule, grantTuitionOverride, listAgreementsRegister, replaceTuitionOverride, saveStudentTuitionSchedule, type AgreementRegisterEntry } from "../finance.api"
import { AGREEMENT_STATUS_LABELS } from "../agreement-detail.helpers"
import { AgreementActionDialog } from "./AgreementActionDialog"
import { AgreementDetailDialog } from "./AgreementDetailDialog"
import { OverridesSummary } from "./OverridesSummary"
import { NewOverrideModal, NewScheduleModal } from "./AgreementDialogs"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

type AgreementKind = "overrides" | "schedules"

const statuses = AGREEMENT_STATUS_LABELS
type AgreementFilters = { status: string; payment: string; q: string }
const NO_FILTERS: AgreementFilters = { status: "", payment: "", q: "" }
const formatDate = (value: string | null) => value ? new Intl.DateTimeFormat("fr-CI", { dateStyle: "medium" }).format(new Date(`${value.slice(0, 10)}T12:00:00`)) : "Non planifiée"

export function AgreementsRegister({ schoolYearId }: { schoolYearId: string }) {
  const studentLabels = useStudentLabels()
  const [params, setParams] = useSearchParams();
  const { hasPermission } = usePermissions();
  const kind: AgreementKind =
    params.get("kind") === "schedules" ? "schedules" : "overrides";
  const rawStatus = params.get("status");
  const status =
    rawStatus === "active" ||
    rawStatus === "withdrawn" ||
    rawStatus === "replaced" ||
    rawStatus === "reset"
      ? rawStatus
      : "all";
  const rawPayment = params.get("payment");
  const payment = rawPayment === "late" || rawPayment === "up_to_date" ? rawPayment : "all";
  const search = params.get("q") ?? "";
  // Saisie locale instantanée ; l'URL (donc la requête) n'est mise à jour qu'après 300 ms de pause.
  const [searchInput, setSearchInput] = useState(search);
  const debouncedSearch = useDebounce(searchInput.trim(), 300);
  const page = Math.max(1, Number(params.get("page")) || 1);
  const id = params.get("detail");
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [editingOverride, setEditingOverride] =
    useState<AgreementRegisterEntry | null>(null);
  const [editingSchedule, setEditingSchedule] =
    useState<AgreementRegisterEntry | null>(null);
  // Filtres propres à chaque onglet : l'URL ne porte que ceux de l'onglet affiché ; ceux de l'autre onglet sont gardés ici
  // pour être restaurés au retour (avant, `payment` et `q` restaient dans l'URL et s'appliquaient aux deux onglets).
  const filtersByKind = useRef<Record<AgreementKind, AgreementFilters>>({
    overrides: { ...NO_FILTERS },
    schedules: { ...NO_FILTERS },
  });
  const set = (next: Record<string, string>) =>
    setParams((current) => {
      Object.entries(next).forEach(([key, value]) =>
        value ? current.set(key, value) : current.delete(key),
      );
      return current;
    });
  const switchKind = (next: AgreementKind) => {
    if (next === kind) return;
    filtersByKind.current[kind] = { status: params.get("status") ?? "", payment: params.get("payment") ?? "", q: searchInput.trim() };
    const saved = filtersByKind.current[next];
    setSearchInput(saved.q);
    set({ kind: next, status: saved.status, payment: saved.payment, q: saved.q, page: "1", detail: "" });
  };
  useEffect(() => {
    if (debouncedSearch === search) return;
    setParams(
      (current) => {
        if (debouncedSearch) current.set("q", debouncedSearch);
        else current.delete("q");
        current.set("page", "1");
        return current;
      },
      { replace: true },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);
  const query = useQuery({
    queryKey: [
      "finance",
      "agreements",
      schoolYearId,
      kind,
      status,
      payment,
      search,
      page,
    ],
    queryFn: () =>
      listAgreementsRegister({ schoolYearId, kind, status, payment, search, page }),
    enabled: Boolean(schoolYearId),
    // Filtre, recherche ou page : on garde le registre précédent (atténué). Autre type d'accord ou autre année : on recharge.
    placeholderData: keepPreviousWithin((key) => key[2] === schoolYearId && key[3] === kind),
  });
  // Vrai tant que les accords affichés sont ceux des anciens filtres : aucun accord ne s'ouvre ni ne se modifie depuis eux.
  const isRegisterSwitching = query.isPlaceholderData;
  const entries = query.data?.entries ?? [];
  const pagination = query.data?.pagination;
  return (
    <section className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div
          data-tour="finance-agreements-tabs"
          role="tablist"
          aria-label="Types d’accord"
          className="grid w-full gap-1 rounded-xl h-auto border border-border bg-muted/50 p-1 grid-cols-2 md:w-[420px]"
        >
          <Button
            role="tab"
            className="min-h-12 rounded-lg text-sm font-medium border-none"
            aria-selected={kind === "overrides"}
            variant={kind === "overrides" ? "outline" : "ghost"}
            onClick={() => switchKind("overrides")}
          >
            Remises et ajustements
          </Button>
          <Button
            role="tab"
            className="min-h-12 rounded-lg text-sm font-medium border-none"
            aria-selected={kind === "schedules"}
            variant={kind === "schedules" ? "outline" : "ghost"}
            onClick={() => switchKind("schedules")}
          >
            Échéanciers négociés
          </Button>
        </div>
        {kind === "overrides" && hasPermission("tuition.grant_discount") ? (
          <Button
            data-tour="finance-agreements-new"
            onClick={() => {
              setEditingOverride(null);
              setOverrideOpen(true);
            }}
          >
            <Plus className="mr-2 h-4 w-4" />
            Nouvel ajustement
          </Button>
        ) : null}
        {kind === "schedules" &&
        hasPermission("tuition.manage_student_schedule") ? (
          <Button
            data-tour="finance-agreements-new"
            onClick={() => {
              setEditingSchedule(null);
              setScheduleOpen(true);
            }}
          >
            <Plus className="mr-2 h-4 w-4" />
            Nouvel échéancier
          </Button>
        ) : null}
      </div>
      {kind === "overrides" ? <OverridesSummary schoolYearId={schoolYearId} /> : null}
      <div className="grid gap-3 rounded-lg border bg-muted/20 p-4 md:grid-cols-3">
        <div className="relative">
          <Input
            className="min-h-10 pr-24"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            data-tour="finance-agreements-search"
            placeholder={`${studentLabels.singular}, matricule, classe ou niveau`}
            aria-label="Rechercher un accord"
          />
          <div className="absolute inset-y-0 right-1 flex items-center gap-1">
            {query.isFetching && !query.isLoading ? (
              <span role="status" className="text-xs text-muted-foreground">
                Recherche…
              </span>
            ) : null}
            {searchInput ? (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-10 w-10"
                aria-label="Effacer la recherche"
                onClick={() => setSearchInput("")}
              >
                <X className="h-4 w-4" />
              </Button>
            ) : null}
          </div>
        </div>
        <Select
          value={status}
          onValueChange={(value) => set({ status: value, page: "1" })}
        >
          <SelectTrigger className="min-h-10" data-tour="finance-agreements-status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les statuts</SelectItem>
            <SelectItem value="active">Actifs</SelectItem>
            {kind === "overrides" ? (
              <SelectItem value="withdrawn">Retirés</SelectItem>
            ) : (
              <>
                <SelectItem value="replaced">Remplacés</SelectItem>
                <SelectItem value="reset">Réinitialisés</SelectItem>
              </>
            )}
          </SelectContent>
        </Select>
        <Select
          value={payment}
          onValueChange={(value) => set({ payment: value === "all" ? "" : value, page: "1" })}
        >
          <SelectTrigger className="min-h-10" aria-label="Situation de paiement" data-tour="finance-agreements-payment">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les paiements</SelectItem>
            <SelectItem value="late">En retard</SelectItem>
            <SelectItem value="up_to_date">À jour</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {query.isLoading ? (
        <Skeleton className="h-72 w-full" />
      ) : query.isError ? (
        <QueryErrorState
          message="Impossible de charger le registre des accords."
          onRetry={() => void query.refetch()}
        />
      ) : entries.length ? (
        <>
          <div className={`overflow-x-auto rounded-lg border ${busyZoneClass(isRegisterSwitching)}`} aria-busy={isRegisterSwitching} data-tour="finance-agreements-table">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{studentLabels.singular}</TableHead>
                  <TableHead>
                    {kind === "overrides"
                      ? "Remise ou ajustement"
                      : "Arrangement d’échéancier"}
                  </TableHead>
                  <TableHead>Situation financière</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((entry) => (
                  <AgreementRow
                    entry={entry}
                    key={entry.id}
                    onDetail={() => { if (!isRegisterSwitching) set({ detail: entry.id }) }}
                    onEditOverride={() => {
                      if (isRegisterSwitching) return;
                      setEditingOverride(entry);
                      setOverrideOpen(true);
                    }}
                    onEditSchedule={() => {
                      if (isRegisterSwitching) return;
                      setEditingSchedule(entry);
                      setScheduleOpen(true);
                    }}
                  />
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              {pagination?.total ?? 0} accord
              {(pagination?.total ?? 0) > 1 ? "s" : ""}
            </p>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => set({ page: String(page - 1) })}
              >
                Précédent
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!pagination || page >= pagination.totalPages}
                onClick={() => set({ page: String(page + 1) })}
              >
                Suivant
              </Button>
            </div>
          </div>
        </>
      ) : (
        <EmptyState
          title="Aucun accord trouvé"
          description="Aucun ajustement ou échéancier ne correspond aux filtres sélectionnés."
        />
      )}
      <AgreementDetailDialog
        kind={kind}
        id={id}
        onClose={() => set({ detail: "" })}
        onEdit={(entry) => {
          set({ detail: "" });
          if (entry.kind === "override") {
            setEditingOverride(entry);
            setOverrideOpen(true);
          } else {
            setEditingSchedule(entry);
            setScheduleOpen(true);
          }
        }}
      />
      <NewOverrideModal
        schoolYearId={schoolYearId}
        editing={editingOverride}
        open={overrideOpen}
        onChange={(open) => {
          if (!open) setEditingOverride(null);
          setOverrideOpen(open);
        }}
      />
      <NewScheduleModal
        schoolYearId={schoolYearId}
        editing={editingSchedule}
        open={scheduleOpen}
        onChange={(open) => {
          if (!open) setEditingSchedule(null);
          setScheduleOpen(open);
        }}
      />
    </section>
  );
}

function AgreementRow({ entry, onDetail, onEditOverride, onEditSchedule }: { entry: AgreementRegisterEntry; onDetail: () => void; onEditOverride: () => void; onEditSchedule: () => void }) {
  const { hasPermission } = usePermissions(); const [actionOpen, setActionOpen] = useState(false)
  const adjustment = entry.override_total_amount > 0 ? `Montant personnalisé : ${formatFcfa(entry.override_total_amount)}` : `Remise sur frais : ${formatFcfa(entry.discount_amount)}`
  const action = entry.kind === "override" ? "withdraw" : "reset"
  const canAct = entry.status === "active" && (entry.kind === "override" ? hasPermission("tuition.grant_discount") : hasPermission("tuition.manage_student_schedule"))
  // Inscription en attente de caisse : la fiche élève n'est pas encore ouverte, et aucun statut de paiement n'existe.
  const awaitingCashier = entry.enrollment_status === "pending_cashier" || entry.enrollment_status === "pending_dossier"
  return <TableRow><TableCell>{awaitingCashier ? <p className="font-medium">{entry.student_name}</p> : <Link className="font-medium text-primary underline-offset-4 hover:underline" to={`/students/${entry.student_id}`}>{entry.student_name}</Link>}<p className="text-xs text-muted-foreground">{entry.matricule ?? "Sans matricule"} · {entry.class_name} · {entry.level_name}</p></TableCell><TableCell>{entry.kind === "override" ? <><p className="font-medium tabular-nums">{adjustment}</p><p className="text-xs text-muted-foreground">Plan : {formatFcfa(entry.plan_total_amount)} · {statuses[entry.status]} · Créée le {formatDate(entry.created_at)}</p></> : <><div className="flex flex-wrap items-center gap-2"><p className="font-medium">{entry.step_count} échéance{entry.step_count > 1 ? "s" : ""} · {formatFcfa(entry.schedule_total_amount)}</p>{entry.active_discount_amount > 0 ? <Badge variant="outline" className="border-emerald-300 bg-emerald-50 text-emerald-800">Remise</Badge> : null}</div><p className="text-xs text-muted-foreground">Prochaine : {formatDate(entry.next_due_date)} · {statuses[entry.status]}</p></>}</TableCell><TableCell><p className="tabular-nums">Encaissé : {formatFcfa(entry.total_paid)}</p><p className="text-xs text-muted-foreground">Solde : {formatFcfa(entry.remaining_due)}</p>{awaitingCashier ? <Badge variant="outline" className="mt-1 border-blue-200 bg-blue-50 text-blue-800">En attente de caisse</Badge> : <Badge variant="outline" className={entry.financial_status === "late" ? "mt-1 border-amber-200 bg-amber-50 text-amber-700" : "mt-1 border-green-200 bg-green-50 text-green-700"}>{entry.financial_status === "late" ? "En retard" : "À jour"}</Badge>}</TableCell><TableCell><div className="flex flex-wrap items-center gap-1.5 whitespace-nowrap"><Button size="sm" variant="ghost" onClick={onDetail}>Détail</Button>{canAct ? <Button size="sm" variant="outline" onClick={entry.kind === "override" ? onEditOverride : onEditSchedule}>Modifier</Button> : null}{canAct ? <Button size="sm" variant="outline" className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setActionOpen(true)}>{action === "withdraw" ? "Retirer" : "Réinitialiser"}</Button> : null}</div>{canAct ? <AgreementActionDialog agreement={entry} action={action} open={actionOpen} onOpenChange={setActionOpen} /> : null}</TableCell></TableRow>
}
