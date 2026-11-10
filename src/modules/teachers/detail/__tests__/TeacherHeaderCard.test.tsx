import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import type { TeacherListItem } from "@/modules/teachers/teachers.api"

import { TeacherHeaderCard } from "../TeacherHeaderCard"

const teacher = {
  id: "t1", fullName: "Mariam Coulibaly", type: "permanent", isActive: true, isBlocked: false, phone: null,
  email: "m@demo.example", subjects: ["Français", "Anglais"], homeroomClasses: [{ id: "c1", name: "4ème A" }],
  teachingAssignments: [{ subjectId: "s", subjectName: "Français", classId: "c1", className: "4ème A" }],
} as unknown as TeacherListItem

const openActions = () => fireEvent.keyDown(screen.getByRole("button", { name: /Actions/ }), { key: "Enter" })

const base = { canToggleBlocked: true, canEditTeacher: true, isUnblocking: false, onBlock: vi.fn(), onUnblock: vi.fn(), onAddPhone: vi.fn() }

describe("TeacherHeaderCard", () => {
  it("affiche les badges, le professeur principal et le lien Ajouter pour le téléphone", async () => {
    render(<TeacherHeaderCard teacher={teacher} {...base} />)
    expect(screen.getByText("Permanent")).toBeInTheDocument()
    expect(screen.getByText("Actif")).toBeInTheDocument()
    expect(screen.getByText("Prof. principal : 4ème A")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Ajouter" }))
    expect(base.onAddPhone).toHaveBeenCalled()
  })

  it("range le blocage dans le menu Actions", async () => {
    render(<TeacherHeaderCard teacher={teacher} {...base} />)
    expect(screen.queryByText("Bloquer le compte")).not.toBeInTheDocument()
    openActions()
    fireEvent.click(await screen.findByRole("menuitem", { name: "Bloquer le compte" }))
    expect(base.onBlock).toHaveBeenCalled()
  })

  it("propose Débloquer pour un compte bloqué et masque Actions sans permission", async () => {
    const { rerender } = render(<TeacherHeaderCard teacher={{ ...teacher, isBlocked: true }} {...base} />)
    expect(screen.getByText("Bloqué")).toBeInTheDocument()
    openActions()
    expect(await screen.findByRole("menuitem", { name: "Débloquer le compte" })).toBeInTheDocument()
    rerender(<TeacherHeaderCard teacher={teacher} {...base} canToggleBlocked={false} />)
    expect(screen.queryByRole("button", { name: /Actions/ })).not.toBeInTheDocument()
  })
})
