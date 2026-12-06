import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useToast } from "@/components/ui/use-toast"
import { useSchoolPlan } from "@/shared/hooks/useSchoolPlan"
import { EmptyState } from "@/shared/components/EmptyState"
import { StatusBadge } from "@/shared/components/StatusBadge"
import {
  createEducatorAssignment, deleteEducatorAssignment, fetchConductPolicy,
  fetchEducatorAssignments, fetchEligibleEducators, listClasses, listLevels,
  listSchoolYears, updateConductPolicy, type ConductPolicyMode, type SchoolYearStatus,
} from "@/modules/academic/academic.api"
import { userMessageOf } from "@/shared/api/api-error"
import { adaptStudentWording } from "@/shared/utils/student-label"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

const modes: Array<{ value: ConductPolicyMode; label: string }> = [
  { value: "homeroom", label: "Professeur principal de chaque classe" },
  { value: "direction", label: "Direction de l’école (responsable)" },
  { value: "delegated", label: "Éducateur délégué (personnel administratif)" },
]

const modeHelp: Record<ConductPolicyMode, string> = {
  homeroom: "Le professeur principal de chaque classe arrête la note finale de conduite de ses élèves.",
  direction: "La direction de l’école est responsable : elle arrête la note finale de conduite pour toutes les classes.",
  delegated: "La direction délègue la décision à un éducateur choisi parmi les utilisateurs administratifs, pour les classes ou niveaux affectés ci-dessous. Il est prévenu par SMS et email.",
}

/** Statut affiché à côté de l’année (même vocabulaire que les filtres académiques pour « En préparation »). */
export const schoolYearStatusLabel: Record<SchoolYearStatus, string> = {
  active: "En cours",
  closed: "Archivée",
  draft: "En préparation",
}

const readOnlyNotice: Record<Exclude<SchoolYearStatus, "active">, string> = {
  closed: "Année archivée : la politique de conduite est en consultation seule.",
  draft: "Année en préparation : la politique sera modifiable quand l’année sera ouverte.",
}

function policyErrorMessage(error: unknown): string {
  const failure = error && typeof error === "object" ? error as {
    code?: string; status?: number; response?: { status?: number; data?: { code?: string } }
  } : null
  const code = failure?.code ?? failure?.response?.data?.code
  const status = failure?.status ?? failure?.response?.status
  if (code === "SCHOOL_YEAR_NOT_FOUND") return "Cette année scolaire est introuvable. Choisissez une autre année."
  if (status === 403) return "Vous n’avez pas le droit de consulter cette politique."
  if (code === "CONDUCT_MIGRATION_REQUIRED") return "La migration de conduite de cette école n’est pas appliquée. Contactez l’administrateur technique."
  return "La politique est indisponible. Vérifiez la connexion puis réessayez."
}

function apiErrorMessage(error: unknown): string | undefined {
  const data = (error as { response?: { data?: { error?: string } } } | null)?.response?.data
  if (typeof data?.error === "string") return data.error
  return userMessageOf(error)
}

function EducatorAssignments({ activeYearId }: { activeYearId: string }) {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [targetType, setTargetType] = useState<"class" | "level">("class")
  const { smsEnabled } = useSchoolPlan()
  const [targetId, setTargetId] = useState("")
  const [userId, setUserId] = useState("")
  const assignmentsQuery = useQuery({ queryKey: ["conduct", "assignments"], queryFn: fetchEducatorAssignments })
  const educatorsQuery = useQuery({ queryKey: ["conduct", "eligible-educators"], queryFn: fetchEligibleEducators })
  const classesQuery = useQuery({ queryKey: ["academic", "classes", activeYearId], queryFn: () => listClasses(activeYearId) })
  const levelsQuery = useQuery({ queryKey: ["academic", "levels"], queryFn: listLevels })
  const invalidate = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["conduct", "assignments"] }),
    queryClient.invalidateQueries({ queryKey: ["conduct", "decision-workspace"] }),
  ])
  const addAssignment = useMutation({
    mutationFn: () => createEducatorAssignment({ user_id: userId, ...(targetType === "class" ? { class_id: targetId } : { level_id: targetId }) }),
    onSuccess: async () => {
      setTargetId(""); setUserId("")
      await invalidate()
      toast({
        title: "Affectation enregistrée",
        description: smsEnabled
          ? "L’éducateur est prévenu par SMS et par email s’il en a un."
          : "L’éducateur est prévenu par email s’il en a un (SMS non inclus dans le plan de l’école).",
      })
    },
    onError: (error) => toast({ title: "Affectation impossible", description: apiErrorMessage(error), variant: "destructive" }),
  })
  const removeAssignment = useMutation({
    mutationFn: deleteEducatorAssignment,
    onSuccess: async () => { await invalidate(); toast({ title: "Affectation supprimée" }) },
    onError: (error) => toast({ title: "Suppression impossible", description: apiErrorMessage(error), variant: "destructive" }),
  })

  const targetQuery = targetType === "class" ? classesQuery : levelsQuery
  const targets = targetType === "class"
    ? (classesQuery.data?.classes ?? []).map(item => ({ id: item.id, name: item.name }))
    : (levelsQuery.data ?? []).map(item => ({ id: item.id, name: item.name }))
  const targetPlaceholder = targetQuery.isLoading ? `Chargement des ${targetType === "class" ? "classes" : "niveaux"}…`
    : targets.length === 0 ? (targetType === "class" ? "Aucune classe dans l’année en cours" : "Aucun niveau créé")
      : targetType === "class" ? "Choisir la classe" : "Choisir le niveau"
  const educators = educatorsQuery.data?.users ?? []
  const educatorPlaceholder = educatorsQuery.isLoading ? "Chargement du personnel…"
    : educators.length === 0 ? "Aucun éducateur habilité" : "Choisir l’éducateur"
  const anyError = classesQuery.isError || levelsQuery.isError || educatorsQuery.isError || assignmentsQuery.isError

  return <div className="space-y-4 border-t pt-4">
    <div>
      <h3 className="font-medium">Éducateurs délégués</h3>
      <p className="text-sm text-muted-foreground">L’éducateur est choisi parmi les utilisateurs administratifs dont le poste porte la permission « Finaliser les notes de conduite ». Les classes proposées sont celles de l’année en cours.</p>
    </div>
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="space-y-2">
        <Label htmlFor="conduct-target-type">Affecter par</Label>
        <Select value={targetType} onValueChange={value => { setTargetType(value as "class" | "level"); setTargetId("") }}>
          <SelectTrigger id="conduct-target-type" className="min-h-12" aria-label="Portée de l’affectation"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="class">Classe</SelectItem><SelectItem value="level">Niveau</SelectItem></SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="conduct-target">{targetType === "class" ? "Classe" : "Niveau"}</Label>
        <Select value={targetId} onValueChange={setTargetId} disabled={targetQuery.isLoading || targets.length === 0}>
          <SelectTrigger id="conduct-target" className="min-h-12" aria-label="Classe ou niveau"><SelectValue placeholder={targetPlaceholder} /></SelectTrigger>
          <SelectContent>{targets.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="conduct-educator">Éducateur délégué</Label>
        <Select value={userId} onValueChange={setUserId} disabled={educatorsQuery.isLoading || educators.length === 0}>
          <SelectTrigger id="conduct-educator" className="min-h-12" aria-label="Éducateur"><SelectValue placeholder={educatorPlaceholder} /></SelectTrigger>
          <SelectContent>{educators.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
    </div>
    {educatorsQuery.isSuccess && educators.length === 0 ? <p className="text-sm text-muted-foreground">Aucun utilisateur administratif n’est habilité. Créez-le dans « Utilisateurs administratifs » puis attribuez-lui un poste portant la permission « Finaliser les notes de conduite ».</p> : null}
    {classesQuery.isSuccess && targetType === "class" && targets.length === 0 ? <p className="text-sm text-muted-foreground">Créez les classes de l’année en cours dans Académique &gt; Classes, ou affectez par niveau.</p> : null}
    {anyError ? <div role="alert" className="space-y-2"><p>Affectations indisponibles. Réessayez après vérification des droits.</p><Button type="button" variant="outline" className="min-h-12" onClick={() => { void classesQuery.refetch(); void levelsQuery.refetch(); void educatorsQuery.refetch(); void assignmentsQuery.refetch() }}>Réessayer</Button></div> : null}
    <Button className="min-h-12" disabled={!targetId || !userId || addAssignment.isPending} onClick={() => addAssignment.mutate()}>{addAssignment.isPending ? "Enregistrement…" : "Affecter"}</Button>
    {assignmentsQuery.isLoading ? <p role="status">Chargement des affectations…</p>
      : (assignmentsQuery.data?.assignments.length ?? 0) === 0 ? <EmptyState title="Aucune affectation" description="Choisissez une classe ou un niveau et un éducateur délégué." />
        : <ul className="divide-y rounded-lg border">{assignmentsQuery.data?.assignments.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-3"><span className="text-sm">{item.userName} · {item.className ? `Classe ${item.className}` : `Niveau ${item.levelName ?? ""}`}</span><Button variant="outline" className="min-h-12" disabled={removeAssignment.isPending} onClick={() => removeAssignment.mutate(item.id)}>Retirer</Button></li>)}</ul>}
  </div>
}

export function ConductSettings({ canEditPolicy, canManageAssignments }: { canEditPolicy: boolean; canManageAssignments: boolean }) {
  const studentLabels = useStudentLabels()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [selectedYearId, setSelectedYearId] = useState("")
  const [mode, setMode] = useState<ConductPolicyMode | "">("")
  const [coefficient, setCoefficient] = useState("")
  const yearsQuery = useQuery({ queryKey: ["academic", "school-years"], queryFn: listSchoolYears })
  const activeYear = yearsQuery.data?.find(year => year.status === "active")
  const schoolYearId = selectedYearId || activeYear?.id || yearsQuery.data?.[0]?.id || ""
  const selectedYear = yearsQuery.data?.find(year => year.id === schoolYearId)
  const isReadOnlyYear = Boolean(selectedYear && selectedYear.status !== "active")
  const canEdit = canEditPolicy && !isReadOnlyYear
  const policyQuery = useQuery({ queryKey: ["conduct", "policy", schoolYearId], queryFn: () => fetchConductPolicy(schoolYearId), enabled: Boolean(schoolYearId) })
  const chosenMode = mode || policyQuery.data?.mode || "homeroom"
  const chosenCoefficient = coefficient || String(policyQuery.data?.coefficient ?? 1)
  const numericCoefficient = Number(chosenCoefficient.replace(",", "."))
  const savePolicy = useMutation({
    mutationFn: () => updateConductPolicy(schoolYearId, { mode: chosenMode, coefficient: numericCoefficient }),
    onSuccess: async () => {
      setMode(""); setCoefficient("")
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["conduct", "policy"] }),
        queryClient.invalidateQueries({ queryKey: ["conduct", "decision-workspace"] }),
      ])
      toast({ title: "Politique de conduite enregistrée" })
    },
    onError: (error) => toast({ title: "Politique impossible à enregistrer", description: apiErrorMessage(error), variant: "destructive" }),
  })

  return <section className="space-y-5 rounded-lg border p-4" aria-label="Conduite" data-tour="settings-conduct">
    <div><h2 className="font-semibold">Décision de conduite</h2><p className="text-sm text-muted-foreground">Le responsable décide même si des avis enseignants manquent. Seule la note finale entre dans la moyenne.</p></div>
    {yearsQuery.isLoading ? <p role="status">Chargement des années scolaires…</p> : yearsQuery.isError ? <div role="alert" className="space-y-2"><p>Années scolaires indisponibles.</p><Button type="button" variant="outline" className="min-h-12" onClick={() => void yearsQuery.refetch()}>Réessayer</Button></div> : (yearsQuery.data?.length ?? 0) === 0 ? <EmptyState title="Aucune année scolaire" description="Créez une année scolaire avant de configurer la conduite." /> : <>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_8rem_auto] lg:items-end">
        <div className="space-y-2">
          <Label htmlFor="conduct-year">Année scolaire</Label>
          <Select value={schoolYearId} onValueChange={value => { setSelectedYearId(value); setMode(""); setCoefficient("") }}>
            <SelectTrigger id="conduct-year" className="min-h-12"><SelectValue /></SelectTrigger>
            <SelectContent>{yearsQuery.data?.map(year => <SelectItem key={year.id} value={year.id}>{year.label} · {schoolYearStatusLabel[year.status]}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {policyQuery.isLoading ? <p role="status" className="lg:col-span-3">Chargement de la politique…</p> : policyQuery.isError ? <div role="alert" className="space-y-2 lg:col-span-3"><p>{policyErrorMessage(policyQuery.error)}</p><Button type="button" variant="outline" className="min-h-12" onClick={() => void policyQuery.refetch()}>Réessayer</Button></div> : <div className="contents">
          <div className="space-y-2"><Label htmlFor="conduct-mode">Responsable de la décision</Label><Select value={chosenMode} onValueChange={value => setMode(value as ConductPolicyMode)} disabled={!canEdit}><SelectTrigger id="conduct-mode" className="min-h-12"><SelectValue /></SelectTrigger><SelectContent>{modes.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-2"><Label htmlFor="conduct-coefficient">Coefficient annuel</Label><Input id="conduct-coefficient" type="number" min="0.001" max="99999.999" step="0.001" className="min-h-12" value={chosenCoefficient} onChange={event => setCoefficient(event.target.value)} disabled={!canEdit} /></div>
          {canEdit ? <Button className="min-h-12" disabled={!Number.isFinite(numericCoefficient) || numericCoefficient <= 0 || numericCoefficient > 99999.999 || savePolicy.isPending} onClick={() => savePolicy.mutate()}>{savePolicy.isPending ? "Enregistrement…" : "Enregistrer"}</Button> : null}
        </div>}
      </div>
      {selectedYear ? <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone={selectedYear.status === "active" ? "info" : "neutral"}>{schoolYearStatusLabel[selectedYear.status]}</StatusBadge>
        {selectedYear.status !== "active" ? <p className="text-sm text-muted-foreground">{readOnlyNotice[selectedYear.status]}</p> : null}
      </div> : null}
      {policyQuery.isSuccess ? <p className="text-sm text-muted-foreground">{adaptStudentWording(modeHelp[chosenMode], studentLabels)}</p> : null}
      {chosenMode === "delegated" && canManageAssignments && policyQuery.isSuccess ? (
        activeYear && !isReadOnlyYear ? <EducatorAssignments activeYearId={activeYear.id} />
          : <p className="border-t pt-4 text-sm text-muted-foreground">Les affectations d’éducateurs se gèrent sur l’année en cours.</p>
      ) : null}
    </>}
  </section>
}
