import { apiClient as api } from "@/shared/api/client"
import { asBoolean, asNullableNumber, asNullableString, asNumber, asString, isRecord } from "@/shared/utils/parsers"

export type RoomListItem = {
  id: string
  name: string
  building: string | null
  capacity: number | null
  latitude: number | null
  longitude: number | null
  geoRadius: number | null
  isActive: boolean
  createdAt: string
  stats: {
    weeklySchedulesCount: number
    /** Scans du QR courant (remis à 0 à la régénération du QR). */
    scansCount: number
    /** Seuil de scans à partir duquel la régénération du QR est conseillée (fourni par l'API). */
    scansAlertThreshold: number
    /** true quand le seuil est atteint : régénération du QR conseillée. */
    scansAlert: boolean
  }
}

/** Stats d'une salle sans scan (salle neuve ou QR régénéré). Le seuil réel vient de l'API. */
const EMPTY_ROOM_STATS: RoomListItem["stats"] = {
  weeklySchedulesCount: 0,
  scansCount: 0,
  scansAlertThreshold: 0,
  scansAlert: false,
}

export type RoomQrPayload = {
  roomName: string
  qrToken: string
  qrUrl: string
  /** Code de secours à imprimer sous le QR (8 caractères), calculé par le serveur. */
  manualCode: string
}

const parseRoom = (value: unknown): RoomListItem => {
  const row = isRecord(value) ? value : {}
  const stats = isRecord(row.stats) ? row.stats : {}

  return {
    id: asString(row.id),
    name: asString(row.name),
    building: asNullableString(row.building),
    capacity: asNullableNumber(row.capacity),
    latitude: asNullableNumber(row.latitude),
    longitude: asNullableNumber(row.longitude),
    geoRadius: asNullableNumber(row.geoRadius ?? row.geo_radius),
    isActive: asBoolean(row.isActive, true),
    createdAt: asString(row.createdAt),
    stats: {
      weeklySchedulesCount: asNumber(stats.weeklySchedulesCount, 0),
      scansCount: asNumber(stats.scansCount, 0),
      scansAlertThreshold: asNumber(stats.scansAlertThreshold, 0),
      scansAlert: asBoolean(stats.scansAlert, false),
    },
  }
}

export const listRooms = async (): Promise<RoomListItem[]> => {
  const response = await api.get<unknown>("/rooms")
  const payload = isRecord(response.data) ? response.data : {}
  const rows = Array.isArray(payload.rooms) ? payload.rooms : []
  return rows.map(parseRoom)
}

export const createRoom = async (input: {
  name: string
  building?: string | null
  capacity?: number | null
  isActive?: boolean
  latitude?: number | null
  longitude?: number | null
  geoRadius?: number | null
}): Promise<RoomListItem> => {
  const response = await api.post<unknown>("/rooms", {
    name: input.name.trim(),
    building: input.building?.trim() ? input.building.trim() : null,
    capacity: input.capacity ?? null,
    isActive: input.isActive ?? true,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    geoRadius: input.geoRadius ?? 100,
  })

  // Le backend retourne { room: {...} } sans les stats
  const payload = isRecord(response.data) ? response.data : {}
  const roomData = isRecord(payload.room) ? payload.room : {}

  return {
    id: asString(roomData.id),
    name: asString(roomData.name),
    building: asNullableString(roomData.building),
    capacity: asNullableNumber(roomData.capacity),
    latitude: asNullableNumber(roomData.latitude),
    longitude: asNullableNumber(roomData.longitude),
    geoRadius: asNullableNumber(roomData.geoRadius ?? roomData.geo_radius),
    isActive: asBoolean(roomData.isActive ?? roomData.is_active, true),
    createdAt: asString(roomData.createdAt ?? roomData.created_at),
    stats: EMPTY_ROOM_STATS,
  }
}

export const updateRoom = async (
  roomId: string,
  input: {
    name?: string
    building?: string | null
    capacity?: number | null
    isActive?: boolean
    latitude?: number | null
    longitude?: number | null
    geoRadius?: number | null
  }
): Promise<RoomListItem> => {
  const response = await api.patch<unknown>(`/rooms/${roomId}`, {
    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
    ...(input.building !== undefined ? { building: input.building?.trim() ? input.building.trim() : null } : {}),
    ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    ...(input.latitude !== undefined ? { latitude: input.latitude } : {}),
    ...(input.longitude !== undefined ? { longitude: input.longitude } : {}),
    ...(input.geoRadius !== undefined ? { geoRadius: input.geoRadius } : {}),
  })

  // Le backend retourne { room: {...} } sans les stats
  // On doit refetch pour avoir les stats à jour, mais on peut utiliser la room retournée
  // pour mettre à jour temporairement le cache
  const payload = isRecord(response.data) ? response.data : {}
  const roomData = isRecord(payload.room) ? payload.room : {}

  return {
    id: asString(roomData.id),
    name: asString(roomData.name),
    building: asNullableString(roomData.building),
    capacity: asNullableNumber(roomData.capacity),
    latitude: asNullableNumber(roomData.latitude),
    longitude: asNullableNumber(roomData.longitude),
    geoRadius: asNullableNumber(roomData.geoRadius ?? roomData.geo_radius),
    isActive: asBoolean(roomData.isActive ?? roomData.is_active, true),
    createdAt: asString(roomData.createdAt ?? roomData.created_at),
    // Les stats seront récupérées lors du refetch complet
    stats: EMPTY_ROOM_STATS,
  }
}

export const deleteRoom = async (roomId: string): Promise<void> => {
  await api.delete(`/rooms/${roomId}`)
}

export const regenerateRoomQr = async (roomId: string): Promise<RoomQrPayload> => {
  const response = await api.post<unknown>(`/rooms/${roomId}/regenerate-token`)
  const payload = isRecord(response.data) ? response.data : {}
  const room = isRecord(payload.room) ? payload.room : {}

  return {
    roomName: asString(room.name),
    qrToken: asString(room.qrToken),
    qrUrl: asString(payload.qr_url),
    manualCode: asString(payload.manual_code),
  }
}

export const getRoomQr = async (roomId: string): Promise<RoomQrPayload> => {
  const response = await api.get<unknown>(`/rooms/${roomId}/qr`)
  const payload = isRecord(response.data) ? response.data : {}

  return {
    roomName: asString(payload.room_name),
    qrToken: asString(payload.qr_token),
    qrUrl: asString(payload.qr_url),
    manualCode: asString(payload.manual_code),
  }
}
