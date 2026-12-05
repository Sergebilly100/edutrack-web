import { useCallback, useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useNavigate, useParams, useSearchParams } from "react-router-dom"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useToast } from "@/components/ui/use-toast"
import { countAbsencesToWatch } from "@/modules/teachers/detail/teacher-detail.helpers"
import { TeacherAttendanceTab } from "@/modules/teachers/detail/TeacherAttendanceTab"
import { TeacherDocumentsTab } from "@/modules/teachers/detail/TeacherDocumentsTab"
import { TeacherHeaderCard } from "@/modules/teachers/detail/TeacherHeaderCard"
import { TeacherInfosTab } from "@/modules/teachers/detail/TeacherInfosTab"
import { TeacherMonthSummaryCard } from "@/modules/teachers/detail/TeacherMonthSummaryCard"
import { TeacherWeekScheduleCard } from "@/modules/teachers/detail/TeacherWeekScheduleCard"
import { blockTeacher, getTeacherById, getTeacherMonthlyAttendance, unblockTeacher } from "@/modules/teachers/teachers.api"
import { ConfirmActionDialog, OfflineDisabledFieldset, PageLayout } from "@/shared/components"
import { BackIcon, WarningIcon } from "@/shared/components/icons"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { TourGuide } from "@/shared/components/TourGuide"
import { teacherDetailTourSteps } from "@/shared/lib/tour-steps"
import { getCurrentMonth } from "@/shared/utils/month"

type DetailTab = "presences" | "documents" | "infos"

export default function TeacherDetailPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { teacherId = "" } = useParams<{ teacherId: string }>()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const { hasPermission } = usePermissions()

  const [blockDialogOpen, setBlockDialogOpen] = useState(false)
  const [blockReason, setBlockReason] = useState("")
  const [detailTab, setDetailTab] = useState<DetailTab>("presences")
  const [infosDirty, setInfosDirty] = useState(false)
  const [editPhoneRequest, setEditPhoneRequest] = useState(0)
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null)
  const tour = useTourGuide("teacher-detail", true)

  const canManageTeacherDocuments = hasPermission("teachers.documents")
  const canViewSalary = hasPermission("salary.view")
  const canViewAttendance = hasPermission("teachers.attendance.view") || hasPermission("attendance.view")
  const canEditTeacher = hasPermission("teachers.edit")
  const canResetTeacherPassword = hasPermission("teachers.password.reset")
  const canToggleBlocked = hasPermission("teachers.block")

  const teacherQuery = useQuery({
    queryKey: ["teacher", teacherId],
    queryFn: () => getTeacherById(teacherId),
    enabled: teacherId.trim().length > 0,
  })

  // Même clé que la synthèse du mois : une seule requête alimente la synthèse et le compteur d'onglet.
  const currentMonth = useMemo(() => getCurrentMonth(), [])
  const currentMonthQuery = useQuery({
    queryKey: ["teacher", teacherId, "monthly-attendance", currentMonth],
    queryFn: () => getTeacherMonthlyAttendance(teacherId, currentMonth),
    enabled: teacherId.trim().length > 0 && canViewAttendance,
  })
  const absencesToWatch = currentMonthQuery.data ? countAbsencesToWatch(currentMonthQuery.data.rows, new Date()) : 0

  const closeBlockDialog = () => {
    setBlockDialogOpen(false)
    setBlockReason("")
  }

  const blockMutation = useMutation({
    mutationFn: (reason: string) => blockTeacher(teacherId, reason),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["teacher", teacherId] })
      await queryClient.invalidateQueries({ queryKey: ["teachers"] })
      toast({ title: "Professeur bloqué" })
      closeBlockDialog()
    },
    onError: () => toast({ title: "Erreur", description: "Impossible de bloquer le professeur", variant: "destructive" }),
  })

  const unblockMutation = useMutation({
    mutationFn: () => unblockTeacher(teacherId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["teacher", teacherId] })
      await queryClient.invalidateQueries({ queryKey: ["teachers"] })
      toast({ title: "Professeur débloqué" })
    },
    onError: () => toast({ title: "Erreur", description: "Impossible de débloquer le professeur", variant: "destructive" }),
  })

  /** Exécute l'action tout de suite, ou après confirmation si l'édition des infos a des modifications non enregistrées. */
  const leaveInfos = (action: () => void) => {
    if (infosDirty) {
      setPendingLeave(() => action)
      return
    }
    action()
  }

  const handleDirtyChange = useCallback((dirty: boolean) => setInfosDirty(dirty), [])

  if (!teacherId) {
    return <p className="p-4 text-sm text-red-600">Identifiant professeur manquant.</p>
  }

  if (teacherQuery.isLoading) {
    return (
      <div className="space-y-4 p-4 md:p-6" role="status">
        <p className="text-sm text-muted-foreground">Chargement…</p>
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (teacherQuery.isError || !teacherQuery.data) {
    return (
      <div className="p-4 md:p-6">
        <Alert variant="destructive">
          <AlertDescription>Professeur introuvable.</AlertDescription>
        </Alert>
      </div>
    )
  }

  const teacher = teacherQuery.data
  const returnTo = searchParams.get("returnTo")

  return (
    <>
      <TourGuide
        steps={teacherDetailTourSteps}
        run={tour.run}
        stepIndex={tour.stepIndex}
        onStepChange={tour.setStepIndex}
        onFinish={tour.markDone}
      />
      <PageLayout
        title="Détail professeur"
        subtitle={teacher.fullName}
        actions={
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => leaveInfos(() => (returnTo ? navigate(returnTo) : navigate(-1)))}
          >
            <BackIcon className="mr-2 h-4 w-4" />
            Retour
          </Button>
        }
      >
        <OfflineDisabledFieldset showNotice={false}>
          <div className="space-y-4">
            <TeacherHeaderCard
              teacher={teacher}
              canToggleBlocked={canToggleBlocked}
              canEditTeacher={canEditTeacher}
              isUnblocking={unblockMutation.isPending}
              onBlock={() => setBlockDialogOpen(true)}
              onUnblock={() => unblockMutation.mutate()}
              onAddPhone={() => {
                setDetailTab("infos")
                setEditPhoneRequest((value) => value + 1)
              }}
            />

            {teacher.isBlocked ? (
              <Alert variant="destructive">
                <WarningIcon className="h-4 w-4" />
                <AlertTitle>Professeur bloqué</AlertTitle>
                <AlertDescription>
                  {teacher.blockReason?.trim() || "Ce professeur est actuellement bloqué. Débloquez-le pour qu'il puisse de nouveau être affecté à l'emploi du temps."}
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-4 xl:grid-cols-[450px_minmax(0,1fr)] xl:items-start">
              <TeacherMonthSummaryCard teacherId={teacher.id} teacherType={teacher.type} canViewAttendance={canViewAttendance} canViewSalary={canViewSalary} />
              <div data-tour="teacher-detail-weekly-schedule" className="min-w-0">
                <TeacherWeekScheduleCard teacherId={teacher.id} canViewAttendance={canViewAttendance} />
              </div>
            </div>

            <Tabs
              value={detailTab}
              onValueChange={(value) => {
                const next = value as DetailTab
                if (next === detailTab) return
                if (detailTab === "infos") leaveInfos(() => setDetailTab(next))
                else setDetailTab(next)
              }}
              className="space-y-4"
            >
              <TabsList
                data-tour="teacher-detail-tabs"
                className={`grid h-auto min-h-12 w-full ${canManageTeacherDocuments ? "grid-cols-3" : "grid-cols-2"}`}
              >
                <TabsTrigger value="presences" className="min-h-11 gap-2">
                  Présences
                  {absencesToWatch > 0 ? (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">
                      {absencesToWatch}
                      <span className="sr-only"> absence(s) à regarder ce mois-ci</span>
                    </span>
                  ) : null}
                </TabsTrigger>
                {canManageTeacherDocuments ? <TabsTrigger value="documents" className="min-h-11">Documents</TabsTrigger> : null}
                <TabsTrigger value="infos" className="min-h-11">Infos</TabsTrigger>
              </TabsList>

              <TabsContent value="presences">
                <TeacherAttendanceTab teacherId={teacher.id} teacherType={teacher.type} canViewAttendance={canViewAttendance} />
              </TabsContent>
              {canManageTeacherDocuments ? (
                <TabsContent value="documents">
                  <TeacherDocumentsTab teacherId={teacher.id} />
                </TabsContent>
              ) : null}
              <TabsContent value="infos">
                <TeacherInfosTab
                  teacherId={teacher.id}
                  canEditTeacher={canEditTeacher}
                  canResetTeacherPassword={canResetTeacherPassword}
                  editPhoneRequest={editPhoneRequest}
                  onDirtyChange={handleDirtyChange}
                />
              </TabsContent>
            </Tabs>
          </div>

          <ConfirmActionDialog
            open={blockDialogOpen}
            onOpenChange={(open) => {
              if (!open && !blockMutation.isPending) closeBlockDialog()
            }}
            title="Bloquer le compte de ce professeur"
            description={`Vous allez bloquer ${teacher.fullName}. La raison du blocage est obligatoire.`}
            variant="destructive"
            confirmLabel="Confirmer le blocage"
            pendingLabel="Blocage..."
            isPending={blockMutation.isPending}
            disabled={blockReason.trim().length === 0}
            consequences={[
              "Il ne peut plus être affecté à de nouveaux créneaux de l'emploi du temps.",
              "Il n'apparaît plus dans le catalogue des professeurs de l'emploi du temps.",
              "Il est exclu des signaux du tableau de bord.",
              "Sa connexion n'est pas coupée : son compte reste actif.",
              "Action réversible : « Débloquer le compte » dans le menu Actions.",
            ]}
            onConfirm={() => blockMutation.mutate(blockReason.trim())}
          >
            <div className="space-y-2">
              <Label htmlFor="teacher-detail-block-reason">Raison du blocage</Label>
              <Input
                id="teacher-detail-block-reason"
                value={blockReason}
                onChange={(event) => setBlockReason(event.target.value)}
                placeholder="Ex. : dossier RH incomplet"
                className="placeholder:italic"
                data-testid="teacher-block-reason-input"
              />
            </div>
          </ConfirmActionDialog>

          <ConfirmActionDialog
            open={pendingLeave !== null}
            onOpenChange={(open) => {
              if (!open) setPendingLeave(null)
            }}
            title="Quitter sans enregistrer ?"
            description="Vous avez des modifications non enregistrées dans l'onglet Infos. Elles seront perdues."
            variant="destructive"
            confirmLabel="Quitter sans enregistrer"
            cancelLabel="Rester"
            onConfirm={() => {
              const action = pendingLeave
              setPendingLeave(null)
              setInfosDirty(false)
              action?.()
            }}
          />
        </OfflineDisabledFieldset>
      </PageLayout>
    </>
  )
}
