import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { deleteDocument, listDocuments } from "@/shared/api/documents.api"

import { TeacherDocumentsTab } from "../TeacherDocumentsTab"

vi.mock("@/shared/api/documents.api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/shared/api/documents.api")>(),
  listDocuments: vi.fn(),
  deleteDocument: vi.fn(),
  uploadDocument: vi.fn(),
}))

const doc = (id: string, name: string, createdAt: string) => ({ id, name, createdAt, type: "contrat", entityType: "teacher", entityId: "t1", uploadedBy: "u", url: "x" })

const renderTab = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><TeacherDocumentsTab teacherId="t1" /></QueryClientProvider>)
}

describe("TeacherDocumentsTab", () => {
  beforeEach(() => vi.clearAllMocks())

  it("affiche le compteur, la liste puis la zone de dépôt réduite, sans colonne Taille", async () => {
    vi.mocked(listDocuments).mockResolvedValue([doc("1", "Contrat de travail", "2026-10-01T10:00:00Z"), doc("2", "Diplôme", "2026-10-02T10:00:00Z")] as never)
    renderTab()
    expect(await screen.findByText("Documents (2)")).toBeInTheDocument()
    expect(screen.getByText("PDF, JPG, JPEG ou PNG · 10 Mo max")).toBeInTheDocument()
    expect(screen.queryByText("Taille")).not.toBeInTheDocument()
    const table = screen.getByTestId("teacher-documents-table")
    const dropzone = screen.getByTestId("document-upload-dropzone")
    expect(table.compareDocumentPosition(dropzone) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getAllByRole("button", { name: /^Voir/ })).toHaveLength(2)
  })

  it("demande confirmation (irréversible) avant de supprimer", async () => {
    vi.mocked(listDocuments).mockResolvedValue([doc("1", "Contrat de travail", "2026-10-01T10:00:00Z")] as never)
    vi.mocked(deleteDocument).mockResolvedValue(undefined)
    renderTab()
    fireEvent.click(await screen.findByRole("button", { name: /^Supprimer Contrat/ }))
    expect(await screen.findByText("Cette action est irréversible.")).toBeInTheDocument()
    expect(deleteDocument).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Supprimer" }))
    await waitFor(() => expect(deleteDocument).toHaveBeenCalledWith("1"))
  })

  it("affiche l'état vide avec la zone de dépôt", async () => {
    vi.mocked(listDocuments).mockResolvedValue([])
    renderTab()
    expect(await screen.findByText("Aucun document pour ce professeur")).toBeInTheDocument()
    expect(screen.getByTestId("document-upload-dropzone")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "+ Ajouter un document" })).toBeInTheDocument()
  })

  it("propose de réessayer en cas d'erreur", async () => {
    vi.mocked(listDocuments).mockRejectedValue(new Error("x"))
    renderTab()
    expect(await screen.findByRole("button", { name: /Réessayer/ })).toBeInTheDocument()
  })
})
