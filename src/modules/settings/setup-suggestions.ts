/** Propositions de départ pour une nouvelle école : elles préremplissent un formulaire, rien n’est créé seul. */
export const DOCUMENT_SUGGESTIONS = [
  "Extrait de naissance",
  "Fiche d’inscription",
  "Photos d’identité",
  "Bulletins de l’année précédente",
  "Certificat de scolarité",
  "Carnet de vaccination",
  "Pièce d’identité du parent ou tuteur",
] as const

export type PositionSuggestion = { name: string; permissions: readonly string[] }

/** « Finaliser les notes de conduite » n’est jamais proposée : un seul poste de l’école peut la détenir. */
export const POSITION_SUGGESTIONS: readonly PositionSuggestion[] = [
  {
    name: "Secrétaire",
    permissions: ["students.view", "students.create", "students.edit", "students.documents", "enrollments.view", "enrollments.create", "enrollments.edit", "classes.view", "school_years.view", "teachers.view", "schedule.view"],
  },
  {
    name: "Censeur",
    permissions: ["students.view", "teachers.view", "teachers.attendance.view", "classes.view", "classes.create", "classes.edit", "school_years.view", "schedule.view", "schedule.edit", "attendance.view", "validations.view", "evaluations.view", "report_cards.view", "class_decisions.view", "cahier_textes.consulter", "cahier_textes.valider", "cahier_textes.relancer"],
  },
  {
    name: "Éducateur",
    permissions: ["students.view", "students.excuse", "attendance.view", "classes.view", "teachers.view", "schedule.view"],
  },
  {
    name: "Comptable",
    permissions: ["students.view", "enrollments.view", "enrollments.confirm_payment", "school_years.view", "tuition.view", "payments.view", "payments.record", "salary.view"],
  },
  {
    name: "Directeur des études",
    permissions: ["teachers.view", "teachers.create", "teachers.edit", "classes.view", "school_years.view", "schedule.view", "schedule.edit", "evaluations.view", "report_cards.view", "import.teachers", "import.schedule", "cahier_textes.consulter", "cahier_textes.parametrer"],
  },
]

const normalize = (value: string) => value.trim().toLocaleLowerCase("fr").replace(/'/g, "’")

/** Ne repropose pas ce qui existe déjà (casse et apostrophes ignorées). */
export const isAlreadyNamed = (name: string, existing: ReadonlyArray<string>): boolean =>
  existing.some((candidate) => normalize(candidate) === normalize(name))
