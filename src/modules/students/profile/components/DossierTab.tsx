import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { FileText, Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { DocumentChecklist } from "@/modules/enrollments/components/DocumentChecklist"
import { listStudentDocuments, type StudentDocument } from "@/modules/enrollments/enrollments.api"
import { countMissingMandatoryDocuments } from "@/modules/enrollments/enrollments.helpers"
import { SectionCard, TabSkeleton, ToneBadge } from "@/modules/students/profile/components/profile-shared"
import { listDocuments } from "@/shared/api/documents.api"
import { DocumentList } from "@/shared/components/DocumentList"
import { DocumentUpload } from "@/shared/components/DocumentUpload"
import { EmptyState } from "@/shared/components/EmptyState"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

const UPLOAD_TRIGGER_ID = "student-dossier-upload"

type DossierTabProps = {
  studentId: string
  canViewShared: boolean
  canViewEnrollment: boolean
  canManageShared: boolean
  canManageEnrollment: boolean
  historical: boolean
}

/** Pièces obligatoires fournies / obligatoires actives (même règle que le compteur de pièces manquantes). */
export function countMandatory(documents: StudentDocument[]) {
  const total = documents.filter((document) => document.isMandatory && document.isActive !== false).length
  return { provided: total - countMissingMandatoryDocuments(documents), total }
}

export function DossierTab({ studentId, canViewShared, canViewEnrollment, canManageShared, canManageEnrollment, historical }: DossierTabProps) {
  const studentLabels = useStudentLabels()
  const [search, setSearch] = useState("")
  const requiredQuery = useQuery({
    queryKey: ["enrollments", "documents", studentId],
    queryFn: () => listStudentDocuments(studentId),
    enabled: canViewEnrollment,
  })
  const sharedQuery = useQuery({
    queryKey: ["documents", "student", studentId],
    queryFn: () => listDocuments("student", studentId),
    enabled: canViewShared,
  })

  if ((canViewEnrollment && requiredQuery.isLoading) || (canViewShared && sharedQuery.isLoading)) return <TabSkeleton rows={4} />

  const required = requiredQuery.data ?? []
  const counts = countMandatory(required)
  const sharedCount = sharedQuery.data?.length ?? 0

  return (
    <div className="space-y-4">
      {canViewEnrollment ? (
        <SectionCard
          title="Pièces requises"
          subtitle={`Formats acceptés : PDF, JPG ou PNG · 10 Mo max`}
          actions={counts.total > 0 ? (
            <ToneBadge tone={counts.provided === counts.total ? "success" : "warning"}>{counts.provided} / {counts.total} obligatoire{counts.total > 1 ? "s" : ""} fournie{counts.total > 1 ? "s" : ""}</ToneBadge>
          ) : undefined}
        >
          {requiredQuery.isError
            ? <QueryErrorState title="Pièces requises indisponibles" message="Impossible de charger les pièces du dossier." onRetry={() => void requiredQuery.refetch()} />
            : <DocumentChecklist studentId={studentId} canEdit={canManageEnrollment} missingLabel="Ajouter la pièce" />}
        </SectionCard>
      ) : null}

      {canViewShared ? (
        <SectionCard
          title={`Autres documents (${sharedCount})`}
          subtitle="Conservés d’une année à l’autre · PDF, JPG ou PNG · 10 Mo max"
          actions={
            <>
              <div>
                <Label htmlFor="student-dossier-search" className="sr-only">Rechercher un document</Label>
                <Input id="student-dossier-search" type="search" className="min-h-11 w-56" placeholder="Rechercher un document" value={search} onChange={(event) => setSearch(event.target.value)} />
              </div>
              {canManageShared ? (
                <Button type="button" className="min-h-11" onClick={() => document.getElementById(UPLOAD_TRIGGER_ID)?.click()}><Plus className="mr-1 h-4 w-4" />Ajouter un document</Button>
              ) : null}
            </>
          }
        >
          {sharedQuery.isError ? (
            <QueryErrorState title="Documents indisponibles" message={`Impossible de charger les documents de l’${studentLabels.singularLower}.`} onRetry={() => void sharedQuery.refetch()} />
          ) : sharedCount === 0 ? (
            <EmptyState icon={FileText} title="Aucun document pour le moment" description={canManageShared ? "Ajoutez un certificat, une autorisation ou tout autre document utile." : "Aucun document n’a été ajouté à ce dossier."} classNameRendu="py-6" />
          ) : (
            <div className="overflow-x-auto">
              <DocumentList entityType="student" entityId={studentId} includeSharedDocuments includeEnrollmentDocuments={false} readOnly={historical} searchTerm={search} />
            </div>
          )}
          {canManageShared ? <div className="mt-3"><DocumentUpload entityType="student" entityId={studentId} onUploadSuccess={() => undefined} compact triggerId={UPLOAD_TRIGGER_ID} /></div> : null}
        </SectionCard>
      ) : null}
    </div>
  )
}
