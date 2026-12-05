import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useToast } from "@/components/ui/use-toast"
import { deleteDocument, downloadDocumentFile, listDocuments, type DocumentItem, type DocumentType } from "@/shared/api/documents.api"
import { ConfirmActionDialog, DocumentUpload, EmptyState, QueryErrorState } from "@/shared/components"

const UPLOAD_TRIGGER_ID = "teacher-document-upload-trigger"

const TYPE_LABELS: Record<DocumentType, string> = {
  diplome: "Diplôme",
  cni: "Pièce d'identité",
  contrat: "Contrat",
  releve_notes: "Relevé de notes",
  photo: "Photo",
  autre: "Autre",
}

const formatAddedOn = (value: string): string => {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return "—"
  return parsed.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Abidjan" })
}

export function TeacherDocumentsTab({ teacherId }: { teacherId: string }) {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [toDelete, setToDelete] = useState<DocumentItem | null>(null)

  const query = useQuery({
    queryKey: ["documents", "teacher", teacherId],
    queryFn: () => listDocuments("teacher", teacherId),
    enabled: teacherId.trim().length > 0,
  })

  const deleteMutation = useMutation({
    mutationFn: (documentId: string) => deleteDocument(documentId),
    onSuccess: async () => {
      setToDelete(null)
      await queryClient.invalidateQueries({ queryKey: ["documents", "teacher", teacherId] })
      toast({ title: "Document supprimé" })
    },
    onError: () => toast({ title: "Suppression impossible", description: "Réessayez dans quelques instants.", variant: "destructive" }),
  })

  const openFile = async (document: DocumentItem, mode: "view" | "download") => {
    const viewer = mode === "view" ? window.open("", "_blank") : null
    try {
      const payload = await downloadDocumentFile(document.id)
      const url = window.URL.createObjectURL(payload.blob)
      if (mode === "view") {
        if (viewer) {
          viewer.opener = null
          viewer.location.href = url
        } else {
          window.location.assign(url)
        }
        return
      }
      const link = window.document.createElement("a")
      link.href = url
      link.download = payload.fileName ?? document.name
      window.document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
    } catch {
      viewer?.close()
      toast({ title: "Consultation impossible", description: "Réessayez dans quelques instants.", variant: "destructive" })
    }
  }

  const documents = [...(query.data ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const hasDocuments = documents.length > 0

  return (
    <Card data-tour="teacher-detail-docs-upload" aria-busy={query.isLoading}>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0 p-4">
        <div className="space-y-1">
          <CardTitle className="text-lg">{hasDocuments ? `Documents (${documents.length})` : "Documents"}</CardTitle>
          <p className="text-sm text-muted-foreground">PDF, JPG, JPEG ou PNG · 10 Mo max</p>
        </div>
        <Button type="button" className="min-h-11" onClick={() => window.document.getElementById(UPLOAD_TRIGGER_ID)?.click()}>
          + Ajouter un document
        </Button>
      </CardHeader>
      <CardContent className="space-y-4 p-4">
        {query.isLoading ? (
          <div className="space-y-2" role="status">
            <p className="text-sm text-muted-foreground">Chargement…</p>
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : query.isError ? (
          <QueryErrorState message="Impossible de charger les documents." onRetry={() => void query.refetch()} isRetrying={query.isFetching} />
        ) : hasDocuments ? (
          <div className="overflow-x-auto">
            <Table data-testid="teacher-documents-table">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Nom</TableHead>
                  <TableHead scope="col">Type</TableHead>
                  <TableHead scope="col">Ajouté le</TableHead>
                  <TableHead scope="col">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {documents.map((document) => (
                  <TableRow key={document.id}>
                    <TableCell className="font-semibold">{document.name}</TableCell>
                    <TableCell>{TYPE_LABELS[document.type] ?? document.type}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatAddedOn(document.createdAt)}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <Button type="button" variant="link" className="min-h-11 px-2" onClick={() => void openFile(document, "view")}>
                          Voir<span className="sr-only"> {document.name}</span>
                        </Button>
                        <Button type="button" variant="link" className="min-h-11 px-2" onClick={() => void openFile(document, "download")}>
                          Télécharger<span className="sr-only"> {document.name}</span>
                        </Button>
                        <Button type="button" variant="link" className="min-h-11 px-2 text-destructive" onClick={() => setToDelete(document)}>
                          Supprimer<span className="sr-only"> {document.name}</span>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <EmptyState
            title="Aucun document pour ce professeur"
            message="Contrat, pièce d'identité, diplômes… Ajoutez le premier document."
            classNameRendu="py-4"
          />
        )}

        <DocumentUpload entityType="teacher" entityId={teacherId} onUploadSuccess={() => undefined} compact triggerId={UPLOAD_TRIGGER_ID} />
      </CardContent>

      <ConfirmActionDialog
        open={toDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setToDelete(null)
        }}
        title="Supprimer le document ?"
        description={toDelete ? `« ${toDelete.name} » sera supprimé du stockage et de la base.` : undefined}
        variant="destructive"
        consequences={["Cette action est irréversible."]}
        confirmLabel="Supprimer"
        pendingLabel="Suppression..."
        isPending={deleteMutation.isPending}
        onConfirm={() => {
          if (toDelete) deleteMutation.mutate(toDelete.id)
        }}
      />
    </Card>
  )
}
