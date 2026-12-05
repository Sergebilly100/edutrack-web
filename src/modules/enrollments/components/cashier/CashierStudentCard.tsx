import type { EnrollmentPaymentSummary } from "../../enrollments.api"
import { StudentIdentityCard } from "../StudentIdentityCard"

export function CashierStudentCard({ summary }: { summary: EnrollmentPaymentSummary }) {
  const { enrollment } = summary
  return (
    <StudentIdentityCard
      lastName={enrollment.studentLastName}
      firstName={enrollment.studentFirstName}
      matricule={summary.studentMatricule}
      className={enrollment.className}
      schoolYearLabel={enrollment.schoolYearLabel}
      status={enrollment.status}
    />
  )
}
