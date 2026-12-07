import { ChevronDown } from "lucide-react"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { StatusPill } from "@/shared/components"
import { getInitials } from "@/shared/utils/avatar"
import type { TeacherListItem } from "@/modules/teachers/teachers.api"
import { formatIvorianPhone } from "@/shared/utils/phone"

type Props = {
  teacher: TeacherListItem
  canToggleBlocked: boolean
  canEditTeacher: boolean
  isUnblocking: boolean
  onBlock: () => void
  onUnblock: () => void
  onAddPhone: () => void
}

export function TeacherHeaderCard({ teacher, canToggleBlocked, canEditTeacher, isUnblocking, onBlock, onUnblock, onAddPhone }: Props) {
  const classNames = [...new Set(teacher.teachingAssignments.map((assignment) => assignment.className))]
  const homeroom = teacher.homeroomClasses.map((schoolClass) => schoolClass.name).join(", ")
  const phone = teacher.phone?.trim()
  const statusLabel = !teacher.isActive ? "Inactif" : teacher.isBlocked ? "Bloqué" : "Actif"
  const statusTone = !teacher.isActive ? "neutral" : teacher.isBlocked ? "danger" : "success"

  return (
    <Card data-tour="teacher-detail-profile">
      <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="flex min-w-0 gap-4">
          <Avatar className="h-16 w-16 shrink-0">
            <AvatarImage src={teacher.profilePhotoUrl ?? undefined} alt={`Photo de ${teacher.fullName}`} />
            <AvatarFallback className="bg-primary/10 text-xl font-bold text-accent-foreground">
              {getInitials(teacher.fullName)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-bold leading-tight">{teacher.fullName}</h2>
              <StatusPill tone={teacher.type === "vacataire" ? "info" : "success"}>{teacher.type === "vacataire" ? "Vacataire" : "Permanent"}</StatusPill>
              <StatusPill tone={statusTone}>{statusLabel}</StatusPill>
              {homeroom ? <StatusPill tone="info">{`Prof. principal : ${homeroom}`}</StatusPill> : null}
            </div>
            <p className="text-sm text-muted-foreground">
              {teacher.subjects.length > 0 ? teacher.subjects.join(", ") : "Aucune matière"}
              {" · "}
              {classNames.length > 0 ? `Classes enseignés : ${classNames.join(", ")}` : "Aucune classe affectée"}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 text-sm">
              <span className="break-all">{teacher.email?.trim() || "Email non renseigné"}</span>
              {phone ? (
                <span>{formatIvorianPhone(phone)}</span>
              ) : (
                <span className="inline-flex flex-wrap items-center text-muted-foreground">
                  Téléphone non renseigné
                  {canEditTeacher ? (
                    <>
                      {" · "}
                      <Button type="button" variant="link" className="h-auto min-h-11 px-1 py-0 text-sm" onClick={onAddPhone}>
                        Ajouter
                      </Button>
                    </>
                  ) : null}
                </span>
              )}
            </div>
          </div>
        </div>
        {canToggleBlocked ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" className="min-h-11 shrink-0" data-tour="teacher-detail-actions">
                Actions
                <ChevronDown className="ml-2 h-4 w-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {teacher.isBlocked ? (
                <DropdownMenuItem className="min-h-11" disabled={isUnblocking} onSelect={onUnblock}>
                  {isUnblocking ? "Déblocage…" : "Débloquer le compte"}
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem className="min-h-11 text-destructive focus:text-destructive" onSelect={onBlock}>
                  Bloquer le compte
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </CardContent>
    </Card>
  )
}
