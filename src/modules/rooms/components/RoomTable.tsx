import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { AlertTriangle, Pencil, QrCode, RefreshCw, Trash2 } from "lucide-react"
import { OfflineGuard } from "@/shared/components/OfflineGuard"
import type { RoomListItem } from "../rooms.api"
import { Badge } from "@/components/ui/badge"

type RoomTableProps = {
  rooms: RoomListItem[]
  page: number
  totalPages: number
  onPageChange: (page: number) => void
  onViewQr: (roomId: string) => void
  onRegenerateQr: (roomId: string) => void
  onEdit: (room: RoomListItem) => void
  onDelete: (room: RoomListItem) => void
  canEditRoom: boolean
  canDeleteRoom: boolean
}

const scanCountFormat = new Intl.NumberFormat("fr-FR")

export const formatScanCount = (value: number): string => scanCountFormat.format(value)

const formatCapacity = (value: number | null): string => (value === null ? "Non défini" : `${value} places`)

const formatGps = (room: RoomListItem): JSX.Element => {
  if (room.latitude !== null && room.longitude !== null) {
    const radius = room.geoRadius !== null ? `${room.geoRadius}m` : "rayon désactivé"

    return (
              <Badge variant="success" className="bg-green-100 text-green-800">
                GPS configuré ({radius})
              </Badge>
            )
  }
  return <Badge variant="outline" className="bg-muted text-muted-foreground">GPS non configuré</Badge>
}

// Nombre de scans du QR : en rouge avec un rappel dès que le seuil est atteint (QR à régénérer).
function RoomScansCell({ room }: { room: RoomListItem }) {
  const { scansCount, scansAlert } = room.stats
  const formatted = formatScanCount(scansCount)

  if (!scansAlert) {
    return <span data-testid={`room-scans-${room.id}`}>{formatted}</span>
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <span data-testid={`room-scans-${room.id}`} className="font-semibold text-red-600">
        {formatted}
      </span>
      <Badge variant="outline" className="gap-1 border-red-200 bg-red-50 px-2 text-red-700">
        <AlertTriangle className="h-3 w-3" aria-hidden />
        Régénération conseillée
      </Badge>
    </div>
  )
}

export function RoomTable({
  rooms,
  page,
  totalPages,
  onPageChange,
  onViewQr,
  onRegenerateQr,
  onEdit,
  onDelete,
  canEditRoom,
  canDeleteRoom,
}: RoomTableProps) {
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Salle</TableHead>
            <TableHead>Bâtiment</TableHead>
            <TableHead>Capacité</TableHead>
            <TableHead data-tour="rooms-gps-col">GPS</TableHead>
            <TableHead data-tour="rooms-edt-col">EDT / semaine</TableHead>
            <TableHead data-tour="rooms-scans-col">Scans</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rooms.map((room, index) => (
            <TableRow key={room.id}>
              <TableCell className="font-medium">{room.name}</TableCell>
              <TableCell>{room.building || "-"}</TableCell>
              <TableCell>{formatCapacity(room.capacity)}</TableCell>
              <TableCell>{formatGps(room)}</TableCell>
              <TableCell>{room.stats.weeklySchedulesCount}</TableCell>
              <TableCell><RoomScansCell room={room} /></TableCell>
              <TableCell className="text-right">
                <div className="flex justify-end gap-2" data-tour={index === 0 ? "rooms-actions" : undefined}>
                  <OfflineGuard>
                    <Button size="sm" variant="outline" onClick={() => onViewQr(room.id)}>
                      <QrCode className="mr-2 h-4 w-4" />
                      QR
                    </Button>
                  </OfflineGuard>
                  {canEditRoom ? (
                    <>
                      <OfflineGuard>
                        <Button size="sm" variant={room.stats.scansAlert ? "default" : "outline"} onClick={() => onRegenerateQr(room.id)}>
                          <RefreshCw className="mr-2 h-4 w-4" />
                          Régénérer
                        </Button>
                      </OfflineGuard>
                      <OfflineGuard>
                        <Button size="sm" variant="outline" onClick={() => onEdit(room)}>
                          <Pencil className="mr-2 h-4 w-4" />
                          Modifier
                        </Button>
                      </OfflineGuard>
                    </>
                  ) : null}
                  {canDeleteRoom ? (
                    <OfflineGuard>
                      <Button size="sm" variant="destructive" aria-label="Supprimer" title="Supprimer" onClick={() => onDelete(room)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </OfflineGuard>
                  ) : null}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="mt-4 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Page {page}/{totalPages} • {rooms.length} salle(s) affichée(s)
        </span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onPageChange(Math.max(1, page - 1))}
            disabled={page <= 1}
          >
            Précédent
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onPageChange(Math.min(totalPages, page + 1))}
            disabled={page >= totalPages}
          >
            Suivant
          </Button>
        </div>
      </div>
    </div>
  )
}
