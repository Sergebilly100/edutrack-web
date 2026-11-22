import { formatInitials, formatPersonName } from "@/shared/utils/person-name"
import { AideButton } from "@/shared/aide/AideButton"
import { TeacherNotificationBell } from "@/shared/components/layout/TeacherNotificationBell"
import { TourGuide } from "@/shared/components/TourGuide"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { teacherCalculationTourSteps } from "@/shared/lib/tour-steps"
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Loader2,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useToast } from "@/components/ui/use-toast";
import { invalidateAcademicReportScope } from "./academic-report-cache";
import { type StudentItem } from "@/modules/students/students.api";
import { classRosterQueryKey, listClassRoster } from "./class-roster";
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
import { AverageFilters, AverageRow, CalculationSteps, ClassStatsCard, StudentSheet, ValidationSheet, type AverageRowData } from "./components/CalculationParts";
import { computeClassStats, filterAverages, rankAverages, studentEvaluationSeries, studentPeriodTrend, type AverageFilter } from "./averages-overview.logic";
import { InstallPwaCard } from "@/shared/pwa/InstallPwaCard"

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
  const [averageFilter, setAverageFilter] = useState<AverageFilter>("all");

  const contextQuery = useQuery({
    queryKey: ["academic", "teacher-context"],
    queryFn: fetchTeacherAcademicContext,
  });
  const scopeQuery = useQuery({
    queryKey: ["evaluations-scope", classId, gradingPeriodId],
    queryFn: () => fetchEvaluationsScope(classId, gradingPeriodId),
    enabled: Boolean(classId) && Boolean(gradingPeriodId),
  });
  // Périodes de l'année jusqu'à la courante : leurs moyennes enregistrées donnent l'évolution (T1, T1 vs T2, …).
  const periodsOfContext = contextQuery.data?.gradingPeriods ?? [];
  const currentPeriod = periodsOfContext.find((item) => item.id === gradingPeriodId);
  const trendPeriods = currentPeriod
    ? periodsOfContext
      .filter((item) => item.schoolYearId === currentPeriod.schoolYearId && item.startDate <= currentPeriod.startDate)
      .sort((left, right) => left.startDate.localeCompare(right.startDate))
    : [];
  const trendQueries = useQueries({
    queries: trendPeriods.map((period) => ({
      queryKey: ["evaluations-scope", classId, period.id],
      queryFn: () => fetchEvaluationsScope(classId, period.id),
      enabled: Boolean(classId) && currentStep === 3 && trendPeriods.length > 1,
      staleTime: 60_000,
    })),
  });
  const studentsQuery = useQuery({
    queryKey: classRosterQueryKey(classId, true),
    queryFn: () => listClassRoster(classId, true),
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
  const rankedRows = rankAverages<AverageRowData>(
    students.map((student) => ({
      studentId: student.id,
      fullName: formatPersonName({ lastName: student.lastName, firstName: student.firstName }),
      matricule: student.matricule ?? null,
      average: averageByStudent.get(student.id) ?? null,
      rank: null,
      rankTied: false,
    })),
  );
  const averageValues = rankedRows.flatMap((row) => (row.average === null ? [] : [row.average]));
  const classStats = computeClassStats(averageValues);
  const visibleRows = filterAverages(rankedRows, averageFilter);
  // Navigation de la fiche élève : l'ordre affiché à l'écran (classement à l'étape 3, liste de la classe à l'étape 2).
  const navRows = currentStep === 3 ? visibleRows : students.map((student) => rankedRows.find((row) => row.studentId === student.id)!);
  const detailsStudent = students.find((student) => student.id === detailsStudentId) ?? null;
  const detailsIndex = navRows.findIndex((row) => row.studentId === detailsStudentId);
  const stepStudent = (delta: 1 | -1) => {
    const target = navRows[detailsIndex + delta];
    if (target) setDetailsStudentId(target.studentId);
  };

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
  const missingStudents = rankedRows.filter((row) => row.average === null).map((row) => row.fullName);
  const detailsRow = rankedRows.find((row) => row.studentId === detailsStudentId) ?? null;
  const footerClass = "sticky bottom-0 -mx-4 border-t bg-background/95 px-4 py-2 backdrop-blur";
  return (
    <>
      <OfflineIndicator />
      <TourGuide steps={teacherCalculationTourSteps} run={tour.run} stepIndex={tour.stepIndex} onStepChange={tour.setStepIndex} onFinish={tour.markDone} />
      <InstallPwaCard
        audience="user"
        headline="Installez IvoirEdu pour pointer plus vite"
        className="!mb-4 !mt-0"
      />
      <div className="space-y-4">
        <header className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Button variant="ghost" className="-ml-2 min-h-12 px-2 text-sm font-semibold" asChild>
              <Link to={averagesUrl}>
                <ArrowLeft className="mr-1.5 h-4 w-4" />
                Retour aux moyennes
              </Link>
            </Button>
            <div className="flex shrink-0 items-center gap-2">
              <AideButton compact />
              <TeacherNotificationBell />
            </div>
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Calcul des moyennes</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground" data-tour="calc-context">
              <span>{selectedClass?.name ?? "Classe"} · {subject.name} · {period?.label ?? "Période"}</span>
              {completion.status === "completed"
                ? <StatusBadge tone="success">Moyennes validées</StatusBadge>
                : <StatusBadge tone="info">Calcul en cours</StatusBadge>}
            </div>
          </div>
        </header>
        <CalculationSteps current={currentStep} />
        {completion.status === "completed" || scopeQuery.data?.periodState?.isClosed ? (
          <div className="flex gap-2 rounded-lg border bg-card p-3 text-xs shadow-sm">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
            {scopeQuery.data?.periodState?.isClosed
              ? "Cette classe et cette période sont clôturées. Une correction approuvée par la direction peut les rouvrir."
              : "Cette matière est validée. Les moyennes et le détail des notes restent consultables."}
          </div>
        ) : null}
        {currentStep === 2 ? (
          <section data-tour="calc-notes" className="space-y-3">
            <div>
              <h2 className="text-base font-semibold">Notes de {subject.name}</h2>
              <p className="text-xs text-muted-foreground">Touchez un élève pour voir le détail de ses notes.</p>
            </div>
            <div className="divide-y overflow-hidden rounded-lg border bg-card shadow-sm">
              {students.map((student) => {
                const fullName = formatPersonName({ lastName: student.lastName, firstName: student.firstName });
                const chips = studentNoteChips(scheduledEvaluations, student.id, adjustments);
                return (
                  <Button
                    key={student.id}
                    type="button"
                    variant="ghost"
                    aria-label={`Consulter les notes de ${fullName}`}
                    className="h-auto min-h-14 w-full justify-start gap-3 whitespace-normal rounded-none px-4 py-3 text-left font-normal"
                    onClick={() => setDetailsStudentId(student.id)}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center self-start rounded-full bg-blue-50 text-xs font-semibold text-blue-700 dark:bg-blue-950/50 dark:text-blue-200" aria-hidden="true">{formatInitials(student)}</span>
                    <span className="min-w-0 flex-1 space-y-1.5">
                      <span className="block truncate text-sm font-semibold">{fullName}{student.matricule ? <span className="font-normal text-muted-foreground"> · {student.matricule}</span> : null}</span>
                      <span className="flex flex-wrap gap-1.5">
                        {chips.length === 0 ? <span className="text-xs text-muted-foreground">Aucune note</span> : chips.map((chip) => (
                          <span key={chip.key} className="inline-flex items-baseline gap-1 rounded-md bg-muted px-2 py-0.5 text-xs tabular-nums">
                            <span className="font-semibold">{chip.value}</span>
                            {chip.day ? <span className="text-muted-foreground">{chip.day}</span> : null}
                          </span>
                        ))}
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 self-center text-muted-foreground" aria-hidden="true" />
                  </Button>
                );
              })}
            </div>
          </section>
        ) : (
          <div data-tour="calc-averages" className="space-y-4">
            {classStats ? <ClassStatsCard stats={classStats} values={averageValues} /> : null}
            <AverageFilters
              filter={averageFilter}
              onChange={setAverageFilter}
              counts={{ all: rankedRows.length, below: filterAverages(rankedRows, "below").length, missing: missingStudents.length }}
            />
            {visibleRows.length === 0 ? (
              <EmptyState title="Aucun élève dans ce filtre" description="Choisissez « Tous » pour revoir la classe." classNameRendu="py-6" icon="none" />
            ) : (
              <div className="divide-y overflow-hidden rounded-lg border bg-card shadow-sm">
                {visibleRows.map((row) => <AverageRow key={row.studentId} row={row} onOpen={() => setDetailsStudentId(row.studentId)} />)}
              </div>
            )}
          </div>
        )}
        {editable && currentStep === 2 ? (
          <div className={footerClass}>
            <Button type="button" className="min-h-12 w-full text-sm font-semibold" onClick={() => setCurrentStep(3)}>
              Voir les moyennes par élève
            </Button>
          </div>
        ) : null}
        {editable && currentStep === 3 ? (
          <div className={cn(footerClass, "space-y-1")}>
            <div className="grid grid-cols-[auto_1fr] gap-3">
              <Button type="button" variant="outline" className="min-h-12 px-4 text-sm" aria-label="Revenir aux notes par élève" onClick={() => setCurrentStep(2)}>
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                className="min-h-12 text-sm font-semibold"
                data-tour="calc-validate"
                aria-label={`Valider mes moyennes de ${subject.name}`}
                disabled={validateMutation.isPending || !preparation.canFinalize}
                onClick={() => setConfirmValidation(true)}
              >
                {validateMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Valider mes moyennes
              </Button>
            </div>
            {!preparation.canFinalize ? (
              <p className="text-center text-xs text-muted-foreground">
                {preparation.missingGrades > 0 ? `${preparation.missingGrades} note(s) manquante(s) avant la validation.` : preparation.reasons.includes("ADJUSTMENTS_PENDING") ? `${preparation.pendingAdjustments ?? 0} bonus / malus en attente d’un devoir : rattachez-les ou annulez-les depuis Évaluations.` : preparation.reasons.includes("NO_EVALUATIONS") ? "Programmez au moins une évaluation depuis Évaluations." : preparation.reasons.includes("SCHOOL_YEAR_CLOSED") ? "Cette année scolaire est clôturée." : preparation.reasons.includes("CLASS_INACTIVE") ? "Cette classe est inactive." : preparation.reasons.includes("PERIOD_CLOSED") ? "Cette classe et cette période sont clôturées." : "La validation est indisponible pour cette matière."}
              </p>
            ) : null}
          </div>
        ) : null}
        <ValidationSheet
          open={confirmValidation}
          onOpenChange={setConfirmValidation}
          subjectName={subject.name}
          studentCount={students.length}
          withAverage={averageValues.length}
          missingStudents={missingStudents}
          isPending={validateMutation.isPending}
          onConfirm={() => validateMutation.mutate()}
        />
        <StudentNotesDialog
          student={detailsStudent}
          row={detailsRow}
          position={detailsIndex}
          total={navRows.length}
          classHeadcount={students.length}
          onStep={stepStudent}
          showResults={currentStep === 3}
          trendPeriods={trendPeriods}
          trendAverages={Object.fromEntries(trendPeriods.map((period, index) => [
            period.id,
            trendQueries[index]?.data?.averages?.filter((item) => item.subjectId === subjectId),
          ]))}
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
function studentNoteChips(evaluations: EvaluationWithGrades[], studentId: string, adjustments: GradeAdjustment[]) {
  return evaluations.map((evaluation) => {
    const grade = evaluation.grades.find((item) => item.studentId === studentId)
    const day = evaluation.evaluationDate ? new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit" }).format(new Date(`${evaluation.evaluationDate}T00:00:00`)) : ""
    if (!grade) return { key: evaluation.id, day, value: "–" }
    const points = studentPointsOn(adjustments, evaluation.id, studentId)
    if (points.length === 0) return { key: evaluation.id, day, value: formatScore(grade.score) }
    const total = sumPoints(points)
    return { key: evaluation.id, day, value: `${formatScore(retainedScore(grade.score, grade.maxScore, points))} (${formatScore(grade.score)} ${total >= 0 ? "+" : "−"}${formatScore(Math.abs(total))})` }
  })
}

function StudentName({ student }: { student: StudentItem }) {
  return <>
    {formatPersonName({ lastName: student.lastName, firstName: student.firstName })}
    {student.matricule ? <span className="block text-xs font-normal text-muted-foreground">{student.matricule}</span> : null}
  </>
}

function StudentNotesDialog({
  student,
  row,
  position,
  total,
  classHeadcount,
  onStep,
  showResults,
  trendPeriods,
  trendAverages,
  evaluations,
  adjustments,
  onOpenChange,
}: {
  student: StudentItem | null;
  row: AverageRowData | null;
  position: number;
  total: number;
  classHeadcount: number;
  onStep: (delta: 1 | -1) => void;
  showResults: boolean;
  trendPeriods: Array<{ id: string; label: string }>;
  trendAverages: Record<string, Array<{ studentId: string; average: number }> | undefined>;
  evaluations: EvaluationWithGrades[];
  adjustments: GradeAdjustment[];
  onOpenChange: (open: boolean) => void;
}) {
  const studentAdjustments = adjustments.filter((item) => item.studentId === student?.id);
  const series = student && showResults
    ? studentEvaluationSeries(
      evaluations.filter((evaluation) => evaluation.type === "scheduled"),
      student.id,
      (evaluationId, score, maxScore) => retainedScore(score, maxScore, studentPointsOn(adjustments, evaluationId, student.id)),
    )
    : [];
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
    <StudentSheet open={Boolean(student)} onOpenChange={onOpenChange} row={row} position={position} total={total} classHeadcount={classHeadcount} onStep={onStep} showResults={showResults} series={series} trend={student ? studentPeriodTrend(trendPeriods, trendAverages, student.id) : []}>
      <div className="grid gap-4 sm:grid-cols-2">
        <NotesList title="Évaluations" items={scheduled} empty="Aucune note de devoir." />
        {/* Les notes spontanées n'apparaissent que si l'élève en a reçu. */}
        {spontaneousScores.length > 0 || bonuses.length > 0 ? (
          <div className="space-y-4">
            {spontaneousScores.length > 0 ? <NotesList title="Notes spontanées sur 20" items={spontaneousScores} empty="" /> : null}
            {bonuses.length > 0 ? <NotesList title="Bonus / malus" items={bonuses} empty="" /> : null}
          </div>
        ) : null}
      </div>
    </StudentSheet>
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
      <p className="mb-1.5 text-sm font-semibold">{title}</p>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {items.map((item) => (
            <li key={item.key} className="border p-2 rounded-md">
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
