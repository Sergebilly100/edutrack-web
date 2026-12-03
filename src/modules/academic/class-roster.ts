import { listStudents, type StudentItem } from "@/modules/students/students.api"

const PAGE_SIZE = 100

/** La clé inclut le mode de tri et la période : les listes diffèrent d'une période à l'autre. */
export function classRosterQueryKey(classId: string, gradingPeriodId: string, sortByName = false) {
  return ["students-list", classId, gradingPeriodId, ...(sortByName ? ["name-asc"] : [])]
}

/**
 * Tous les élèves actifs d'une classe qui font partie de la période. L'API plafonne une page à 100 : une classe plus grande
 * était tronquée, et ses notes manquantes bloquaient la validation sans qu'on voie les élèves.
 */
export async function listClassRoster(classId: string, gradingPeriodId: string, sortByName = false): Promise<{ data: StudentItem[] }> {
  const params = { classId, ...(gradingPeriodId ? { gradingPeriodId } : {}), isActive: true, limit: PAGE_SIZE, ...(sortByName ? { sortByName: true } : {}) }
  const first = await listStudents({ ...params, page: 1 })
  const totalPages = first.pagination?.totalPages ?? 1
  const rest = []
  for (let page = 2; page <= totalPages; page += 1) {
    rest.push(await listStudents({ ...params, page }))
  }
  return { data: [...first.data, ...rest.flatMap((response) => response.data)] }
}
