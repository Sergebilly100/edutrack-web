import { useQuery } from "@tanstack/react-query"

import { schoolInfoQuery } from "@/shared/api/school-info.query"

/** Réglage de l'école (`can_export_data`) : l'export est autorisé sauf s'il vaut explicitement false. */
export function useCanExportData(): boolean {
  const query = useQuery({
    ...schoolInfoQuery,
    select: (data) => data.can_export_data !== false,
  })
  return query.data ?? true
}
