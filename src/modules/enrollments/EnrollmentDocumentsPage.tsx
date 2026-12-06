import { useQuery } from "@tanstack/react-query"
import { ArrowLeft } from "lucide-react"
import { Link, useParams } from "react-router-dom"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { asideColumn, formColumn, formLayout } from "@/shared/components/form-screen/layout"
import { PageLayout } from "@/shared/components/PageLayout"
import { useNetworkStatus } from "@/shared/hooks/useNetworkStatus"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { RequiredDocumentsCard } from "./components/new-enrollment/DocumentsStep"
import { DocumentsRecap } from "./components/new-enrollment/Recaps"
import { StudentIdentityCard } from "./components/StudentIdentityCard"
import { getStudentDocumentsOverview } from "./enrollments.api"
import { useDocumentRenewal } from "./useDocumentRenewal"
import { useDocumentUpload } from "./useDocumentUpload"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

function StudentDocuments({ studentId }: { studentId: string }) {
  const studentLabels = useStudentLabels()
  const { hasPermission } = usePermissions()
  const { isOnline } = useNetworkStatus()
  const overview = {
    queryKey: ["enrollments", "documents", studentId, "overview"],
    queryFn: () => getStudentDocumentsOverview(studentId),
  }
  const documentsQuery = useQuery({ ...overview, select: (data) => data.documents })
  const studentQuery = useQuery({ ...overview, select: (data) => data.student })
  const uploads = useDocumentUpload(studentId)
  const renewal = useDocumentRenewal(studentId)
  const student = studentQuery.data

  return (
    <div className={formLayout}>
      <div className={formColumn}>
        {studentQuery.isLoading ? <div role="status" aria-label={`Chargement de l’${studentLabels.singularLower}`}><Skeleton className="h-28 rounded-md" /></div> : null}
        {student ? (
          <StudentIdentityCard
            lastName={student.lastName}
            firstName={student.firstName}
            matricule={student.matricule}
            missingMatriculeLabel="Matricule non renseigné"
            className={student.className}
            schoolYearLabel={student.schoolYearLabel}
            status={student.enrollmentStatus}
          />
        ) : null}
        <RequiredDocumentsCard
          query={documentsQuery}
          uploads={uploads}
          canEdit={hasPermission("enrollments.edit")}
          isOnline={isOnline}
          renewal={{ onRenew: renewal.mutate, pending: renewal.isPending }}
        />
      </div>
      {documentsQuery.data ? (
        <aside aria-label="Récapitulatif des pièces" className={asideColumn}>
          <DocumentsRecap documents={documentsQuery.data} />
        </aside>
      ) : null}
    </div>
  )
}

export default function EnrollmentDocumentsPage() {
  const studentLabels = useStudentLabels()
  const { studentId } = useParams()
  return (
    <PageLayout
      title="Documents du dossier"
      subtitle="Ajoutez les pièces reçues ou marquez celles qui doivent être renouvelées."
      actions={<Button variant="outline" asChild className="min-h-10"><Link to="/enrollments"><ArrowLeft className="h-4 w-4" />Retour</Link></Button>}
    >
      {studentId ? <StudentDocuments key={studentId} studentId={studentId} /> : <Alert variant="destructive"><AlertDescription>Dossier {studentLabels.singularLower} introuvable.</AlertDescription></Alert>}
    </PageLayout>
  )
}
