import type { StudentLabels } from "@/shared/hooks/useStudentLabel"
import { adaptStudentWording } from "@/shared/utils/student-label"
import type { AidePage, AideStep } from "./aide.types"

/**
 * L'aide et les visites guidées sont rédigées avec « élève » : le texte affiché suit le terme de
 * l'école (« étudiant » dans le supérieur). Identifiants, routes et cibles ne sont jamais touchés.
 */
export function adaptAidePage(page: AidePage, labels: StudentLabels): AidePage {
  const adapt = (text: string) => adaptStudentWording(text, labels)
  return {
    ...page,
    espace: adapt(page.espace),
    titre: adapt(page.titre),
    resume: adapt(page.resume),
    prerequis: page.prerequis?.map(adapt),
    taches: page.taches.map((task) => ({
      ...task,
      titre: adapt(task.titre),
      etapes: task.etapes.map(adapt),
      reserve: task.reserve === undefined ? undefined : adapt(task.reserve),
    })),
    bonASavoir: page.bonASavoir.map(adapt),
  }
}

/** Titre et contenu texte d'une étape de visite (un contenu JSX est laissé tel quel). */
export function adaptTourStep(step: AideStep, labels: StudentLabels): AideStep {
  return {
    ...step,
    title: typeof step.title === "string" ? adaptStudentWording(step.title, labels) : step.title,
    content: typeof step.content === "string" ? adaptStudentWording(step.content, labels) : step.content,
  }
}
