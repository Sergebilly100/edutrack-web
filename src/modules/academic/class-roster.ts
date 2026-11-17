import { listStudents, type StudentItem } from "@/modules/students/students.api"

const PAGE_SIZE = 100

/**
 * Tous les élèves actifs d'une classe. L'API plafonne une page à 100 : une classe plus grande
 * était tronquée, et ses notes manquantes bloquaient la validation sans qu'on voie les élèves.
 */
export async function listClassRoster(classId: string): Promise<{ data: StudentItem[] }> {
  const first = await listStudents({ classId, isActive: true, limit: PAGE_SIZE, page: 1 })
  const totalPages = first.pagination?.totalPages ?? 1
  const rest = []
  for (let page = 2; page <= totalPages; page += 1) {
    rest.push(await listStudents({ classId, isActive: true, limit: PAGE_SIZE, page }))
  }
  return { data: [...first.data, ...rest.flatMap((response) => response.data)] }
}
