import { accountAide } from "@/modules/account/account.aide"
import { classesAide, conductAide, endOfYearAide, evaluationsAide, levelsAide, reportCardClaimsAide, reportCardsAide, schoolYearsAide, subjectsAide } from "@/modules/academic/academic.aide"
import { enrollmentDocumentsAide, enrollmentNewAide, enrollmentPaymentAide, enrollmentsAide } from "@/modules/enrollments/enrollments.aide"
import { financeAgreementsAide, financeDashboardAide, financeEntryAide, financeHistoryAide, financeHistoryDetailAide, financeJournalAide, financeRecoveryAide } from "@/modules/finance/finance.aide"
import { settingsAide } from "@/modules/settings/settings.aide"
import { teacherAppAide, teacherCalculationAide, teacherDashboardAide, teacherNotesAide } from "@/modules/attendance/teacher-space.aide"
import { parentAbsencesAide, parentAccountAide, parentDashboardAide, parentFirstLoginAide, parentGradesAide, parentPaymentsAide, parentReportCardsAide, parentScheduleAide } from "@/modules/parent-portal/parent-portal.aide"
import { directorDashboardAide, riskDetailsAide } from "@/modules/dashboard/director-pages.aide"
import { importAide } from "@/modules/import-export/import.aide"
import { subscriptionRevenueAide, subscriptionsAide } from "@/modules/subscriptions/subscriptions.aide"
import { roomsAide } from "@/modules/rooms/rooms.aide"
import { salariesAide } from "@/modules/salaries/salaries.aide"
import { scheduleAide } from "@/modules/schedule/schedule.aide"
import { studentDetailAide, studentsHistoryAide } from "@/modules/students/student-detail.aide"
import { studentsAide } from "@/modules/students/students.aide"
import { validationsAide } from "@/modules/validations/validations.aide"
import { teacherDetailAide, teachersAide } from "@/modules/teachers/teachers.aide"
import { lessonLogDirectionAide, lessonLogSettingsAide, parentLessonLogAide, teacherLessonLogAide, teacherLessonLogEditorAide } from "@/modules/lesson-log/lesson-log.aide"
import type { AidePage } from "./aide.types"

/**
 * Registre central : une entrée par page documentée (un fichier *.aide.ts par module).
 * Ordre significatif : « /students/history » doit précéder « /students/:studentId ».
 */
export const AIDE_PAGES: AidePage[] = [
  studentsAide,
  studentsHistoryAide,
  studentDetailAide,
  teachersAide,
  teacherDetailAide,
  enrollmentsAide,
  enrollmentNewAide,
  enrollmentPaymentAide,
  enrollmentDocumentsAide,
  scheduleAide,
  roomsAide,
  validationsAide,
  salariesAide,
  accountAide,
  financeDashboardAide,
  financeRecoveryAide,
  financeEntryAide,
  financeHistoryAide,
  financeHistoryDetailAide,
  financeJournalAide,
  financeAgreementsAide,
  schoolYearsAide,
  levelsAide,
  classesAide,
  subjectsAide,
  evaluationsAide,
  lessonLogSettingsAide,
  lessonLogDirectionAide,
  conductAide,
  reportCardsAide,
  reportCardClaimsAide,
  endOfYearAide,
  settingsAide,
  teacherDashboardAide,
  teacherAppAide,
  teacherNotesAide,
  teacherCalculationAide,
  teacherLessonLogEditorAide,
  teacherLessonLogAide,
  parentDashboardAide,
  parentLessonLogAide,
  parentAbsencesAide,
  parentScheduleAide,
  parentGradesAide,
  parentReportCardsAide,
  parentPaymentsAide,
  parentAccountAide,
  parentFirstLoginAide,
  directorDashboardAide,
  riskDetailsAide,
  importAide,
  subscriptionsAide,
  subscriptionRevenueAide,
]
