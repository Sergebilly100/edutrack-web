import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"

import { useToast } from "@/components/ui/use-toast"
import { userMessageOf } from "@/shared/api/api-error"
import { uploadStudentDocument, type StudentDocument } from "./enrollments.api"
import { compressEnrollmentImage } from "./enrollments.helpers"

export type DocumentUploadRow = { pending: boolean; error: string | null; file: File }
export type SentFile = { name: string; size: number }

/**
 * Envoi des pièces d'un élève, suivi ligne par ligne : plusieurs envois peuvent se chevaucher, et un échec
 * garde le fichier choisi pour réessayer. La pièce déjà enregistrée n'est remplacée que par un envoi réussi.
 */
export function useDocumentUpload(studentId: string | null) {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [rows, setRows] = useState<Record<string, DocumentUploadRow>>({})
  /** Fichiers envoyés depuis cet écran : l'API ne restitue ni leur nom ni leur taille. */
  const [sent, setSent] = useState<Record<string, SentFile>>({})

  const mutation = useMutation({
    mutationFn: async ({ document, file }: { document: StudentDocument; file: File }) => {
      const compressed = await compressEnrollmentImage(file)
      await uploadStudentDocument(studentId!, document.documentTypeId, compressed)
      return { name: compressed.name, size: compressed.size }
    },
    onMutate: ({ document, file }) => setRows((current) => ({ ...current, [document.id]: { pending: true, error: null, file } })),
    onSuccess: async (file, { document }) => {
      await queryClient.invalidateQueries({ queryKey: ["enrollments", "documents", studentId] })
      await queryClient.invalidateQueries({ queryKey: ["students", "dossier", studentId] })
      setSent((current) => ({ ...current, [document.id]: file }))
      setRows(({ [document.id]: _done, ...others }) => others)
      toast({ title: "Document ajouté", description: "La pièce a été enregistrée dans le dossier." })
    },
    onError: (error, { document, file }) => {
      const message = userMessageOf(error, "L’opération a échoué.")
      setRows((current) => ({ ...current, [document.id]: { pending: false, error: message, file } }))
      toast({ title: "Upload impossible", description: message, variant: "destructive" })
    },
  })

  return {
    rows,
    sent,
    upload: (document: StudentDocument, file: File) => { if (!rows[document.id]?.pending) mutation.mutate({ document, file }) },
  }
}
