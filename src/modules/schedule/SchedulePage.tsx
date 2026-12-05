import { MenuActionBanner } from "@/modules/dashboard/MenuActionBanner"
import { useEffect, useMemo, useState } from "react"
import { isCivilDate } from "@/shared/lib/date-validation"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { Navigate, useNavigate } from "react-router-dom"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { cn } from "@/lib/utils"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { useToast } from "@/components/ui/use-toast"
import { getTeachers } from "@/modules/teachers/teachers.api"
import { OfflineIndicator, WeekCoverageAlert } from "@/shared/components"
import { EmptyState } from "@/shared/components/EmptyState"
import {
  AddIcon,
  ImportIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DeleteIcon,
  EditIcon,
  InfoIcon,
  DayColumnsIcon,
  LayoutGridIcon,
  ListIcon,
  ScheduleIcon,
} from "@/shared/components/icons"
import { useNetworkStatus } from "@/shared/hooks/useNetworkStatus"
import {
  OfflineMutationQueuedError,
  useOfflineMutation,
} from "@/shared/hooks/useOfflineMutation"
import {
  OFFLINE_QUEUE_KEYS,
  type ScheduleDeleteFromDateOfflinePayload,
  type ScheduleUpdateOfflinePayload,
} from "@/shared/store/offline-processors"
import { useAuthStore } from "@/shared/store/auth.store"
import { PageHeader, HEADER_CONTROL_HEIGHT } from "@/shared/components/PageHeader"
import { TourGuide } from "@/shared/components/TourGuide"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { scheduleTourSteps } from "@/shared/lib/tour-steps"
import { usePermissions } from "@/shared/hooks/usePermissions"

import SlotClusterCard from "./components/SlotClusterCard"
import SlotClusterSheet from "./components/SlotClusterSheet"
import DayResourceView, { type ResourceAxis } from "./components/DayResourceView"
import WeekGrid from "./components/WeekGrid"
import { buildSubjectColorMap, getSubjectColor } from "./schedule.colors"
import { buildCellCluster, formatClusterTitle, formatMinutes, type SlotCluster } from "./schedule.layout"
import {
  createScheduleSlot,
  deleteScheduleSlotFromDate,
  fetchActiveSchedulePeriods,
  fetchNextWeekCoverage,
  fetchWeeklySchedule,
  repairScheduleSlotSubject,
  type ScheduleCreatePayload,
  type ScheduleRow,
  type SchedulePeriodSummary,
  type TimeSlotCatalogItem,
  type WeeklyScheduleData,
  updateScheduleSlot,
} from "./schedule.api"
import {
  DAYS,
  getScheduleTimeErrors,
  createOptimisticSchedule,
  defaultFormStateFromData,
  emptyFormState,
  formatWeekRange,
  fromISODate,
  getInitialViewMode,
  getMonday,
  getMondayForWeek,
  getScheduleConflictMessage,
  isPastScheduleSelection,
  isoDayOfWeek,
  occurrenceDateFromWeek,
  weekMondayAndDayFromDate,
  shiftWeekIso,
  sortSchedules,
  timeToMinutes,
  toISODate,
  toPayload,
  type SlotCreatePrefill,
  type SlotFormState,
  type ViewMode,
} from "./schedule.helpers"
import { withMatricule } from "@/shared/utils/person-name"
import { userMessageOf } from "@/shared/api/api-error"

// ─── Logique de regroupement vue liste ────────────────────────────────────────

/** Each exact interval gets its own row, even when two slots start together. */
const slotKey = (slot: { startTime: string; endTime: string }) =>
  `${slot.startTime.slice(0, 5)}-${slot.endTime.slice(0, 5)}`

const buildListStructure = (
  catalogSlots: TimeSlotCatalogItem[],
  schedules: ScheduleRow[]
): {
  rows: TimeSlotCatalogItem[]
  assign: Map<string, Map<number, ScheduleRow[]>>
} => {
  const sortedCatalog = [...catalogSlots].sort(
    (a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
      || timeToMinutes(a.endTime) - timeToMinutes(b.endTime)
  )
  const rowMap = new Map<string, TimeSlotCatalogItem>()
  for (const slot of sortedCatalog) {
    rowMap.set(slotKey(slot), slot)
  }
  for (const schedule of schedules) {
    const key = slotKey(schedule.timeSlot)
    if (!rowMap.has(key)) {
      rowMap.set(key, schedule.timeSlot)
    }
  }
  const rows = [...rowMap.values()].sort(
    (a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
      || timeToMinutes(a.endTime) - timeToMinutes(b.endTime)
  )
  const assign = new Map<string, Map<number, ScheduleRow[]>>()
  for (const schedule of schedules) {
    const rowKey = slotKey(schedule.timeSlot)
    if (!assign.has(rowKey)) {
      assign.set(rowKey, new Map())
    }
    const dayMap = assign.get(rowKey)!
    const existing = dayMap.get(schedule.dayOfWeek) ?? []
    existing.push(schedule)
    dayMap.set(schedule.dayOfWeek, existing)
  }

  return { rows, assign }
}

// ─── Composant ──────────────────────────────────────────────────────────────────

export default function SchedulePage() {
  const user = useAuthStore((state) => state.user)
  const { hasPermission } = usePermissions()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const tour = useTourGuide("schedule", !!user)

  const [teacherFilter, setTeacherFilter] = useState("all")
  const [levelFilter, setLevelFilter] = useState("all")
  const [classFilter, setClassFilter] = useState("all")
  const [mobileDay, setMobileDay] = useState("1")
  const [viewMode, setViewMode] = useState<ViewMode>(() => getInitialViewMode())

  const currentWeekMonday = useMemo(() => getMondayForWeek(0), [])
  const nextWeekMonday = useMemo(() => getMondayForWeek(1), [])
  const [selectedWeekMonday, setSelectedWeekMonday] = useState(currentWeekMonday)

  const [selectedSchedule, setSelectedSchedule] = useState<ScheduleRow | null>(null)
  const [repairSubjectId, setRepairSubjectId] = useState("")
  useEffect(() => setRepairSubjectId(""), [selectedSchedule?.id])
  const [detailOpen, setDetailOpen] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [editingSchedule, setEditingSchedule] = useState<ScheduleRow | null>(null)
  const [formState, setFormState] = useState<SlotFormState>(emptyFormState)
  const formTimeErrors = getScheduleTimeErrors(formState.startTime, formState.endTime)
  const [scopeChoiceOpen, setScopeChoiceOpen] = useState(false)
  const [editScope, setEditScope] = useState<"this" | "this_and_following" | "all" | null>(null)
  const [dayAxis, setDayAxis] = useState<ResourceAxis>("class")
  const [clusterView, setClusterView] = useState<{ title: string; slotIds: string[] } | null>(null)

  const weeklyQueryKey = useMemo(
    () => ["schedule-weekly", selectedWeekMonday] as const,
    [selectedWeekMonday]
  )

  useEffect(() => {
    if (typeof window === "undefined") return
    window.localStorage.setItem("schedule-view-mode", viewMode)
  }, [viewMode])

  // chargement du planning de la semaine sélectionnée - source de vérité pour les données affichées et éditées sur la page
  const scheduleQuery = useQuery({
    queryKey: weeklyQueryKey,
    queryFn: () => fetchWeeklySchedule(selectedWeekMonday),
    // Changement de semaine : on garde la semaine précédente (atténuée) au lieu de vider l'écran.
    // Aucun créneau affiché ne s'ouvre, ne se crée ni ne se modifie tant que c'est le cas (isWeekSwitching).
    placeholderData: keepPreviousData,
  })
  const isWeekSwitching = scheduleQuery.isPlaceholderData

  const nextWeekCoverageQuery = useQuery({
    queryKey: ["schedule", "next-week-coverage", nextWeekMonday],
    queryFn: () => fetchNextWeekCoverage(nextWeekMonday),
  })

  const teachersQuery = useQuery({
    queryKey: ["teachers", "schedule-page", "blocked-state"],
    queryFn: () => getTeachers({ page: 1, limit: 200 }),
  })

  const activePeriodsQuery = useQuery({
    queryKey: ["schedule", "active-periods"],
    queryFn: fetchActiveSchedulePeriods,
    enabled: formOpen,
    staleTime: 60_000,
  })

  // Le scheduleQuery est la source de vérité pour les données affichées et éditées sur la page. 
  // Les autres queries (teachers, periods) sont utilisées pour alimenter les options du formulaire d'édition, mais ne sont pas critiques pour l'affichage de la grille ou des détails. 
  // En cas d'erreur sur ces queries secondaires, on peut quand même afficher la page (avec des options de formulaire limitées) et laisser l'utilisateur faire des actions de base 
  // (ex : voir la grille, ouvrir les détails), plutôt que d'afficher une page d'erreur complète.
  const data = scheduleQuery.data
  const canEditSchedule = hasPermission("schedule.edit")
  const canImportSchedule = hasPermission("import.schedule")
  const schoolYearFinished = Boolean(data?.schoolYear && (data.schoolYear.status === "closed" || toISODate(new Date()) > data.schoolYear.endDate))
  const schoolYearNotStarted = Boolean(data?.schoolYear && toISODate(new Date()) < data.schoolYear.startDate)
  const selectedWeekAfterSchoolYear = Boolean(data?.schoolYear && selectedWeekMonday > data.schoolYear.endDate)
  // Sans période active sur la semaine, l'import est l'action principale (on ne peut pas poser un créneau).
  const importAvailable = canImportSchedule && Boolean(data) && !schoolYearFinished && !schoolYearNotStarted && !selectedWeekAfterSchoolYear
  const importIsPrimaryAction = importAvailable && !data?.period
  const schoolYearEndMessage = data?.schoolYear ? `Année scolaire ${data.schoolYear.label} terminée.` : "Année scolaire terminée."
  const schoolYearUnavailableMessage = schoolYearNotStarted ? `L’année scolaire ${data?.schoolYear?.label} n’a pas encore commencé.` : schoolYearEndMessage

  const blockedTeachers = useMemo(
    () =>
      new Set(
        (teachersQuery.data?.data ?? []).filter((t) => t.isBlocked).map((t) => t.id)
      ),
    [teachersQuery.data?.data]
  )

  const isTeacherBlocked = (teacherId: string) =>
    blockedTeachers.has(teacherId) ||
    data?.catalog.teachers.some((teacher) => teacher.id === teacherId && teacher.isBlocked === true) === true

  const formPeriodOptions = useMemo<SchedulePeriodSummary[]>(() => {
    const map = new Map<string, SchedulePeriodSummary>()
    for (const p of activePeriodsQuery.data ?? []) {
      map.set(p.id, p)
    }
    if (data?.period && !map.has(data.period.id)) {
      map.set(data.period.id, {
        id: data.period.id,
        name: data.period.name,
        validFrom: data.period.validFrom,
        validTo: data.period.validTo,
        isActive: data.period.isActive,
      })
    }
    return [...map.values()].sort((a, b) =>
      a.validFrom < b.validFrom ? -1 : a.validFrom > b.validFrom ? 1 : 0
    )
  }, [activePeriodsQuery.data, data])

  const selectedTeacher = useMemo(
    () => data?.catalog.teachers.find((teacher) => teacher.id === formState.teacherId),
    [data?.catalog.teachers, formState.teacherId]
  )
  const repairAssignments = (data?.catalog.teachers.find((teacher) => teacher.id === selectedSchedule?.teacher.id)?.teachingAssignments ?? [])
    .filter((assignment) => assignment.classId === selectedSchedule?.class.id)
  const selectedTeacherSubjects = useMemo(() =>
    (selectedTeacher?.teachingAssignments ?? [])
      .filter((assignment) => assignment.classId === formState.classId),
  [formState.classId, selectedTeacher])
  const selectedTeacherClasses = useMemo(() => {
    const assignments = selectedTeacher?.teachingAssignments ?? []
    const classIds = new Set(
      assignments
        .map((assignment) => assignment.classId)
    )
    return (data?.catalog.classes ?? []).filter((schoolClass) => classIds.has(schoolClass.id))
  }, [data?.catalog.classes, selectedTeacher])

  useEffect(() => {
    if (!formState.subjectId) return
    if (
      !selectedTeacherSubjects.some((item) => item.subjectId === formState.subjectId)
    ) {
      setFormState((prev) => ({ ...prev, subject: "", subjectId: "" }))
    }
  }, [formState.subjectId, selectedTeacherSubjects])

  useEffect(() => {
    if (!formState.classId) return
    if (!selectedTeacherClasses.some((schoolClass) => schoolClass.id === formState.classId)) {
      setFormState((prev) => ({ ...prev, classId: "" }))
    }
  }, [formState.classId, selectedTeacherClasses])

  const levelOptions = useMemo(() => {
    const levels = new Map<string, string>()
    for (const schoolClass of data?.catalog.classes ?? []) {
      if (schoolClass.levelId && schoolClass.levelName) {
        levels.set(schoolClass.levelId, schoolClass.levelName)
      }
    }
    return [...levels].map(([id, name]) => ({ id, name }))
  }, [data?.catalog.classes])

  const visibleClassOptions = useMemo(
    () => (data?.catalog.classes ?? []).filter(
      (schoolClass) => levelFilter === "all" || schoolClass.levelId === levelFilter
    ),
    [data?.catalog.classes, levelFilter]
  )

  const changeLevelFilter = (levelId: string) => {
    setLevelFilter(levelId)
    if (classFilter !== "all" && !(data?.catalog.classes ?? []).some(
      (schoolClass) => schoolClass.id === classFilter && (levelId === "all" || schoolClass.levelId === levelId)
    )) {
      setClassFilter("all")
    }
  }

  const filteredSchedules = useMemo(() => {
    if (!data?.period) return []
    return sortSchedules(
      data.schedules.filter((item) => {
        const teacherOk = teacherFilter === "all" || item.teacher.id === teacherFilter
        const levelOk = levelFilter === "all" || item.class.levelId === levelFilter
        const classOk = classFilter === "all" || item.class.id === classFilter
        return teacherOk && levelOk && classOk
      })
    )
  }, [classFilter, data, levelFilter, teacherFilter])

  // Une couleur par matière, calculée sur toute la semaine et tout le catalogue (stable sous filtre).
  const subjectColors = useMemo(
    () =>
      buildSubjectColorMap([
        ...(data?.schedules ?? []).map((item) => item.subject),
        ...(data?.catalog.teachers ?? []).flatMap((teacher) =>
          teacher.teachingAssignments.map((assignment) => assignment.subjectName)
        ),
      ]),
    [data?.catalog.teachers, data?.schedules]
  )

  // Les cours du panneau de regroupement suivent les données : une suppression les retire aussitôt.
  const clusterSlots = useMemo(() => {
    const ids = new Set(clusterView?.slotIds)
    return filteredSchedules.filter((item) => ids.has(item.id))
  }, [clusterView, filteredSchedules])

  const openCluster = (cluster: SlotCluster) => {
    if (isWeekSwitching) return
    setClusterView({ title: formatClusterTitle(cluster), slotIds: cluster.slotIds })
  }

  // Vue liste sur mobile : cours du jour choisi, regroupés par plage horaire.
  const mobileGroups = useMemo(() => {
    const groups = new Map<string, ScheduleRow[]>()
    for (const item of filteredSchedules) {
      if (String(item.dayOfWeek) !== mobileDay) continue
      const key = slotKey(item.timeSlot)
      groups.set(key, [...(groups.get(key) ?? []), item])
    }
    return [...groups.values()]
  }, [filteredSchedules, mobileDay])

  const openSlotDetail = (item: ScheduleRow) => {
    if (isWeekSwitching) return
    setSelectedSchedule(item)
    setDetailOpen(true)
  }

  // Vue liste : lignes + index d'affectation par plage horaire
  const { rows: listRows, assign: listAssign } = useMemo(
    () => buildListStructure(data?.catalog.timeSlots ?? [], filteredSchedules),
    [data?.catalog.timeSlots, filteredSchedules]
  )

  const setWeekFromIso = (weekIso: string) => {
    setSelectedWeekMonday(weekIso)
  }

  const openCreateModal = (prefill?: SlotCreatePrefill) => {
    if (!data || isWeekSwitching) return
    if (schoolYearFinished || schoolYearNotStarted || selectedWeekAfterSchoolYear) {
      toast({ variant: "destructive", title: "Créneau indisponible", description: schoolYearUnavailableMessage })
      return
    }
    setEditingSchedule(null)
    setDetailOpen(false)
    const startHour = prefill?.hour ?? 8
    const startTime = `${String(startHour).padStart(2, "0")}:00`
    const endTime = `${String(Math.min(startHour + 1, 22)).padStart(2, "0")}:00`
    setFormState({
      ...defaultFormStateFromData(data),
      dayOfWeek: prefill?.dayOfWeek ? String(prefill.dayOfWeek) : "1",
      startTime,
      endTime,
    })
    setFormOpen(true)
  }

  const openEditModal = (schedule: ScheduleRow) => {
    setEditingSchedule(schedule)
    setDetailOpen(false)
    setFormState({
      teacherId: schedule.teacher.id,
      classId: schedule.class.id,
      dayOfWeek: String(schedule.dayOfWeek),
      startTime: schedule.timeSlot.startTime,
      endTime: schedule.timeSlot.endTime,
      roomId: schedule.room.id,
      subject: schedule.subject,
      subjectId: schedule.subjectId ?? "",
      schedulePeriodId: schedule.schedulePeriodId,
      // En édition, on ne change pas le type de récurrence (le backend conserve end_date)
      recurrence: null,
    })
    setFormOpen(true)
  }

  // Détermine si on demande à l'utilisateur la portée de la modification.
  // Un créneau one-shot (endDate non nul) n'a qu'une occurrence - édition directe avec scope='this'.
  const requestEditFor = (schedule: ScheduleRow) => {
    const isOneShot = schedule.endDate !== null
    if (isOneShot) {
      setEditScope("this")
      openEditModal(schedule)
      return
    }
    setSelectedSchedule(schedule)
    setDetailOpen(false)
    setScopeChoiceOpen(true)
  }

  const chooseScopeAndEdit = (scope: "this" | "this_and_following" | "all") => {
    if (!selectedSchedule) return
    setEditScope(scope)
    setScopeChoiceOpen(false)
    openEditModal(selectedSchedule)
  }

  const { isOnline } = useNetworkStatus()

  // Branche offline-only pour les MAJ : l'optimistic update reste géré par
  // upsertMutation.onMutate ci-dessous. On enregistre juste un processor qui
  // rejouera la requête à la reconnexion (registry global, voir
  // offline-processors.ts). Le create reste online-only : l'id serveur est
  // attribué à la création - on ne peut pas le rejouer en aveugle.
  const offlineUpdateMutation = useOfflineMutation<
    { id: string },
    ScheduleUpdateOfflinePayload
  >(
    ({ scheduleId, payload }) => updateScheduleSlot(scheduleId, payload),
    { queueKey: OFFLINE_QUEUE_KEYS.scheduleUpdate }
  )

  const offlineDeleteMutation = useOfflineMutation<
    void,
    ScheduleDeleteFromDateOfflinePayload
  >(
    ({ scheduleId, effectiveFrom, deleteScope }) =>
      deleteScheduleSlotFromDate(scheduleId, effectiveFrom, deleteScope),
    { queueKey: OFFLINE_QUEUE_KEYS.scheduleDeleteFromDate }
  )

  const upsertMutation = useMutation({
    // En édition, on utilise l'endpoint de mise à jour pour bénéficier de la logique de portée (updateScope).
    mutationFn: async (values: { id?: string; payload: ScheduleCreatePayload }) => {
      if (values.id) return updateScheduleSlot(values.id, values.payload) // si id présent → édition de créneau existant
      return createScheduleSlot(values.payload)
    },
    onMutate: async (values) => { // ici on applique l'optimistic update pour les deux cas (création et édition) puisque le payload est similaire (le backend gère la distinction via la présence ou non de l'id)
      await queryClient.cancelQueries({ queryKey: weeklyQueryKey })
      const previous = queryClient.getQueryData<WeeklyScheduleData>(weeklyQueryKey)
      if (!previous) return { previous }
      const optimisticId = values.id ?? `optimistic-${Date.now()}`
      const optimisticSchedule = createOptimisticSchedule(optimisticId, values.payload, previous)
      if (!optimisticSchedule) return { previous }
      const nextSchedules = values.id
        ? previous.schedules.map((s) => (s.id === values.id ? optimisticSchedule : s))
        : [optimisticSchedule, ...previous.schedules]
      queryClient.setQueryData<WeeklyScheduleData>(weeklyQueryKey, {
        ...previous,
        schedules: nextSchedules,
      })
      return { previous }
    },
    onError: (error, _v, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(weeklyQueryKey, ctx.previous)
      toast({
        variant: "destructive",
        title: "Action impossible",
        description: getScheduleConflictMessage(error),
      })
    },
    onSuccess: () => {
      toast({ title: editingSchedule ? "Créneau modifié" : "Créneau ajouté" })
      setFormOpen(false)
      setEditingSchedule(null)
      setEditScope(null)
    },
    onSettled: async () => { await queryClient.invalidateQueries({ queryKey: weeklyQueryKey }) },
  })

  const repairSubjectMutation = useMutation({
    mutationFn: () => {
      if (!selectedSchedule || !repairSubjectId) throw new Error("Choisissez une matière officielle")
      return repairScheduleSlotSubject(selectedSchedule.id, repairSubjectId)
    },
    onSuccess: async () => {
      toast({ title: "Matière officielle renseignée", description: "Le libellé historique du créneau est conservé." })
      setDetailOpen(false)
      setRepairSubjectId("")
      await queryClient.invalidateQueries({ queryKey: weeklyQueryKey })
    },
    onError: (error) => toast({
      variant: "destructive", title: "Correction impossible",
      description: userMessageOf(error, "Vérifiez l’affectation du professeur."),
    }),
  })

  const deleteMutation = useMutation({
    mutationFn: (values: { id: string; effectiveFrom: string; deleteScope?: "this" | "this_and_following" }) =>
      deleteScheduleSlotFromDate(values.id, values.effectiveFrom, values.deleteScope),
    onMutate: async (values) => {
      await queryClient.cancelQueries({ queryKey: weeklyQueryKey })
      const previous = queryClient.getQueryData<WeeklyScheduleData>(weeklyQueryKey)
      if (previous) {
        queryClient.setQueryData<WeeklyScheduleData>(weeklyQueryKey, {
          ...previous,
          // 'this' : on retire visuellement uniquement l'occurrence concernée pour
          // la semaine affichée. Le refetch en onSettled rétablit la vérité.
          // Autre cas : retrait complet du schedule.
          schedules: previous.schedules.filter((s) => s.id !== values.id),
        })
      }
      return { previous }
    },
    onError: (error, _id, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(weeklyQueryKey, ctx.previous)
      toast({
        variant: "destructive",
        title: "Suppression impossible",
        description: getScheduleConflictMessage(error),
      })
    },
    onSuccess: () => {
      toast({ title: "Créneau supprimé" })
      setDetailOpen(false)
      setSelectedSchedule(null)
    },
    onSettled: async () => { await queryClient.invalidateQueries({ queryKey: weeklyQueryKey }) },
  })

  const handleSubmit = async () => {
    if (schoolYearFinished || schoolYearNotStarted || selectedWeekAfterSchoolYear) {
      toast({ variant: "destructive", title: "Créneau indisponible", description: schoolYearUnavailableMessage })
      return
    }
    if (!formState.schedulePeriodId) {
      toast({ variant: "destructive", title: "Aucune période", description: "Sélectionnez une période." })
      return
    }
    if (!editingSchedule && !formState.recurrence) {
      toast({
        variant: "destructive",
        title: "Type de créneau requis",
        description: "Indiquez s'il s'agit d'un créneau récurrent ou unique (rattrapage).",
      })
      return
    }
    if (formTimeErrors.startTime || formTimeErrors.endTime) {
      toast({ variant: "destructive", title: "Horaire invalide", description: formTimeErrors.startTime ?? formTimeErrors.endTime ?? "" })
      return
    }
    const payload = toPayload(formState)
    if (!payload.teacherId || !payload.classId || !payload.roomId || !payload.subjectId) {
      toast({ variant: "destructive", title: "Formulaire incomplet", description: "Renseignez tous les champs." })
      return
    }
    if (isTeacherBlocked(payload.teacherId)) {
      toast({
        variant: "destructive",
        title: "Professeur bloqué",
        description: "Débloquez ce professeur avant de lui ajouter un créneau.",
      })
      return
    }

    // Pour un créneau unique (rattrapage), on prend la date de l'occurrence dans la semaine sélectionnée.
    // Pour un récurrent, on conserve l'ancien comportement (propagation à partir de cette occurrence).
    const occurrenceDate = occurrenceDateFromWeek(selectedWeekMonday, payload.dayOfWeek)
    if (data?.schoolYear && occurrenceDate > data.schoolYear.endDate) {
      toast({ variant: "destructive", title: "Créneau indisponible", description: schoolYearEndMessage })
      return
    }

    if (isPastScheduleSelection(selectedWeekMonday, payload.dayOfWeek, payload.startTime ?? "", new Date())) {
      toast({
        variant: "destructive",
        title: "Créneau passé",
        description: "Les créneaux peuvent être ajoutés uniquement sur des dates/heures futures.",
      })
      return
    }

    // Valider que la date d'occurrence est dans la fourchette de la période
    // sélectionnée - pour le one_shot ET le récurrent. Sans cette garde en mode
    // récurrent, on pouvait créer un cours sur une semaine hors période : il était
    // accepté mais n'apparaissait jamais dans la grille (cours "fantôme").
    {
      const period = formPeriodOptions.find((p) => p.id === payload.schedulePeriodId)
      if (period && (occurrenceDate < period.validFrom || occurrenceDate > period.validTo)) {
        toast({
          variant: "destructive",
          title: "Date hors période",
          description:
            formState.recurrence === "one_shot"
              ? `Le créneau de rattrapage doit tomber entre ${period.validFrom} et ${period.validTo}.`
              : `La semaine sélectionnée est hors de la période « ${period.name} » (${period.validFrom} → ${period.validTo}). Choisissez une semaine couverte par la période.`,
        })
        return
      }
    }

    payload.effectiveFrom = occurrenceDate

    // En édition, propager la portée choisie (ou défaut côté backend = this_and_following).
    if (editingSchedule && editScope) {
      payload.updateScope = editScope
    }

    // Offline + update : mise en queue. L'optimistic update de upsertMutation
    // n'est pas déclenché (on appelle offlineUpdateMutation), donc on applique
    // manuellement la même mise à jour locale avant de queue-er.
    if (!isOnline && editingSchedule?.id) {
      const previous = queryClient.getQueryData<WeeklyScheduleData>(weeklyQueryKey)
      if (previous) {
        const optimisticSchedule = createOptimisticSchedule(
          editingSchedule.id,
          payload,
          previous
        )
        if (optimisticSchedule) {
          queryClient.setQueryData<WeeklyScheduleData>(weeklyQueryKey, {
            ...previous,
            schedules: previous.schedules.map((s) =>
              s.id === editingSchedule.id ? optimisticSchedule : s
            ),
          })
        }
      }

      try {
        await offlineUpdateMutation.mutateAsync({
          scheduleId: editingSchedule.id,
          payload,
        })
      } catch (error) {
        if (error instanceof OfflineMutationQueuedError) {
          toast({
            title: "Modification en attente",
            description: "Le créneau sera mis à jour côté serveur dès le retour du réseau.",
          })
          setFormOpen(false)
          setEditingSchedule(null)
          setEditScope(null)
          return
        }
        // Hors offline, l'erreur est inattendue : ne devrait pas se produire
        // puisque useOfflineMutation rejette uniquement OfflineMutationQueuedError
        // en mode offline et délègue au mutationFn online sinon.
        throw error
      }
      return
    }

    await upsertMutation.mutateAsync({ id: editingSchedule?.id, payload })
  }

  // Wrapper offline-aware autour de deleteMutation. Le optimistic update
  // (suppression locale du créneau) est appliqué manuellement avant la mise
  // en queue puisque deleteMutation.onMutate n'est pas déclenché en offline.
  const runDelete = async (values: {
    id: string
    effectiveFrom: string
    deleteScope?: "this" | "this_and_following"
  }) => {
    if (!isOnline) {
      const previous = queryClient.getQueryData<WeeklyScheduleData>(weeklyQueryKey)
      if (previous) {
        queryClient.setQueryData<WeeklyScheduleData>(weeklyQueryKey, {
          ...previous,
          schedules: previous.schedules.filter((s) => s.id !== values.id),
        })
      }

      try {
        await offlineDeleteMutation.mutateAsync({
          scheduleId: values.id,
          effectiveFrom: values.effectiveFrom,
          deleteScope: values.deleteScope,
        })
      } catch (error) {
        if (error instanceof OfflineMutationQueuedError) {
          toast({
            title: "Suppression en attente",
            description: "Le créneau sera supprimé côté serveur dès le retour du réseau.",
          })
          setDetailOpen(false)
          setSelectedSchedule(null)
          return
        }
        throw error
      }
      return
    }

    await deleteMutation.mutateAsync(values)
  }

  const navigate = useNavigate()

  if (!user) return <Navigate to="/" replace />

  const weekStartDate = fromISODate(selectedWeekMonday)
  const today = new Date()
  const mondayKey = toISODate(weekStartDate)
  const currentMondayKey = toISODate(getMonday(today))
  const todayDayValue = mondayKey === currentMondayKey ? isoDayOfWeek(today) : null

  return (
    <>
      <TourGuide
        steps={scheduleTourSteps}
        run={tour.run}
        stepIndex={tour.stepIndex}
        onStepChange={tour.setStepIndex}
        onFinish={tour.markDone}
      />
    <div className="space-y-6">
      <OfflineIndicator offlineCapable />
      <div className="!mt-0 space-y-4">
        <PageHeader
          title="Emploi du temps"
          subtitle="Vue hebdomadaire et gestion des créneaux de cours."
          actions={
            <>
            {importAvailable ? (
              <Button
                type="button"
                variant={importIsPrimaryAction ? "default" : "outline"}
                onClick={() => navigate("/import?type=schedule")}
                className="w-full sm:w-auto"
                data-tour="schedule-import-btn"
              >
                <ImportIcon aria-hidden="true" className="mr-2 h-4 w-4" />Importer l&apos;EDT
              </Button>
            ) : null}
            {importIsPrimaryAction ? null : canEditSchedule ? (
              <Button
                onClick={() => openCreateModal()}
                // Pas de période active sur la semaine affichée = impossible de
                // poser un créneau cohérent (il n'apparaîtrait pas). On bloque ici
                // comme le font déjà la vue liste et l'EmptyState mobile.
                disabled={!data || !data.period || schoolYearFinished || schoolYearNotStarted || selectedWeekAfterSchoolYear}
                title={schoolYearFinished || schoolYearNotStarted || selectedWeekAfterSchoolYear ? schoolYearUnavailableMessage : data && !data.period ? "Aucune période active pour cette semaine" : undefined}
                className="w-full sm:w-auto"
                data-tour="schedule-add-btn"
              >
                <AddIcon className="mr-2 h-4 w-4" />Ajouter un créneau
              </Button>
            ) : (
              <Badge variant="outline">Lecture seule</Badge>
            )}
            </>
          }
        />
        <MenuActionBanner />
        {schoolYearFinished ? (
          <Alert><AlertDescription>{schoolYearEndMessage}</AlertDescription></Alert>
        ) : null}
        {schoolYearNotStarted ? (
          <Alert><AlertDescription>{schoolYearUnavailableMessage}</AlertDescription></Alert>
        ) : null}
        {!schoolYearFinished && !schoolYearNotStarted && (!data?.schoolYear || nextWeekMonday <= data.schoolYear.endDate) ? <WeekCoverageAlert
          nextWeekHasCoverage={nextWeekCoverageQuery.data ?? true}
          btnText="Procéder à l'importation"
          onNavigateToSchedule={() => navigate("/import?type=schedule")}
          canImport={importAvailable}
        /> : null}

        {/* ── Barre de contrôles ─────────────────────────────────────────── */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2 shadow-sm">
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto" data-tour="schedule-week-nav">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-10 w-10"
              onClick={() => setWeekFromIso(shiftWeekIso(selectedWeekMonday, -1))}
              aria-label="Semaine précédente"
            >
              <ChevronLeftIcon className="h-4 w-4" />
            </Button>
            <p className="min-w-0 flex-1 text-sm font-medium sm:flex-none">{formatWeekRange(selectedWeekMonday)}</p>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-10 w-10"
              onClick={() => setWeekFromIso(shiftWeekIso(selectedWeekMonday, 1))}
              aria-label="Semaine suivante"
            >
              <ChevronRightIcon className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setWeekFromIso(currentWeekMonday)}
            >
              Aujourd&apos;hui
            </Button>
          </div>

          <div className="h-7 w-px bg-border" aria-hidden="true" />

          {/* Vue liste / grille / jour */}
          <div className="flex items-center rounded-md border bg-muted/40 p-0.5" data-tour="schedule-view-toggle">
            <Button
              type="button"
              variant={viewMode === "list" ? "secondary" : "ghost"}
              size="sm"
              className="min-h-9 gap-1.5 px-2.5 text-xs"
              onClick={() => setViewMode("list")}
              aria-pressed={viewMode === "list"}
            >
              <ListIcon className="h-3.5 w-3.5" />
              Liste
            </Button>
            <Button
              type="button"
              variant={viewMode === "grid" ? "secondary" : "ghost"}
              size="sm"
              className="min-h-9 gap-1.5 px-2.5 text-xs"
              onClick={() => setViewMode("grid")}
              aria-pressed={viewMode === "grid"}
            >
              <LayoutGridIcon className="h-3.5 w-3.5" />
              Grille
            </Button>
            <Button
              type="button"
              variant={viewMode === "day" ? "secondary" : "ghost"}
              size="sm"
              className="min-h-9 gap-1.5 px-2.5 text-xs"
              onClick={() => setViewMode("day")}
              aria-pressed={viewMode === "day"}
            >
              <DayColumnsIcon className="h-3.5 w-3.5" />
              Jour
            </Button>
          </div>

          {/* Séparateur visuel */}
          <div className="h-7 w-px bg-border" aria-hidden="true" />

          {/* Filtre niveau */}
          <Select value={levelFilter} onValueChange={changeLevelFilter} disabled={!data}>
            <SelectTrigger data-tour="schedule-filters" aria-label="Filtrer par niveau" className="min-h-10 w-full min-w-0 text-xs sm:w-auto sm:min-w-[150px]">
              <SelectValue placeholder="Tous les niveaux" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous les niveaux</SelectItem>
              {levelOptions.map((level) => (
                <SelectItem key={level.id} value={level.id}>{level.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Filtre classe */}
          <Select value={classFilter} onValueChange={setClassFilter} disabled={!data}>
            <SelectTrigger aria-label="Filtrer par classe" className="min-h-10 w-full min-w-0 text-xs sm:w-auto sm:min-w-[140px]">
              <SelectValue placeholder="Toutes les classes" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toutes les classes</SelectItem>
              {visibleClassOptions.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Filtre professeur */}
          <Select value={teacherFilter} onValueChange={setTeacherFilter} disabled={!data}>
            <SelectTrigger aria-label="Filtrer par professeur" className="min-h-10 w-full min-w-0 text-xs sm:w-auto sm:min-w-[160px]">
              <SelectValue placeholder="Tous les professeurs" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous les professeurs</SelectItem>
              {(data?.catalog.teachers ?? []).map((t) => (
                <SelectItem key={t.id} value={t.id}>{withMatricule(t.name, t.matricule)}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Badges de filtres actifs */}
          {levelFilter !== "all" && (
            <Button type="button" variant="secondary" size="sm" className="min-h-10 gap-1 text-xs"
              onClick={() => changeLevelFilter("all")}
              aria-label={`Effacer le filtre niveau ${levelOptions.find((level) => level.id === levelFilter)?.name ?? ""}`}>
              Niveau : {levelOptions.find((level) => level.id === levelFilter)?.name ?? "Niveau"}
              <span aria-hidden="true" className="opacity-60">✕</span>
            </Button>
          )}
          {teacherFilter !== "all" && (
            <Button type="button" variant="secondary" size="sm"
              className="min-h-10 gap-1 text-xs"
              onClick={() => setTeacherFilter("all")}
              aria-label="Effacer le filtre professeur"
            >
              {data?.catalog.teachers.find((t) => t.id === teacherFilter)?.name ?? "Prof"}
              <span aria-hidden="true" className="opacity-60">✕</span>
            </Button>
          )}
          {classFilter !== "all" && (
            <Button type="button" variant="secondary" size="sm"
              className="min-h-10 gap-1 text-xs"
              onClick={() => setClassFilter("all")}
              aria-label="Effacer le filtre classe"
            >
              {data?.catalog.classes.find((c) => c.id === classFilter)?.name ?? "Classe"}
              <span aria-hidden="true" className="opacity-60">✕</span>
            </Button>
          )}
        </div>
      </div>

      {scheduleQuery.isLoading ? (
        <div className="rounded-lg border bg-card p-4 text-sm text-muted-foreground shadow-sm">
          Chargement de l'emploi du temps...
        </div>
      ) : null}
      {scheduleQuery.isError ? (
        <Alert variant="destructive">
          <AlertDescription>Impossible de charger l'emploi du temps. Vérifiez la connexion, puis réessayez.</AlertDescription>
        </Alert>
      ) : null}
      {!scheduleQuery.isLoading && data && !data.period && viewMode !== "grid" ? (
        <Alert>
          <AlertDescription>Aucune période active cette semaine. Importez l'emploi du temps avec ses dates d&apos;application avant d&apos;ajouter ou modifier des créneaux. Vérifiez d&apos;abord que les classes sont ouvertes et les professeurs affectés.</AlertDescription>
        </Alert>
      ) : null}
      {!scheduleQuery.isLoading && data?.period && filteredSchedules.length === 0 &&
        (levelFilter !== "all" || teacherFilter !== "all" || classFilter !== "all") ? (
        <EmptyState
          icon={ScheduleIcon}
          title="Aucun cours pour ces filtres"
          message="Essayez un autre niveau, professeur ou classe."
        />
      ) : null}

      {!scheduleQuery.isLoading && data && viewMode === "grid" ? (
        <div data-tour="schedule-grid" className={busyZoneClass(isWeekSwitching)} aria-busy={isWeekSwitching}>
        <WeekGrid
          slots={filteredSchedules}
          weekStart={weekStartDate}
          hasPeriod={!!data.period}
          isLoading={scheduleQuery.isLoading}
          onSlotClick={openSlotDetail}
          onSlotAdd={(day, hour) => { if (!canEditSchedule) return; openCreateModal({ dayOfWeek: day, hour }) }}
          onWeekChange={(next) => setWeekFromIso(toISODate(next))}
          onToday={() => setWeekFromIso(currentWeekMonday)}
          isBlockedTeacher={(id) => blockedTeachers.has(id)}
          subjectColors={subjectColors}
          onClusterOpen={openCluster}
        />
        </div>
      ) : null}

      {!scheduleQuery.isLoading && data?.period && viewMode === "day" ? (
        <div className={busyZoneClass(isWeekSwitching)} aria-busy={isWeekSwitching}>
        <DayResourceView
          slots={filteredSchedules}
          day={mobileDay}
          onDayChange={setMobileDay}
          axis={dayAxis}
          onAxisChange={setDayAxis}
          todayDayValue={todayDayValue}
          subjectColors={subjectColors}
          isBlockedTeacher={(id) => blockedTeachers.has(id)}
          onSlotClick={openSlotDetail}
        />
        </div>
      ) : null}

      {!scheduleQuery.isLoading && data && viewMode === "list" ? (
        <>
          {/* Vue desktop */}
          <Card className={cn("hidden md:block", busyZoneClass(isWeekSwitching))} aria-busy={isWeekSwitching} data-tour="schedule-grid">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ScheduleIcon className="h-5 w-5" />Vue liste
              </CardTitle>
              <CardDescription>
                {data.period
                  ? `${data.period.name} · ${data.period.validFrom} → ${data.period.validTo}`
                  : "Sans période active"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="min-w-full table-fixed border-collapse text-sm" >
                  <thead>
                    <tr className="bg-muted/40">
                      <th className="w-32 border p-2 text-left text-xs font-semibold text-muted-foreground">
                        Créneau
                      </th>
                      {DAYS.map((day) => (
                        <th
                          key={day.value}
                          className="w-[14.66%] border p-2 text-left text-xs font-semibold text-muted-foreground"
                        >
                          {day.label}
                          {todayDayValue === day.value ? (
                            <span className="ml-1 text-primary">• Aujourd&apos;hui</span>
                          ) : null}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {listRows.map((row) => (
                    <tr key={slotKey(row)} className="align-top transition-colors hover:bg-muted/20">
                        {/* Label de la ligne */}
                        <td className="border p-2 text-xs font-medium text-muted-foreground whitespace-nowrap">
                          {row.startTime.slice(0, 5)} – {row.endTime.slice(0, 5)}
                        </td>
                        {DAYS.map((day) => {
                          const cellItems =
                            listAssign.get(slotKey(row))?.get(day.value) ?? []
                          const cellCluster = buildCellCluster(cellItems)
                          return (
                            <td
                              key={`${day.value}-${slotKey(row)}`}
                              className="w-[14.66%] min-h-[80px] border p-1.5 align-top"
                            >
                              <div className="space-y-1">
                                {cellCluster ? (
                                  <SlotClusterCard
                                    variant="cell"
                                    count={cellItems.length}
                                    timeLabel={`${formatMinutes(cellCluster.startMinutes)} – ${formatMinutes(cellCluster.endMinutes)}`}
                                    subjectColors={[...new Set(cellItems.map((item) => getSubjectColor(subjectColors, item)))]}
                                    onClick={() => openCluster(cellCluster)}
                                  />
                                ) : null}
                                {cellCluster ? null : cellItems.map((item) => (
                                  <Button
                                    key={item.id}
                                    type="button"
                                    variant="ghost"
                                    onClick={() => openSlotDetail(item)}
                                    className={cn(
                                      "h-auto w-full justify-start whitespace-normal rounded-md border p-2 text-left text-xs break-words shadow-sm hover:shadow-md",
                                      getSubjectColor(subjectColors, item).card
                                    )}
                                  >
                                    <div className="flex w-full flex-col items-start">
                                      <p className="font-semibold leading-tight">{withMatricule(item.teacher.name, item.teacher.matricule)}</p>
                                      <p className="opacity-80">{item.class.name}</p>
                                      <p className="opacity-80">{item.subjectDisplay || item.subject}</p>
                                      <p className="mt-0.5 text-[10px] opacity-70">
                                        {item.timeSlot.startTime} – {item.timeSlot.endTime}
                                      </p>
                                      {blockedTeachers.has(item.teacher.id) ? (
                                        <Badge variant="destructive" className="mt-1 text-[10px]">
                                          Prof bloqué
                                        </Badge>
                                      ) : null}
                                    </div>
                                  </Button>
                                ))}
                              </div>
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Vue mobile */}
          <Card className={cn("md:hidden", busyZoneClass(isWeekSwitching))} aria-busy={isWeekSwitching}>
            <CardHeader>
              <CardTitle>Créneaux par jour</CardTitle>
              <CardDescription>Sélectionnez un jour pour voir ses cours.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Tabs value={mobileDay} onValueChange={setMobileDay}>
                <TabsList className="grid w-full grid-cols-6">
                  {DAYS.map((day) => (
                    <TabsTrigger key={day.value} value={String(day.value)}>
                      {day.label}
                      {todayDayValue === day.value ? "*" : ""}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              <div className="space-y-2">
                {mobileGroups.map((group) => {
                  const cluster = buildCellCluster(group)
                  if (cluster) {
                    return (
                      <SlotClusterCard
                        key={cluster.id}
                        variant="cell"
                        count={group.length}
                        timeLabel={`${formatMinutes(cluster.startMinutes)} – ${formatMinutes(cluster.endMinutes)}`}
                        subjectColors={[...new Set(group.map((item) => getSubjectColor(subjectColors, item)))]}
                        onClick={() => openCluster(cluster)}
                      />
                    )
                  }
                  return group.map((item) => (
                    <Button
                      key={item.id}
                      type="button"
                      variant="ghost"
                      onClick={() => openSlotDetail(item)}
                      className={cn(
                        "h-auto min-h-[48px] w-full justify-start whitespace-normal rounded-lg border p-3 text-left shadow-sm hover:shadow-md",
                        getSubjectColor(subjectColors, item).card
                      )}
                    >
                      <div className="flex w-full flex-col items-start">
                        <p className="text-xs font-semibold">{item.timeSlot.label}</p>
                        <p className="text-sm font-medium">{item.subjectDisplay || item.subject}</p>
                        <p className="text-xs opacity-80">{withMatricule(item.teacher.name, item.teacher.matricule)} · {item.class.name}</p>
                        {blockedTeachers.has(item.teacher.id) ? (
                          <Badge variant="destructive" className="mt-1">Prof bloqué</Badge>
                        ) : null}
                      </div>
                    </Button>
                  ))
                })}
                {mobileGroups.length === 0 ? (
                  <EmptyState
                    icon={ScheduleIcon}
                    title="Aucun cours ce jour"
                    message="Ce jour n'a pas encore de créneau dans la période sélectionnée."
                    action={canEditSchedule && data.period && !schoolYearFinished && !schoolYearNotStarted && !selectedWeekAfterSchoolYear ? {
                      label: "Ajouter un créneau",
                      onClick: () => openCreateModal({ dayOfWeek: Number(mobileDay), hour: 8 }),
                      icon: AddIcon,
                    } : undefined}
                  />
                ) : null}
              </div>
            </CardContent>
          </Card>
        </>
      ) : null}

      <SlotClusterSheet
        open={clusterView !== null}
        onOpenChange={(open) => { if (!open) setClusterView(null) }}
        title={clusterView?.title ?? ""}
        slots={clusterSlots}
        subjectColors={subjectColors}
        onSlotClick={openSlotDetail}
      />

      {/* ── Dialog détail ────────────────────────────────────────────────── */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Détail du créneau</DialogTitle>
            <DialogDescription>
              {selectedSchedule
                ? `${selectedSchedule.timeSlot.label} · ${DAYS[selectedSchedule.dayOfWeek - 1]?.label}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          {selectedSchedule ? (
            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-lg border bg-muted/20 p-3">
                <p className="text-xs font-medium text-muted-foreground">Matière</p>
                <p className="mt-1 font-semibold">{selectedSchedule.subjectDisplay || selectedSchedule.subject}</p>
              </div>
              <div className="rounded-lg border bg-muted/20 p-3">
                <p className="text-xs font-medium text-muted-foreground">Horaire</p>
                <p className="mt-1 font-semibold">{selectedSchedule.timeSlot.startTime} - {selectedSchedule.timeSlot.endTime}</p>
              </div>
              <div className="rounded-lg border bg-muted/20 p-3">
                <p className="text-xs font-medium text-muted-foreground">Professeur</p>
                <p className="mt-1 font-semibold">{withMatricule(selectedSchedule.teacher.name, selectedSchedule.teacher.matricule)}</p>
              </div>
              <div className="rounded-lg border bg-muted/20 p-3">
                <p className="text-xs font-medium text-muted-foreground">Classe et salle</p>
                <p className="mt-1 font-semibold">{selectedSchedule.class.name} · {selectedSchedule.room.name}</p>
              </div>
            </div>
          ) : null}
          {canEditSchedule && selectedSchedule && !selectedSchedule.subjectId ? (
            <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
              <p className="font-medium text-amber-900">Matière officielle à vérifier</p>
              <p className="text-amber-800">Le libellé historique « {selectedSchedule.subject} » restera inchangé.</p>
              {repairAssignments.length === 0 ? <EmptyState title="Aucune matière affectée" description="Affectez d’abord ce professeur à une matière de cette classe." /> : null}
              <Select value={repairSubjectId} onValueChange={setRepairSubjectId} disabled={repairAssignments.length === 0}>
                <SelectTrigger className="min-h-12" aria-label="Matière officielle"><SelectValue placeholder="Choisir la matière officielle" /></SelectTrigger>
                <SelectContent>
                  {repairAssignments.map((assignment) => <SelectItem key={assignment.subjectId} value={assignment.subjectId}>{assignment.subjectName}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button type="button" className="min-h-12" disabled={!repairSubjectId || repairSubjectMutation.isPending}
                onClick={() => repairSubjectMutation.mutate()}>
                {repairSubjectMutation.isPending ? "Enregistrement…" : "Confirmer la matière"}
              </Button>
            </div>
          ) : null}
          {canEditSchedule && selectedSchedule ? (
            <DialogFooter className="gap-2 sm:justify-between">
              <Button variant="destructive" aria-label="Supprimer le cours" title="Supprimer le cours"
                onClick={() => setConfirmDeleteOpen(true)}
                disabled={
                  deleteMutation.isPending ||
                  isPastScheduleSelection(
                    selectedWeekMonday,
                    selectedSchedule.dayOfWeek,
                    selectedSchedule.timeSlot.startTime,
                    new Date()
                  )
                }>
                <DeleteIcon className="h-4 w-4" />
              </Button>
              {selectedSchedule.hasPastAttendance ? (
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="outline"
                        disabled={isPastScheduleSelection(
                          selectedWeekMonday,
                          selectedSchedule.dayOfWeek,
                          selectedSchedule.timeSlot.startTime,
                          new Date()
                        )}
                        onClick={() => requestEditFor(selectedSchedule)}
                      >
                        <EditIcon className="mr-2 h-4 w-4" />Modifier
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      Ce créneau a un historique. Vous pourrez choisir d'impacter uniquement cette occurrence ou les suivantes.
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              ) : (
                <Button
                  variant="outline"
                  disabled={isPastScheduleSelection(
                    selectedWeekMonday,
                    selectedSchedule.dayOfWeek,
                    selectedSchedule.timeSlot.startTime,
                    new Date()
                  )}
                  onClick={() => requestEditFor(selectedSchedule)}
                >
                  <EditIcon className="mr-2 h-4 w-4" />Modifier
                </Button>
              )}
            </DialogFooter>
          ) : null}
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce créneau de {selectedSchedule?.subject ?? "cours"} ?</AlertDialogTitle>
            <AlertDialogDescription>
              {selectedSchedule?.endDate !== null
                ? "Ce créneau de rattrapage sera supprimé définitivement."
                : selectedSchedule?.hasPastAttendance
                  ? `Choisissez la portée de la suppression. L'historique des ${selectedSchedule.pastAttendanceCount} cours déjà enseignés sera conservé.`
                  : "Choisissez la portée de la suppression."}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {selectedSchedule && selectedSchedule.endDate === null ? (
            <div className="flex flex-col gap-2">
              <Button
                variant="outline"
                className="h-auto justify-start whitespace-normal py-3 text-left"
                disabled={deleteMutation.isPending}
                onClick={() => {
                  if (!selectedSchedule) return
                  if (isPastScheduleSelection(
                    selectedWeekMonday,
                    selectedSchedule.dayOfWeek,
                    selectedSchedule.timeSlot.startTime,
                    new Date()
                  )) {
                    toast({
                      variant: "destructive",
                      title: "Suppression impossible",
                      description: "Un créneau passé ne peut pas être supprimé.",
                    })
                    return
                  }
                  const effectiveFrom = occurrenceDateFromWeek(selectedWeekMonday, selectedSchedule.dayOfWeek)
                  void runDelete({
                    id: selectedSchedule.id,
                    effectiveFrom,
                    deleteScope: "this",
                  })
                  setConfirmDeleteOpen(false)
                }}
              >
                <div className="flex flex-col items-start gap-0.5">
                  <span className="text-sm font-medium">Cette occurrence uniquement</span>
                  <span className="text-xs text-muted-foreground">
                    Seule la séance de ce jour est retirée. Les semaines suivantes restent intactes.
                  </span>
                </div>
              </Button>
              <Button
                variant="outline"
                className="h-auto justify-start whitespace-normal py-3 text-left"
                disabled={deleteMutation.isPending}
                onClick={() => {
                  if (!selectedSchedule) return
                  if (isPastScheduleSelection(
                    selectedWeekMonday,
                    selectedSchedule.dayOfWeek,
                    selectedSchedule.timeSlot.startTime,
                    new Date()
                  )) {
                    toast({
                      variant: "destructive",
                      title: "Suppression impossible",
                      description: "Un créneau passé ne peut pas être supprimé.",
                    })
                    return
                  }
                  const effectiveFrom = occurrenceDateFromWeek(selectedWeekMonday, selectedSchedule.dayOfWeek)
                  void runDelete({
                    id: selectedSchedule.id,
                    effectiveFrom,
                    deleteScope: "this_and_following",
                  })
                  setConfirmDeleteOpen(false)
                }}
              >
                <div className="flex flex-col items-start gap-0.5">
                  <span className="text-sm font-medium">Cette occurrence et les suivantes</span>
                  <span className="text-xs text-muted-foreground">
                    Le créneau s'arrête à cette date. Aucune séance future ne sera plus planifiée.
                  </span>
                </div>
              </Button>
            </div>
          ) : null}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>Garder le créneau</AlertDialogCancel>
            {selectedSchedule && selectedSchedule.endDate !== null ? (
              <AlertDialogAction
                onClick={() => {
                  if (!selectedSchedule) return
                  if (isPastScheduleSelection(
                    selectedWeekMonday,
                    selectedSchedule.dayOfWeek,
                    selectedSchedule.timeSlot.startTime,
                    new Date()
                  )) {
                    toast({
                      variant: "destructive",
                      title: "Suppression impossible",
                      description: "Un créneau passé ne peut pas être supprimé.",
                    })
                    return
                  }
                  const effectiveFrom = occurrenceDateFromWeek(selectedWeekMonday, selectedSchedule.dayOfWeek)
                  void runDelete({ id: selectedSchedule.id, effectiveFrom })
                  setConfirmDeleteOpen(false)
                }}
                disabled={deleteMutation.isPending}
              >
                {deleteMutation.isPending ? "Suppression..." : "Supprimer le créneau"}
              </AlertDialogAction>
            ) : null}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Dialog choix de portée d'édition ─────────────────────────────── */}
      <Dialog open={scopeChoiceOpen} onOpenChange={setScopeChoiceOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Modifier ce cours</DialogTitle>
            <DialogDescription>
              Choisissez la portée de la modification pour ce créneau récurrent.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Button
              variant="outline"
              className="h-auto justify-start whitespace-normal py-3 text-left"
              onClick={() => chooseScopeAndEdit("this")}
            >
              <div className="flex flex-col items-start gap-0.5">
                <span className="text-sm font-medium">Cette occurrence uniquement</span>
                <span className="text-xs text-muted-foreground">
                  Seule la séance du jour choisi est modifiée. Les autres semaines restent intactes.
                </span>
              </div>
            </Button>
            <Button
              variant="outline"
              className="h-auto justify-start whitespace-normal py-3 text-left"
              onClick={() => chooseScopeAndEdit("this_and_following")}
            >
              <div className="flex flex-col items-start gap-0.5">
                <span className="text-sm font-medium">Cette occurrence et les suivantes</span>
                <span className="text-xs text-muted-foreground">
                  À partir de cette date, toutes les séances futures prennent les nouvelles valeurs.
                </span>
              </div>
            </Button>
            {selectedSchedule?.hasPastAttendance ? (
              <p className="rounded-md border border-dashed bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground">
                L'option « Toutes les occurrences » est verrouillée : ce cours a déjà été enseigné
                ({selectedSchedule.pastAttendanceCount} séance{selectedSchedule.pastAttendanceCount > 1 ? "s" : ""} passée{selectedSchedule.pastAttendanceCount > 1 ? "s" : ""}). L'historique doit être préservé.
              </p>
            ) : (
              <Button
                variant="outline"
                className="h-auto justify-start whitespace-normal py-3 text-left"
                onClick={() => chooseScopeAndEdit("all")}
              >
                <div className="flex flex-col items-start gap-0.5">
                  <span className="text-sm font-medium">Toutes les occurrences</span>
                  <span className="text-xs text-muted-foreground">
                    L'ensemble du créneau (passé compris) est mis à jour. Utiliser pour corriger une erreur.
                  </span>
                </div>
              </Button>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setScopeChoiceOpen(false)}>
              Annuler
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Dialog formulaire ────────────────────────────────────────────── */}
      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) {
            setEditingSchedule(null)
            setEditScope(null)
          }
        }}
      >
        {/* Audit F-T12-16 : sur téléphone, la fenêtre dépassait l'écran sans défiler (bouton d'envoi inatteignable). */}
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>{editingSchedule ? "Modifier un créneau" : "Ajouter un créneau"}</DialogTitle>
            <DialogDescription>Renseignez les informations nécessaires pour placer ce cours dans la semaine sélectionnée.</DialogDescription>
            {editingSchedule && editScope ? (
              <Badge variant="secondary" className="mt-2 w-fit">
                Portée :{" "}
                {editScope === "this"
                  ? "Cette occurrence uniquement"
                  : editScope === "this_and_following"
                    ? "Cette occurrence et les suivantes"
                    : "Toutes les occurrences"}
              </Badge>
            ) : null}
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="schedule-period">Période</Label>
              <Select value={formState.schedulePeriodId}
                onValueChange={(v) => setFormState((p) => ({ ...p, schedulePeriodId: v }))}>
                <SelectTrigger id="schedule-period"><SelectValue placeholder="Choisir une période" /></SelectTrigger>
                <SelectContent>
                  {formPeriodOptions.length === 0 ? (
                    <SelectItem value="__none__" disabled>
                      {activePeriodsQuery.isLoading ? "Chargement..." : "Aucune période active"}
                    </SelectItem>
                  ) : (
                    formPeriodOptions.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        ({p.validFrom} → {p.validTo})
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>

            {!editingSchedule ? (
              <div className="space-y-1">
                <Label id="schedule-recurrence-label">Type de créneau</Label>
                <RadioGroup
                  aria-labelledby="schedule-recurrence-label"
                  value={formState.recurrence ?? ""}
                  onValueChange={(v) =>
                    setFormState((p) => ({ ...p, recurrence: v as "recurring" | "one_shot" }))
                  }
                  className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                >
                  <label
                    htmlFor="recurrence-recurring"
                    className="flex cursor-pointer items-start gap-2 rounded-md border p-3 hover:bg-muted/40"
                  >
                    <RadioGroupItem value="recurring" id="recurrence-recurring" className="mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="text-sm font-medium leading-none">Récurrent</p>
                      <p className="text-xs text-muted-foreground">
                        Répété chaque semaine jusqu'à la fin de la période.
                      </p>
                    </div>
                  </label>
                  <label
                    htmlFor="recurrence-one-shot"
                    className="flex cursor-pointer items-start gap-2 rounded-md border p-3 hover:bg-muted/40"
                  >
                    <RadioGroupItem value="one_shot" id="recurrence-one-shot" className="mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="text-sm font-medium leading-none">Unique (rattrapage)</p>
                      <p className="text-xs text-muted-foreground">
                        Uniquement le jour choisi, sans répétition.
                      </p>
                    </div>
                  </label>
                </RadioGroup>
                {formState.recurrence === "one_shot" && formState.dayOfWeek ? (
                  <p className="text-[11px] text-muted-foreground">
                    Ce créneau apparaîtra uniquement le{" "}
                    {occurrenceDateFromWeek(selectedWeekMonday, Number(formState.dayOfWeek))}.
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="space-y-1">
              <Label htmlFor="schedule-teacher">Professeur</Label>
              <Select value={formState.teacherId}
                onValueChange={(v) => setFormState((p) => ({ ...p, teacherId: v, subject: "", subjectId: "", classId: "" }))}>
                <SelectTrigger id="schedule-teacher"><SelectValue placeholder="Choisir un professeur" /></SelectTrigger>
                <SelectContent>
                  {(data?.catalog.teachers ?? []).map((t) => (
                    <SelectItem key={t.id} value={t.id} disabled={isTeacherBlocked(t.id)}>
                      {withMatricule(t.name, t.matricule)}{isTeacherBlocked(t.id) ? " (bloqué)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="schedule-class">Classe</Label>
              <Select value={formState.classId}
                onValueChange={(v) => setFormState((p) => ({ ...p, classId: v, subject: "", subjectId: "" }))}>
                <SelectTrigger id="schedule-class"><SelectValue placeholder="Choisir une classe" /></SelectTrigger>
                <SelectContent>
                  {selectedTeacherClasses.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="schedule-subject">Matière</Label>
              {!formState.teacherId || !formState.classId ? (
                <Select disabled>
                  <SelectTrigger id="schedule-subject"><SelectValue placeholder="Sélectionnez un professeur et une classe" /></SelectTrigger>
                  <SelectContent />
                </Select>
              ) : selectedTeacherSubjects.length > 0 ? (
                <Select value={formState.subjectId}
                  onValueChange={(v) => setFormState((p) => ({
                    ...p, subjectId: v,
                    subject: selectedTeacherSubjects.find((item) => item.subjectId === v)?.subjectName ?? "",
                  }))}>
                  <SelectTrigger id="schedule-subject"><SelectValue placeholder="Choisir une matière" /></SelectTrigger>
                  <SelectContent>
                    {selectedTeacherSubjects.map((s) => (
                      <SelectItem key={s.subjectId} value={s.subjectId}>{s.subjectName}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <p className="text-sm text-amber-700">Aucune matière affectée pour cette classe. Configurez l’affectation du professeur.</p>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                {formState.recurrence === "one_shot" ? (
                  (() => {
                    // Cours unique : on choisit une DATE directement. On en déduit
                    // le jour de semaine et la semaine cible (la grille suit), au
                    // lieu de dépendre de la semaine déjà affichée.
                    const formPeriod = formPeriodOptions.find((p) => p.id === formState.schedulePeriodId)
                    const todayIso = toISODate(new Date())
                    const minDate = formPeriod
                      ? (formPeriod.validFrom > todayIso ? formPeriod.validFrom : todayIso)
                      : todayIso
                    const maxDate = formPeriod?.validTo
                    const currentDate = occurrenceDateFromWeek(selectedWeekMonday, Number(formState.dayOfWeek))
                    return (
                      <>
                        <Label htmlFor="one-shot-date">Date du cours</Label>
                        <Input
                          id="one-shot-date"
                          type="date"
                          value={currentDate}
                          min={minDate}
                          max={maxDate}
                          onChange={(event) => {
                            const picked = event.target.value
                            if (!picked) return
                            if (!isCivilDate(picked) || picked < minDate || Boolean(maxDate && picked > maxDate)) {
                              toast({ variant: "destructive", title: "Date invalide", description: "Choisissez une date réelle dans la période autorisée." })
                              return
                            }
                            const { weekMonday, dayOfWeek } = weekMondayAndDayFromDate(picked)
                            // Le modèle ne couvre que lundi→samedi (pas de cours le dimanche).
                            if (dayOfWeek === 7) {
                              toast({
                                variant: "destructive",
                                title: "Jour non autorisé",
                                description: "Aucun cours ne peut être planifié un dimanche.",
                              })
                              return
                            }
                            setSelectedWeekMonday(weekMonday)
                            setFormState((p) => ({ ...p, dayOfWeek: String(dayOfWeek) }))
                          }}
                        />
                      </>
                    )
                  })()
                ) : (
                  <>
                    <Label htmlFor="schedule-day">Jour</Label>
                    <Select value={formState.dayOfWeek}
                      onValueChange={(v) => setFormState((p) => ({ ...p, dayOfWeek: v }))}>
                      <SelectTrigger id="schedule-day"><SelectValue placeholder="Choisir un jour" /></SelectTrigger>
                      <SelectContent>
                        {DAYS.map((day) => (
                          <SelectItem key={day.value} value={String(day.value)}>{day.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="schedule-start-time">Début</Label>
                <Input id="schedule-start-time" type="text" inputMode="numeric" placeholder="07:15"
                  className="min-h-[48px]" value={formState.startTime} maxLength={5}
                  aria-invalid={!!formTimeErrors.startTime}
                  aria-describedby="schedule-start-time-error"
                  onChange={(event) => setFormState((p) => ({ ...p, startTime: event.target.value }))} />
                <p id="schedule-start-time-error" role="alert" className="text-xs text-destructive">
                  {formTimeErrors.startTime}
                </p>
              </div>
              <div className="space-y-1">
                <Label htmlFor="schedule-end-time">Fin</Label>
                <Input id="schedule-end-time" type="text" inputMode="numeric" placeholder="08:05"
                  className="min-h-[48px]" value={formState.endTime} maxLength={5}
                  aria-invalid={!!formTimeErrors.endTime}
                  aria-describedby="schedule-end-time-error"
                  onChange={(event) => setFormState((p) => ({ ...p, endTime: event.target.value }))} />
                <p id="schedule-end-time-error" role="alert" className="text-xs text-destructive">
                  {formTimeErrors.endTime}
                </p>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="schedule-room">Salle</Label>
              <Select value={formState.roomId}
                onValueChange={(v) => setFormState((p) => ({ ...p, roomId: v }))}>
                <SelectTrigger id="schedule-room"><SelectValue placeholder="Choisir une salle" /></SelectTrigger>
                <SelectContent>
                  {(data?.catalog.rooms ?? []).map((r) => (
                    <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)}>Annuler</Button>
            <Button onClick={() => void handleSubmit()}
              disabled={schoolYearFinished || schoolYearNotStarted || selectedWeekAfterSchoolYear || upsertMutation.isPending || !formState.schedulePeriodId || isTeacherBlocked(formState.teacherId) || !!formTimeErrors.startTime || !!formTimeErrors.endTime}>
              {upsertMutation.isPending ? "Enregistrement..." : editingSchedule ? "Enregistrer les modifications" : "Ajouter le créneau"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
    </>
  )
}
