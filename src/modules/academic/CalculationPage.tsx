import { formatPersonName } from "@/shared/utils/person-name"
import { AideButton } from "@/shared/aide/AideButton"
import { TeacherNotificationBell } from "@/shared/components/layout/TeacherNotificationBell"
import { TourGuide } from "@/shared/components/TourGuide"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { teacherCalculationTourSteps } from "@/shared/lib/tour-steps"
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/components/ui/use-toast";
import { invalidateAcademicReportScope } from "./academic-report-cache";
import { type StudentItem } from "@/modules/students/students.api";
import { listClassRoster } from "./class-roster";
import { EmptyState } from "@/shared/components/EmptyState";
import { StatusBadge } from "@/shared/components/StatusBadge";
import {
  fetchEvaluationsScope,
  fetchTeacherAcademicContext,
  markSubjectCompleted,
  type EvaluationWithGrades,
  type GradeAdjustment,
} from "./academic.api";
import { adjustmentStatus, studentPointsOn } from "./spontaneous-grade.logic";
import { describePointsAdjustment, retainedScore, sumPoints } from "@/shared/lib/grade-points";
import { statusToneText } from "@/shared/utils/status-tone";
import { cn } from "@/lib/utils";
import { OfflineIndicator } from "@/shared/components/OfflineIndicator";
import { InstallPwaCard } from "@/shared/pwa/InstallPwaCard"

// Moyenne enregistrée par le serveur (arrondie au millième), affichée au centième comme le bulletin.
const formatAverage = (average: number | null | undefined) =>
  average === null || average === undefined ? "-" : average.toFixed(2).replace(".", ",");

export default function CalculationPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const tour = useTourGuide("teacher-calculation", true);
  const [searchParams] = useSearchParams();
  const classId = searchParams.get("classId") ?? "";
  const gradingPeriodId = searchParams.get("gradingPeriodId") ?? "";
  const subjectId = searchParams.get("subjectId") ?? "";
  const [currentStep, setCurrentStep] = useState<2 | 3>(2);
  const [detailsStudentId, setDetailsStudentId] = useState<string | null>(null);
  const [confirmValidation, setConfirmValidation] = useState(false);

  const contextQuery = useQuery({
    queryKey: ["academic", "teacher-context"],
    queryFn: fetchTeacherAcademicContext,
  });
  const scopeQuery = useQuery({
    queryKey: ["evaluations-scope", classId, gradingPeriodId],
    queryFn: () => fetchEvaluationsScope(classId, gradingPeriodId),
    enabled: Boolean(classId) && Boolean(gradingPeriodId),
  });
  const studentsQuery = useQuery({
    queryKey: ["students-list", classId],
    queryFn: () => listClassRoster(classId),
    enabled: Boolean(classId),
  });
  const subject = scopeQuery.data?.subjects.find(
    (item) => item.id === subjectId,
  );
  const completion = scopeQuery.data?.completion.find(
    (item) => item.subjectId === subjectId,
  );
  const preparation = scopeQuery.data?.preparation?.find((item) => item.subjectId === subjectId);
  const averagesUrl = `/academic/notes?tab=moyennes&classId=${encodeURIComponent(classId)}&gradingPeriodId=${encodeURIComponent(gradingPeriodId)}`;
  const selectedClass = contextQuery.data?.classes.find(
    (item) => item.id === classId,
  );
  const period = contextQuery.data?.gradingPeriods.find(
    (item) => item.id === gradingPeriodId,
  );
  const evaluations = useMemo(
    () =>
      (scopeQuery.data?.evaluations ?? []).filter(
        (item) => item.subjectId === subjectId,
      ),
    [scopeQuery.data?.evaluations, subjectId],
  );
  const students = studentsQuery.data?.data ?? [];
  const adjustments = useMemo(
    () => (scopeQuery.data?.adjustments ?? []).filter((item) => item.subjectId === subjectId),
    [scopeQuery.data?.adjustments, subjectId],
  );
  const scheduledEvaluations = [...evaluations]
    .filter((evaluation) => evaluation.type === "scheduled")
    .sort((left, right) => (left.evaluationDate ?? "").localeCompare(right.evaluationDate ?? ""));
  const averageByStudent = new Map(
    (scopeQuery.data?.averages ?? [])
      .filter((item) => item.subjectId === subjectId)
      .map((item) => [item.studentId, item.average]),
  );
  const detailsStudent =
    students.find((student) => student.id === detailsStudentId) ?? null;

  useEffect(() => {
    if (completion?.status === "completed") setCurrentStep(3);
  }, [completion?.status]);

  const validateMutation = useMutation({
    mutationFn: () =>
      markSubjectCompleted({
        classId,
        subjectId,
        gradingPeriodId,
        status: "completed",
      }),
    onSuccess: async () => {
      await invalidateAcademicReportScope(queryClient, classId, gradingPeriodId);
      setCurrentStep(3);
      setConfirmValidation(false);
      toast({ title: "Moyennes validées et transmises à l’administration" });
    },
    onError: (error) =>
      toast({
        title: "Validation impossible",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      }),
  });
  if (!classId || !gradingPeriodId || !subjectId)
    return (
      <EmptyState
        title="Calcul non défini"
        description="Choisissez une classe, une période et une matière depuis Moyennes."
        action={{
          label: "Retour aux moyennes",
          onClick: () => navigate(averagesUrl),
        }}
      />
    );
  if (scopeQuery.isLoading || studentsQuery.isLoading)
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Chargement du calcul…
      </p>
    );
  if (scopeQuery.isError || studentsQuery.isError || !subject || !completion || !preparation)
    return (
      <EmptyState
        title="Calcul indisponible"
        description="Vérifiez la classe, la matière et la période choisies depuis Moyennes."
        action={{
          label: "Retour aux moyennes",
          onClick: () => navigate(averagesUrl),
        }}
      />
    );
  if (!completion.calculationStarted)
    return (
      <EmptyState
        title="Saisie encore ouverte"
        description={preparation.reasons.includes("SCHOOL_YEAR_CLOSED") ? "Cette année scolaire est clôturée." : preparation.reasons.includes("CLASS_INACTIVE") ? "Cette classe est inactive." : preparation.reasons.includes("PERIOD_CLOSED") ? "Cette classe et cette période sont clôturées." : preparation.reasons.includes("NO_EVALUATIONS") ? "Programmez au moins une évaluation depuis Évaluations." : preparation.missingGrades > 0 ? `${preparation.missingGrades} note(s) manquante(s) avant le calcul.` : preparation.reasons.includes("ADJUSTMENTS_PENDING") ? `${preparation.pendingAdjustments ?? 0} bonus / malus en attente d’un devoir : rattachez-les ou annulez-les depuis Évaluations.` : "Démarrez le calcul de cette matière depuis Moyennes."}
        action={{
          label: "Retour aux moyennes",
          onClick: () => navigate(averagesUrl),
        }}
      />
    );

  const editable = completion.status !== "completed" && !scopeQuery.data?.periodState?.isClosed;
  return (
    <>
      <OfflineIndicator />
      <TourGuide steps={teacherCalculationTourSteps} run={tour.run} stepIndex={tour.stepIndex} onStepChange={tour.setStepIndex} onFinish={tour.markDone} />
      <InstallPwaCard
        audience="user"
        headline="Installez IvoirEdu pour pointer plus vite"
        className="!mb-4 !mt-0"
      />
      <div className="space-y-6 md:px-6 md:py-8">
        <header className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <Button variant="ghost" className="min-h-12 px-0 py-0" asChild>
              <Link
                to={averagesUrl}>
                <ArrowLeft className="mr-2 h-4 w-4" />
                Retour aux moyennes
              </Link>
            </Button>
            <div className="flex shrink-0 items-center gap-2">
              <AideButton compact />
              <TeacherNotificationBell />
            </div>
          </div>
          <div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">
                Calcul des moyennes
              </h1>
              <div className="text-sm text-muted-foreground" data-tour="calc-context">
                {selectedClass?.name ?? "Classe"} · {subject.name} ·{" "}
                {period?.label ?? "Période"} &nbsp;
                {completion.status === "completed"
                  ? <StatusBadge tone="success">Moyennes validées</StatusBadge>
                  : <StatusBadge tone="info">Calcul en cours</StatusBadge>}
              </div>
            </div>
          </div>
        </header>
        <ol data-tour="calc-steps" className="grid grid-cols-3 gap-2 text-center text-xs" aria-label="Étapes de calcul" >
          <li className="rounded-lg border p-2 text-muted-foreground">
            1. Notes saisies
          </li>
          <li
            className={
              currentStep === 2
                ? "rounded-lg bg-primary p-2 font-medium text-primary-foreground"
                : "rounded-lg border p-2 text-muted-foreground"
            } >
            2. Notes par élève
          </li>
          <li
            className={
              currentStep === 3
                ? "rounded-lg bg-primary p-2 font-medium text-primary-foreground"
                : "rounded-lg border p-2 text-muted-foreground"
            }
          >
            3. Moyennes
          </li>
        </ol>
        {completion.status === "completed" || scopeQuery.data?.periodState?.isClosed ? (
          <Card className="shadow-sm !mt-3">
            <CardContent className="flex gap-3 p-4 text-xs">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-green-600" />
              {scopeQuery.data?.periodState?.isClosed
                ? "Cette classe et cette période sont clôturées. Une correction approuvée par la direction peut les rouvrir."
                : "Cette matière est validée. Les moyennes et le détail des notes restent consultables."}
            </CardContent>
          </Card>
        ) : null}
        {currentStep === 2 ? (
          <Card data-tour="calc-notes" className="shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle>Notes de {subject.name}</CardTitle>
              <CardDescription>
                Le détail des évaluations et des notes est disponible pour chaque
                élève.
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Élève</TableHead>
                    <TableHead>Notes, par date d’évaluation</TableHead>
                    <TableHead className="text-right">Détail</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {students.map((student) => (
                    <TableRow key={student.id}>
                      <TableCell className="font-medium">
                        <StudentName student={student} />
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {/* Le relevé : chaque note dans l'ordre des évaluations, pour contrôler avant de valider. */}
                        {studentScores(scheduledEvaluations, student.id, adjustments)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-6"
                          onClick={() => setDetailsStudentId(student.id)}
                          aria-label={`Consulter les notes de ${formatPersonName({ lastName: student.lastName, firstName: student.firstName })}`}
                        >
                          <Eye className=" h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        ) : (
          <Card data-tour="calc-averages" className="shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle>Moyennes de {subject.name}</CardTitle>
              <CardDescription>
                Consultez les résultats académiques de chaque élève.
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Élève</TableHead>
                    <TableHead>Moyenne / 20</TableHead>
                    <TableHead className="text-right">Détail</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {students.map((student) => (
                    <TableRow key={student.id} >
                      <TableCell className="font-medium px-2 py-2" pNone="true">
                        <StudentName student={student} />
                      </TableCell>
                      <TableCell className="font-medium px-2 py-2" pNone="true">
                        {formatAverage(averageByStudent.get(student.id))}
                      </TableCell>
                      <TableCell className="text-right px-2 py-2"  pNone="true">
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-6"
                          onClick={() => setDetailsStudentId(student.id)}
                          aria-label={`Consulter les notes de ${formatPersonName({ lastName: student.lastName, firstName: student.firstName })}`}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
        {editable && currentStep === 2 ? (
          <div className="sticky bottom-0 space-y-2 border-t bg-background/95 py-3">
            <Button type="button" className="min-h-6 w-full" onClick={() => setCurrentStep(3)}>
              Voir les moyennes par élève
            </Button>
          </div>
        ) : null}
        {editable && currentStep === 3 ? (
          <div className="sticky bottom-0 space-y-2 border-t bg-background/95 py-3">
            <Button
              type="button"
              variant="outline"
              className="min-h-6 w-full"
              onClick={() => setCurrentStep(2)}
            >
              Revenir aux notes par élève
            </Button>
            <Button
              type="button"
              className="min-h-6 w-full"
              data-tour="calc-validate"
              disabled={validateMutation.isPending || !preparation.canFinalize}
              onClick={() => setConfirmValidation(true)}
            >
              {validateMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              Valider mes moyennes de {subject.name}
            </Button>
            {!preparation.canFinalize ? (
              <p className="text-center text-xs text-muted-foreground">
                {preparation.missingGrades > 0 ? `${preparation.missingGrades} note(s) manquante(s) avant la validation.` : preparation.reasons.includes("ADJUSTMENTS_PENDING") ? `${preparation.pendingAdjustments ?? 0} bonus / malus en attente d’un devoir : rattachez-les ou annulez-les depuis Évaluations.` : preparation.reasons.includes("NO_EVALUATIONS") ? "Programmez au moins une évaluation depuis Évaluations." : preparation.reasons.includes("SCHOOL_YEAR_CLOSED") ? "Cette année scolaire est clôturée." : preparation.reasons.includes("CLASS_INACTIVE") ? "Cette classe est inactive." : preparation.reasons.includes("PERIOD_CLOSED") ? "Cette classe et cette période sont clôturées." : "La validation est indisponible pour cette matière."}
              </p>
            ) : null}
            <p className="text-center text-xs text-muted-foreground">
              Après validation, les moyennes restent consultables mais ne sont
              plus modifiables.
            </p>
          </div>
        ) : null}
        <AlertDialog open={confirmValidation} onOpenChange={setConfirmValidation}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Valider définitivement les moyennes de {subject.name} ?</AlertDialogTitle>
              <AlertDialogDescription>
                Les moyennes de {students.length} élève{students.length > 1 ? "s" : ""} seront transmises à l’administration.
                Ensuite, plus aucune note de {subject.name} ne pourra être ajoutée, modifiée ou supprimée pour cette période,
                sauf correction approuvée par la direction.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="min-h-12">Vérifier encore</AlertDialogCancel>
              <Button type="button" className="min-h-12" disabled={validateMutation.isPending} onClick={() => validateMutation.mutate()}>
                {validateMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Valider définitivement
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <StudentNotesDialog
          student={detailsStudent}
          evaluations={evaluations}
          adjustments={adjustments}
          onOpenChange={(open) => !open && setDetailsStudentId(null)}
        />
      </div>
    </>
  );
}

const formatScore = (score: number) => score.toLocaleString("fr-FR", { maximumFractionDigits: 2 })

/** Relevé d'un élève : note retenue de chaque devoir ; « 14 (12 +2) » quand un bonus / malus s'y applique. */
function studentScores(evaluations: EvaluationWithGrades[], studentId: string, adjustments: GradeAdjustment[]) {
  if (evaluations.length === 0) return "-"
  return evaluations.map((evaluation) => {
    const grade = evaluation.grades.find((item) => item.studentId === studentId)
    if (!grade) return "-"
    const points = studentPointsOn(adjustments, evaluation.id, studentId)
    if (points.length === 0) return formatScore(grade.score)
    const total = sumPoints(points)
    return `${formatScore(retainedScore(grade.score, grade.maxScore, points))} (${formatScore(grade.score)} ${total >= 0 ? "+" : "−"}${formatScore(Math.abs(total))})`
  }).join(" · ")
}

function StudentName({ student }: { student: StudentItem }) {
  return <>
    {formatPersonName({ lastName: student.lastName, firstName: student.firstName })}
    {student.matricule ? <span className="block text-xs font-normal text-muted-foreground">{student.matricule}</span> : null}
  </>
}

function StudentNotesDialog({
  student,
  evaluations,
  adjustments,
  onOpenChange,
}: {
  student: StudentItem | null;
  evaluations: EvaluationWithGrades[];
  adjustments: GradeAdjustment[];
  onOpenChange: (open: boolean) => void;
}) {
  const studentAdjustments = adjustments.filter((item) => item.studentId === student?.id);
  const labelOf = new Map(evaluations.map((evaluation) => [evaluation.id, evaluation.label]));
  const scheduled = evaluations
    .filter((evaluation) => evaluation.type === "scheduled")
    .flatMap((evaluation) =>
      evaluation.grades
        .filter((grade) => grade.studentId === student?.id)
        .map((grade) => {
          const points = studentAdjustments.filter((item) => item.evaluationId === evaluation.id).map((item) => item.points);
          return {
            key: evaluation.id,
            label: evaluation.label,
            coefficient: evaluation.coefficient,
            value: `${formatScore(grade.score)}/${grade.maxScore}`,
            retained: points.length > 0 ? `${formatScore(retainedScore(grade.score, grade.maxScore, points))}/${grade.maxScore} retenu` : null,
            comment: null,
            tone: "neutral" as const,
          };
        }),
    );
  const spontaneousScores = evaluations
    .filter((evaluation) => evaluation.type === "spontaneous")
    .flatMap((evaluation) =>
      evaluation.grades
        .filter((grade) => grade.studentId === student?.id)
        .map((grade) => ({
          key: evaluation.id,
          label: `Note sur 20 du ${evaluation.evaluationDate ? new Intl.DateTimeFormat("fr-FR").format(new Date(`${evaluation.evaluationDate}T00:00:00`)) : "cours"}`,
          coefficient: evaluation.coefficient,
          value: `${formatScore(grade.score)}/${grade.maxScore}`,
          retained: null,
          comment: grade.comment,
          tone: "neutral" as const,
        })),
    );
  const bonuses = studentAdjustments.map((adjustment) => {
    const status = adjustmentStatus(adjustment);
    const points = describePointsAdjustment(adjustment.points);
    return {
      key: adjustment.id,
      label: status === "applied" ? `Sur « ${labelOf.get(adjustment.evaluationId ?? "") ?? "devoir"} »`
        : status === "pending" ? "En attente du prochain devoir" : "Ancienne note, comptée sur la moyenne",
      coefficient: undefined,
      value: points.text,
      retained: null,
      comment: adjustment.reason,
      tone: points.tone,
    };
  });
  return (
    <Dialog open={Boolean(student)} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-2xl overflow-y-auto rounded-lg p-0 sm:w-full gap-0">
        <DialogHeader className="border-b px-5 py-5 text-left sm:px-6">
          <DialogTitle>
            Notes de{" "}
            {student ? `${formatPersonName({ lastName: student.lastName, firstName: student.firstName })}` : "l’élève"}
          </DialogTitle>
          <DialogDescription>
            Détail des notes retenues pour la moyenne.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-5 px-5 py-5 sm:grid-cols-2 sm:px-6">
          <NotesList title="Devoirs" items={scheduled} empty="Aucune note de devoir." />
          {/* Les notes spontanées n'apparaissent que si l'élève en a reçu. */}
          {spontaneousScores.length > 0 || bonuses.length > 0 ? (
            <div className="space-y-5">
              {spontaneousScores.length > 0 ? <NotesList title="Notes spontanées sur 20" items={spontaneousScores} empty="" /> : null}
              {bonuses.length > 0 ? <NotesList title="Bonus / malus" items={bonuses} empty="" /> : null}
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function NotesList({
  title,
  items,
  empty,
}: {
  title: string;
  items: Array<{
    key: string;
    label: string;
    value: string;
    retained: string | null;
    comment: string | null;
    coefficient?: number;
    tone: "success" | "danger" | "neutral";
  }>;
  empty: string;
}) {
  return (
    <div>
      <p className="mb-2 font-medium">{title}</p>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {items.map((item) => (
            <li key={item.key}>
              <span className={cn("font-medium tabular-nums", statusToneText[item.tone])}>{item.value}</span>
              {item.retained ? <span className="font-semibold tabular-nums"> → {item.retained}</span> : null}
              <span className="text-muted-foreground">
                {" "}
                · {item.label}
                {item.coefficient ? ` · coef. ${item.coefficient}` : ""}
              </span>
              {item.comment ? (
                <span className="block text-muted-foreground">
                  Justificatif : {item.comment}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
