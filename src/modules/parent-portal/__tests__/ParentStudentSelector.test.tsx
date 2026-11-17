import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { ParentStudentSelector } from "../ParentStudentSelector"

const students = [
  { id: "aya", first_name: "Aya", last_name: "Koné", class_name: "6ème A" },
  { id: "yao", first_name: "Yao", last_name: "Koné", class_name: "5ème B" },
]

describe("ParentStudentSelector", () => {
  it("affiche une carte par enfant et signale l'enfant actif", () => {
    const onSelect = vi.fn()
    render(<ParentStudentSelector students={students} selectedStudentId="aya" onSelect={onSelect} />)

    expect(screen.getByRole("radiogroup", { name: "Sélectionner un enfant" })).toBeInTheDocument()
    expect(screen.getByRole("radio", { name: /KONÉ Aya/ })).toHaveAttribute("aria-checked", "true")
    expect(screen.getByRole("radio", { name: /KONÉ Yao/ })).toHaveAttribute("aria-checked", "false")

    fireEvent.click(screen.getByRole("radio", { name: /KONÉ Yao/ }))
    expect(onSelect).toHaveBeenCalledWith("yao")
  })

  it("affiche l'identité de l'enfant unique, sans liste déroulante", () => {
    render(<ParentStudentSelector students={[students[0]!]} selectedStudentId="aya" onSelect={vi.fn()} />)

    expect(screen.getByText("Votre enfant")).toBeInTheDocument()
    expect(screen.getByText("KONÉ Aya")).toBeInTheDocument()
    expect(screen.getByText("6ème A")).toBeInTheDocument()
    expect(screen.queryByRole("radio")).not.toBeInTheDocument()
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument()
  })

  it("ne rend rien sans enfant", () => {
    const { container } = render(<ParentStudentSelector students={[]} selectedStudentId="" onSelect={vi.fn()} />)
    expect(container.querySelector("[data-tour='parent-student-selector']")?.childElementCount ?? 0).toBe(0)
  })
})
