import { useMutation, useQueryClient } from "@tanstack/react-query"

import { useToast } from "@/components/ui/use-toast"
import { userMessageOf } from "@/shared/api/api-error"
import { updateStudentDocument, type StudentDocument } from "./enrollments.api"

/** Marque une pièce reçue « À renouveler » : elle redevient attendue jusqu'au prochain fichier. */
export function useDocumentRenewal(studentId: string) {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  return useMutation({
    mutationFn: (document: StudentDocument) => updateStudentDocument(document.id, { status: "to_renew" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["enrollments", "documents", studentId] })
      await queryClient.invalidateQueries({ queryKey: ["students", "dossier", studentId] })
      toast({ title: "Pièce à renouveler", description: "Ajoutez le nouveau fichier dès sa réception." })
    },
    onError: (error) => toast({ title: "Mise à jour impossible", description: userMessageOf(error, "L’opération a échoué."), variant: "destructive" }),
  })
}
