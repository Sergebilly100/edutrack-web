import { useQuery } from "@tanstack/react-query"

import { schoolInfoQuery, type SchoolInfoPayload } from "@/shared/api/school-info.query"

export type StudentLabels = {
  singular: string
  plural: string
  /** Lowercased singular - useful inside sentences ("Liste des {singularLower}s") */
  singularLower: string
  /** Lowercased plural - useful inside sentences */
  pluralLower: string
}

export type TeachingType = NonNullable<SchoolInfoPayload["teaching_type"]>

const PUPIL_LABELS: StudentLabels = { singular: "Élève", plural: "Élèves", singularLower: "élève", pluralLower: "élèves" }
const HIGHER_EDUCATION_LABELS: StudentLabels = {
  singular: "Étudiant",
  plural: "Étudiants",
  singularLower: "étudiant",
  pluralLower: "étudiants",
}

/**
 * Règle unique (miroir de edutrack-api/src/shared/utils/student-term.ts) : le terme découle du type
 * d'enseignement réglé par le super admin. Supérieur → « Étudiant », sinon (primaire, secondaire,
 * mixte, non renseigné) → « Élève ».
 */
export function studentLabelsFor(teachingType: TeachingType | null | undefined): StudentLabels {
  return teachingType === "superieur" ? HIGHER_EDUCATION_LABELS : PUPIL_LABELS
}

/**
 * Returns the active student label (singular only).
 * Legacy callers keep using this - new code should prefer `useStudentLabels()`.
 */
export function useStudentLabel(): string {
  return useStudentLabels().singular
}

/** Libellés singulier et pluriel de l'école connectée (« Élève(s) » ou « Étudiant(s) »). */
export function useStudentLabels(): StudentLabels {
  const query = useQuery({
    ...schoolInfoQuery,
    select: (data): StudentLabels => studentLabelsFor(data.teaching_type),
  })

  return query.data ?? PUPIL_LABELS
}
