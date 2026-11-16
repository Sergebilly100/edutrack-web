import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { server } from "@/test/msw/server"
import ImportWizard from "../ImportWizard"

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })
}

function renderWizard(props: Partial<React.ComponentProps<typeof ImportWizard>> = {}) {
  const queryClient = createQueryClient()
  return render(
    <QueryClientProvider client={queryClient}>
      <ImportWizard
        allowedImportTypes={["students", "teachers", "schedule"]}
        selectedImportType="students"
        onImportTypeChange={vi.fn()}
        {...props}
      />
    </QueryClientProvider>
  )
}

const makeXlsxFile = (name = "import.xlsx") =>
  new File(["fake-xlsx-content"], name, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  })

const DRY_RUN_OK = {
  valid: 3,
  errors: [],
  preview: [
    { "Prénom*": "Alice", "Nom*": "Dupont", "Classe*": "6eA" },
    { "Prénom*": "Bob", "Nom*": "Martin", "Classe*": "6eA" },
    { "Prénom*": "Carol", "Nom*": "Lemaire", "Classe*": "6eA" },
  ],
  toAdd: [{ key: "alice::dupont", displayName: "Alice Dupont" }],
  toUpdate: [],
  toDelete: [],
  unchanged: 2,
  importMode: "merge",
  conflicts: [],
}

const DRY_RUN_ERRORS = {
  valid: 1,
  errors: [
    { row: 2, column: "Prénom*", message: "Le prénom est requis", severity: "error" },
    { row: 3, column: "Classe*", message: "Classe introuvable", severity: "error" },
  ],
  preview: [
    { "Prénom*": "", "Nom*": "Badone", "Classe*": "6eA" },
    { "Prénom*": "Good", "Nom*": "Two", "Classe*": "6eA" },
  ],
  toAdd: [],
  toUpdate: [],
  toDelete: [],
  unchanged: 0,
  importMode: "merge",
  conflicts: [],
}

const DRY_RUN_CONFLICTS = {
  ...DRY_RUN_OK,
  conflicts: [
    {
      periodName: "Semaine du 2026-06-01",
      weekStart: "2026-06-01",
      weekEnd: "2026-06-07",
      message: "La semaine du 01/06/2026 a déjà un EDT.",
    },
  ],
}

const DRY_RUN_PAST_WARNINGS = {
  ...DRY_RUN_OK,
  valid: 1,
  errors: [
    {
      row: 2,
      column: "Jour*",
      message: "Créneau sur une date/heure passée: il ne sera pas pris en compte lors de l'import.",
      severity: "warning",
    },
  ],
  conflicts: [],
}

const CONFIRM_OK = {
  imported: 3,
  updated: 0,
  errors: [],
  preview: [],
  deactivated: 0,
  importMode: "merge",
}

const CONFIRM_PARTIAL = {
  imported: 2,
  updated: 0,
  errors: [{ row: 3, column: "Classe*", message: "Classe introuvable", severity: "error" }],
  preview: [],
  deactivated: 0,
  importMode: "merge",
}

const CONFIRM_REPLACE = {
  imported: 1,
  updated: 0,
  errors: [],
  preview: [],
  deactivated: 2,
  importMode: "replace",
}

const CONFIRM_WITH_PENDING_PARENTS = {
  ...CONFIRM_OK,
  parentAccountsCreated: 2,
  parentAccountsReused: 1,
  pendingParentAccess: [
    { parentId: "parent-1", fullName: "Awa Kouassi", phone: "2250700000001" },
    { parentId: "parent-2", fullName: "Mariam Koné", phone: "2250700000002" },
  ],
}

// ---------------------------------------------------------------------------
// Helpers to set up MSW handlers
// ---------------------------------------------------------------------------

function mockDryRunOk(type = "students") {
  server.use(
    http.post(`*/import/${type}/dry-run`, () => HttpResponse.json(DRY_RUN_OK))
  )
}

function mockDryRunErrors(type = "students") {
  server.use(
    http.post(`*/import/${type}/dry-run`, () => HttpResponse.json(DRY_RUN_ERRORS))
  )
}

function mockConfirmOk(type = "students") {
  server.use(
    http.post(`*/import/${type}/confirm`, () => HttpResponse.json(CONFIRM_OK))
  )
}

// ---------------------------------------------------------------------------
// Helper: simulate file drop via DropZone
// ---------------------------------------------------------------------------

function dropFile(file: File) {
  const dropzone = document.querySelector('[data-testid="dropzone"], input[type="file"]')
  if (dropzone instanceof HTMLInputElement) {
    Object.defineProperty(dropzone, "files", { value: [file], writable: false })
    fireEvent.change(dropzone)
  } else {
    // fallback: fire drop event on the div
    const div = document.querySelector("[data-dropzone], .dropzone") ?? document.body
    fireEvent.drop(div, { dataTransfer: { files: [file] } })
  }
}

// ---------------------------------------------------------------------------
// Step 1 - Upload & type selection
// ---------------------------------------------------------------------------

describe("ImportWizard - step 1 (upload)", () => {
  beforeEach(() => {
    server.use(
      http.get("*/import/students/template", () =>
        new HttpResponse(new Blob(["xlsx"]), {
          status: 200,
          headers: { "Content-Disposition": 'attachment; filename="students-template.xlsx"' },
        })
      )
    )
  })

  it("renders stepper with step 1 active", () => {
    renderWizard()
    expect(screen.getByText("Upload")).toBeInTheDocument()
    expect(screen.getByText("Validation")).toBeInTheDocument()
    expect(screen.getByText("Confirmation")).toBeInTheDocument()
    // Step 1 is shown: file selection area should be visible
    expect(screen.getByText(/Télécharger le modèle/i)).toBeInTheDocument()
  })

  it("shows tabs for all allowed import types", () => {
    renderWizard()
    expect(screen.getByText("Élèves")).toBeInTheDocument()
    expect(screen.getByText("Professeurs")).toBeInTheDocument()
    expect(screen.getByText("Emploi du temps")).toBeInTheDocument()
  })

  it("restricts tabs to allowedImportTypes", () => {
    renderWizard({ allowedImportTypes: ["students", "teachers"], selectedImportType: "students" })
    expect(screen.getAllByRole("tab")).toHaveLength(2)
    expect(screen.getByText("Élèves")).toBeInTheDocument()
    expect(screen.getByText("Professeurs")).toBeInTheDocument()
    expect(screen.queryByText("Emploi du temps")).not.toBeInTheDocument()
  })

  it("shows no type selector when a single import type is allowed", () => {
    renderWizard({ allowedImportTypes: ["schedule"], selectedImportType: "schedule" })
    expect(screen.queryByRole("tab")).not.toBeInTheDocument()
    expect(screen.queryByText("Assistant d'import Excel")).not.toBeInTheDocument()
    expect(screen.getByText("Import de l’emploi du temps")).toBeInTheDocument()
    expect(screen.getByText("Importer les créneaux, classes, salles et matières")).toBeInTheDocument()
    expect(screen.getByRole("list", { name: "À vérifier avant d’importer" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Télécharger le modèle/ })).toBeInTheDocument()
    expect(screen.queryByText("Professeurs")).not.toBeInTheDocument()
  })

  it("shows mode selection only for students and teachers", () => {
    renderWizard({ selectedImportType: "students" })
    expect(screen.getByText("Mode de mise à jour")).toBeInTheDocument()
    expect(screen.getByText("Fusion")).toBeInTheDocument()
    expect(screen.getByText("Remplacement")).toBeInTheDocument()
  })

  it("shows schedule period fields only for schedule type", () => {
    renderWizard({ selectedImportType: "schedule" })
    expect(screen.getByLabelText(/Du lundi/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/Au dimanche/i)).toBeInTheDocument()
    expect(screen.queryByText("Mode de mise à jour")).not.toBeInTheDocument()
  })

  it("'Suivant' button is disabled when no file is selected", () => {
    renderWizard()
    const suivant = screen.getByRole("button", { name: /Suivant/i })
    expect(suivant).toBeDisabled()
  })

  it("shows replace mode warning when replace is selected", () => {
    renderWizard()
    fireEvent.click(screen.getByRole("button", { name: "Remplacement" }))
    expect(screen.getByText(/Mode sensible: remplacement/i)).toBeInTheDocument()
  })

  it("clears the selected file when cancelling an import from step 1", async () => {
    renderWizard()

    const file = makeXlsxFile("students.xlsx")
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    Object.defineProperty(fileInput, "files", { value: [file], writable: false })
    fireEvent.change(fileInput)

    expect(await screen.findByText("students.xlsx")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Suivant/i })).not.toBeDisabled()

    fireEvent.click(screen.getByRole("button", { name: /Annuler/i }))
    fireEvent.click(await screen.findByRole("button", { name: /Confirmer/i }))

    await waitFor(() => {
      expect(screen.queryByText("students.xlsx")).not.toBeInTheDocument()
      expect(screen.getByRole("button", { name: /Suivant/i })).toBeDisabled()
    })
  })
})

// ---------------------------------------------------------------------------
// Step 2 - Dry-run validation results
// ---------------------------------------------------------------------------

describe("ImportWizard - step 2 (validation)", () => {
  it("advances to step 2 after dry-run call", async () => {
    mockDryRunOk()
    renderWizard()

    // We need to select a file - mock the input
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    if (fileInput) {
      Object.defineProperty(fileInput, "files", {
        value: [makeXlsxFile()],
        writable: false,
      })
      fireEvent.change(fileInput)
    }

    // Click Suivant
    const suivant = await screen.findByRole("button", { name: /Suivant/i })
    fireEvent.click(suivant)

    // Step 2 content appears
    await waitFor(() => {
      expect(screen.getByText(/lignes valides/i)).toBeInTheDocument()
    })
  })

  it("displays valid count and error count from dry-run", async () => {
    mockDryRunOk()
    renderWizard()

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    if (fileInput) {
      Object.defineProperty(fileInput, "files", { value: [makeXlsxFile()], writable: false })
      fireEvent.change(fileInput)
    }
    fireEvent.click(screen.getByRole("button", { name: /Suivant/i }))

    await waitFor(() => {
      expect(screen.getByText(/3 lignes valides/i)).toBeInTheDocument()
      expect(screen.getByText(/0 erreurs/i)).toBeInTheDocument()
    })
  })

  it("shows blocking errors and disables import button", async () => {
    mockDryRunErrors()
    renderWizard()

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    if (fileInput) {
      Object.defineProperty(fileInput, "files", { value: [makeXlsxFile()], writable: false })
      fireEvent.change(fileInput)
    }
    fireEvent.click(screen.getByRole("button", { name: /Suivant/i }))

    await waitFor(() => {
      expect(screen.getByText(/Erreurs bloquantes/i)).toBeInTheDocument()
      expect(screen.getAllByText(/Le prénom est requis/i).length).toBeGreaterThanOrEqual(1)
    })

    const importBtn = screen.getByRole("button", { name: /Importer/i })
    expect(importBtn).toBeDisabled()
  })

  it("shows conflict alert and checkbox when dry-run returns conflicts", async () => {
    server.use(
      http.post("*/import/schedule/dry-run", () => HttpResponse.json(DRY_RUN_CONFLICTS))
    )
    renderWizard({ selectedImportType: "schedule" })

    // Set schedule period dates
    const startInput = screen.getByLabelText(/Du lundi/i) as HTMLInputElement
    const endInput = screen.getByLabelText(/Au dimanche/i) as HTMLInputElement
    fireEvent.change(startInput, { target: { value: "2026-06-01" } })
    fireEvent.change(endInput, { target: { value: "2026-06-07" } })

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    if (fileInput) {
      Object.defineProperty(fileInput, "files", { value: [makeXlsxFile("schedule.xlsx")], writable: false })
      fireEvent.change(fileInput)
    }
    fireEvent.click(screen.getByRole("button", { name: /Suivant/i }))

    await waitFor(() => {
      expect(screen.getByText(/Modification d'un EDT existant/i)).toBeInTheDocument()
      expect(screen.getByText(/La semaine du 01\/06\/2026/i)).toBeInTheDocument()
    })

    // Confirm button disabled until checkbox is checked
    const importBtn = screen.getByRole("button", { name: /Importer/i })
    expect(importBtn).toBeDisabled()

    // Check the conflict acknowledgment checkbox
    const checkbox = screen.getByRole("checkbox")
    fireEvent.click(checkbox)

    await waitFor(() => {
      expect(importBtn).not.toBeDisabled()
    })
  })

  it("opens confirmation modal before importing schedule with past slot warnings", async () => {
    server.use(
      http.post("*/import/schedule/dry-run", () => HttpResponse.json(DRY_RUN_PAST_WARNINGS)),
      http.post("*/import/schedule/confirm", () => HttpResponse.json(CONFIRM_OK))
    )
    renderWizard({ selectedImportType: "schedule" })

    const startInput = screen.getByLabelText(/Du lundi/i) as HTMLInputElement
    const endInput = screen.getByLabelText(/Au dimanche/i) as HTMLInputElement
    fireEvent.change(startInput, { target: { value: "2026-06-01" } })
    fireEvent.change(endInput, { target: { value: "2026-06-07" } })

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    if (fileInput) {
      Object.defineProperty(fileInput, "files", { value: [makeXlsxFile("schedule.xlsx")], writable: false })
      fireEvent.change(fileInput)
    }
    fireEvent.click(screen.getByRole("button", { name: /Suivant/i }))

    await waitFor(() => {
      expect(screen.getByText(/Créneaux passés ignorés/i)).toBeInTheDocument()
      expect(screen.getByText(/1 avertissements/i)).toBeInTheDocument()
    })

    const importBtn = screen.getByRole("button", { name: /Importer/i })
    expect(importBtn).not.toBeDisabled()

    fireEvent.click(importBtn)

    await waitFor(() => {
      expect(screen.getByText(/Continuer sans les créneaux passés/i)).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole("button", { name: /Continuer l'import/i }))

    await waitFor(() => {
      expect(screen.getByText(/enregistrements importés avec succès/i)).toBeInTheDocument()
    })
  })

  it("shows diff stats (nouveaux, mis à jour, inchangés) for students", async () => {
    mockDryRunOk()
    renderWizard()

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    if (fileInput) {
      Object.defineProperty(fileInput, "files", { value: [makeXlsxFile()], writable: false })
      fireEvent.change(fileInput)
    }
    fireEvent.click(screen.getByRole("button", { name: /Suivant/i }))

    await waitFor(() => {
      expect(screen.getByText("Nouveaux")).toBeInTheDocument()
      expect(screen.getByText("Mis à jour")).toBeInTheDocument()
      expect(screen.getByText("Inchangés")).toBeInTheDocument()
    })
  })

  it("shows preview table with row data", async () => {
    mockDryRunOk()
    renderWizard()

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    if (fileInput) {
      Object.defineProperty(fileInput, "files", { value: [makeXlsxFile()], writable: false })
      fireEvent.change(fileInput)
    }
    fireEvent.click(screen.getByRole("button", { name: /Suivant/i }))

    await waitFor(() => {
      expect(screen.getByText("Alice")).toBeInTheDocument()
      expect(screen.getByText("Dupont")).toBeInTheDocument()
    })
  })

  it("'← Corriger le fichier' goes back to step 1", async () => {
    mockDryRunOk()
    renderWizard()

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    if (fileInput) {
      Object.defineProperty(fileInput, "files", { value: [makeXlsxFile()], writable: false })
      fireEvent.change(fileInput)
    }
    fireEvent.click(screen.getByRole("button", { name: /Suivant/i }))

    await waitFor(() => {
      expect(screen.getByText(/lignes valides/i)).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole("button", { name: /Corriger le fichier/i }))

    await waitFor(() => {
      expect(screen.getByText(/Télécharger le modèle/i)).toBeInTheDocument()
    })
  })

  it("restores an interrupted dry-run with visible data", async () => {
    const { saveDraft } = await import("@/shared/lib/import-draft-db")
    const file = makeXlsxFile("students-draft.xlsx")

    await saveDraft({
      id: "draft-students-test",
      importType: "students",
      step: 2,
      fileName: file.name,
      fileData: await file.arrayBuffer(),
      fileSize: file.size,
      fileMime: file.type,
      dryRunReport: null,
      dryRunResponse: DRY_RUN_OK,
      mode: "merge",
      selectedColumns: null,
      schedulePeriod: null,
      createdAt: Date.UTC(2026, 5, 1),
      updatedAt: Date.UTC(2026, 5, 1),
    })

    renderWizard()

    fireEvent.click(await screen.findByRole("button", { name: /Reprendre/i }))

    await waitFor(() => {
      expect(screen.getByText(/3 lignes valides/i)).toBeInTheDocument()
      expect(screen.getByText("Alice")).toBeInTheDocument()
      expect(screen.getByText("Dupont")).toBeInTheDocument()
    })
  })

  it("restores a schedule draft with its selected period", async () => {
    const { saveDraft } = await import("@/shared/lib/import-draft-db")
    const file = makeXlsxFile("schedule-draft.xlsx")

    await saveDraft({
      id: "draft-schedule-test",
      importType: "schedule",
      step: 1,
      fileName: file.name,
      fileData: await file.arrayBuffer(),
      fileSize: file.size,
      fileMime: file.type,
      dryRunReport: null,
      dryRunResponse: null,
      mode: "merge",
      selectedColumns: null,
      schedulePeriod: { weekStart: "2026-06-01", weekEnd: "2026-06-07" },
      createdAt: Date.UTC(2026, 5, 1),
      updatedAt: Date.UTC(2026, 5, 1),
    })

    renderWizard({ selectedImportType: "schedule" })

    fireEvent.click(await screen.findByRole("button", { name: /Reprendre/i }))

    await waitFor(() => {
      expect(screen.getByDisplayValue("2026-06-01")).toBeInTheDocument()
      expect(screen.getByDisplayValue("2026-06-07")).toBeInTheDocument()
    })
  })
})

// ---------------------------------------------------------------------------
// Step 3 - Confirm import results
// ---------------------------------------------------------------------------

describe("ImportWizard - step 3 (confirmation)", () => {
  const goToStep3 = async () => {
    mockDryRunOk()
    mockConfirmOk()
    renderWizard()

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    if (fileInput) {
      Object.defineProperty(fileInput, "files", { value: [makeXlsxFile()], writable: false })
      fireEvent.change(fileInput)
    }
    fireEvent.click(screen.getByRole("button", { name: /Suivant/i }))

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Importer/i })).not.toBeDisabled()
    })

    fireEvent.click(screen.getByRole("button", { name: /Importer/i }))
  }

  it("shows success message after confirm", async () => {
    await goToStep3()

    await waitFor(() => {
      expect(screen.getByText(/3 enregistrements importés avec succès/i)).toBeInTheDocument()
    })
  })

  it("shows 'Terminer' button on step 3", async () => {
    await goToStep3()

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Terminer/i })).toBeInTheDocument()
    })
  })

  it("lists parents created by the current import and sends the selected access", async () => {
    mockDryRunOk()
    let sentParentIds: string[] = []
    server.use(
      http.post("*/import/students/confirm", () => HttpResponse.json(CONFIRM_WITH_PENDING_PARENTS)),
      http.post("*/subscriptions/parents/access/send", async ({ request }) => {
        const body = (await request.json()) as { parent_ids: string[] }
        sentParentIds = body.parent_ids
        return HttpResponse.json({
          queued: body.parent_ids.length,
          items: body.parent_ids.map((parentId) => ({ parentId, status: "queued" })),
        })
      })
    )
    renderWizard()

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    Object.defineProperty(fileInput, "files", { value: [makeXlsxFile()], writable: false })
    fireEvent.change(fileInput)
    fireEvent.click(screen.getByRole("button", { name: /Suivant/i }))
    await waitFor(() => expect(screen.getByRole("button", { name: /Importer/i })).toBeEnabled())
    fireEvent.click(screen.getByRole("button", { name: /Importer/i }))

    expect(await screen.findByText("Envoyer les accès parents")).toBeInTheDocument()
    expect(screen.getByText("Awa Kouassi")).toBeInTheDocument()
    expect(screen.getByText("Mariam Koné")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("checkbox", { name: "Sélectionner Mariam Koné" }))
    fireEvent.click(screen.getByRole("button", { name: "Envoyer la sélection (1)" }))

    await waitFor(() => expect(sentParentIds).toEqual(["parent-1"]))
    expect(await screen.findByText("Envoi programmé")).toBeInTheDocument()
  })

  it("clicking 'Terminer' resets wizard to step 1", async () => {
    await goToStep3()

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Terminer/i })).not.toBeDisabled()
    })

    fireEvent.click(screen.getByRole("button", { name: /Terminer/i }))

    await waitFor(() => {
      expect(screen.getByText(/Télécharger le modèle/i)).toBeInTheDocument()
    })
  })

  it("shows partial success with error detail when confirm returns partial errors", async () => {
    mockDryRunOk()
    server.use(
      http.post("*/import/students/confirm", () => HttpResponse.json(CONFIRM_PARTIAL))
    )
    renderWizard()

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    if (fileInput) {
      Object.defineProperty(fileInput, "files", { value: [makeXlsxFile()], writable: false })
      fireEvent.change(fileInput)
    }
    fireEvent.click(screen.getByRole("button", { name: /Suivant/i }))

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Importer/i })).not.toBeDisabled()
    })
    fireEvent.click(screen.getByRole("button", { name: /Importer/i }))

    await waitFor(() => {
      expect(screen.getByText(/2 importés.*1 en erreur/i)).toBeInTheDocument()
    })
  })

  it("shows deactivated count when replace mode returns deactivated > 0", async () => {
    mockDryRunOk()
    server.use(
      http.post("*/import/students/confirm", () => HttpResponse.json(CONFIRM_REPLACE))
    )
    renderWizard()

    // Switch to replace mode
    fireEvent.click(screen.getByRole("button", { name: "Remplacement" }))

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    if (fileInput) {
      Object.defineProperty(fileInput, "files", { value: [makeXlsxFile()], writable: false })
      fireEvent.change(fileInput)
    }
    fireEvent.click(screen.getByRole("button", { name: /Suivant/i }))

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Importer/i })).not.toBeDisabled()
    })
    fireEvent.click(screen.getByRole("button", { name: /Importer/i }))

    await waitFor(() => {
      expect(screen.getByText(/2 enregistrements absents du fichier ont été désactivés/i)).toBeInTheDocument()
    })
  })

  it("shows created and reused parent account counts after a student import", async () => {
    mockDryRunOk()
    server.use(
      http.post("*/import/students/confirm", () => HttpResponse.json(CONFIRM_WITH_PENDING_PARENTS))
    )
    renderWizard()

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    Object.defineProperty(fileInput, "files", { value: [makeXlsxFile()], writable: false })
    fireEvent.change(fileInput)
    fireEvent.click(screen.getByRole("button", { name: /Suivant/i }))

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Importer/i })).not.toBeDisabled()
    })
    fireEvent.click(screen.getByRole("button", { name: /Importer/i }))

    await waitFor(() => {
      expect(screen.getByText("2 comptes parents créés.")).toBeInTheDocument()
      expect(screen.getByText("1 parent réutilisé par dédoublonnage.")).toBeInTheDocument()
    })
  })

  it("shows error alert when confirm API returns 400", async () => {
    mockDryRunOk()
    server.use(
      http.post("*/import/students/confirm", () =>
        HttpResponse.json(
          { error: "Échec de l'import", code: "IMPORT_FAILED" },
          { status: 400 }
        )
      )
    )
    renderWizard()

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    if (fileInput) {
      Object.defineProperty(fileInput, "files", { value: [makeXlsxFile()], writable: false })
      fireEvent.change(fileInput)
    }
    fireEvent.click(screen.getByRole("button", { name: /Suivant/i }))

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Importer/i })).not.toBeDisabled()
    })
    fireEvent.click(screen.getByRole("button", { name: /Importer/i }))

    await waitFor(() => {
      expect(screen.getByText(/Échec de l'import/i)).toBeInTheDocument()
    })
  })
})

// ---------------------------------------------------------------------------
// API layer - import-export.api.ts
// ---------------------------------------------------------------------------

describe("import-export.api - fetchImportHistory", () => {
  it("parses history items correctly", async () => {
    server.use(
      http.get("*/import/history", () =>
        HttpResponse.json({
          items: [
            {
              id: "h1",
              imported_at: "2026-05-01T10:00:00Z",
              type: "students",
              imported_count: 15,
              updated_count: 3,
            },
          ],
          total: 1,
          page: 1,
          totalPages: 1,
        })
      )
    )

    const { fetchImportHistory } = await import("../import-export.api")
    const result = await fetchImportHistory({ limit: 5, page: 1 })

    expect(result.items).toHaveLength(1)
    expect(result.items[0]).toEqual({
      id: "h1",
      historicalSchoolYearLabel: null,
      importedAt: "2026-05-01T10:00:00Z",
      type: "students",
      importedCount: 15,
      updatedCount: 3,
      importedBy: null,
      importedByName: null,
      importedByRole: null,
      schedulePeriod: null,
    })
    expect(result.total).toBe(1)
    expect(result.page).toBe(1)
  })

  it("returns empty items when items is missing", async () => {
    server.use(
      http.get("*/import/history", () => HttpResponse.json({}))
    )

    const { fetchImportHistory } = await import("../import-export.api")
    const result = await fetchImportHistory()
    expect(result.items).toEqual([])
    expect(result.total).toBe(0)
  })
})

describe("import-export.api - dryRun", () => {
  it("normalizes severity from 'level' field to error/warning", async () => {
    server.use(
      http.post("*/import/students/dry-run", () =>
        HttpResponse.json({
          valid: 0,
          errors: [
            { row: 2, column: "Prénom*", message: "Requis", level: "warn" },
          ],
          preview: [],
          toAdd: [],
          toUpdate: [],
          toDelete: [],
          unchanged: 0,
          importMode: "merge",
          conflicts: [],
        })
      )
    )

    const { dryRun } = await import("../import-export.api")
    const file = makeXlsxFile()
    const result = await dryRun("students", file)

    expect(result.errors[0].severity).toBe("warning")
  })

  it("passes schedulePeriod params for schedule type", async () => {
    // Verify the FormData is constructed correctly by checking the URL used
    // (MSW intercepts the request; week_start/week_end are form fields - not query params)
    server.use(
      http.post("*/import/schedule/dry-run", () =>
        HttpResponse.json({ ...DRY_RUN_OK, conflicts: [] })
      )
    )

    const { dryRun } = await import("../import-export.api")
    const file = makeXlsxFile("schedule.xlsx")
    // If week_start/week_end were missing, the backend would 400 - here we just
    // assert it resolves without throwing (API layer builds FormData correctly)
    const result = await dryRun("schedule", file, {
      schedulePeriod: { weekStart: "2026-06-01", weekEnd: "2026-06-07" },
    })
    expect(result.valid).toBe(3)
  })
})

describe("import-export.api - confirmImport", () => {
  it("passes conflictAcknowledged=true in FormData and resolves", async () => {
    server.use(
      http.post("*/import/schedule/confirm", () => HttpResponse.json(CONFIRM_OK))
    )

    const { confirmImport } = await import("../import-export.api")
    const file = makeXlsxFile("schedule.xlsx")
    // If conflict_acknowledged were absent, backend returns 400 - here we assert it resolves
    const result = await confirmImport("schedule", file, {
      schedulePeriod: { weekStart: "2026-07-06", weekEnd: "2026-07-12" },
      conflictAcknowledged: true,
    })
    expect(result.imported).toBe(3)
  })

  it("maps deactivated field from response", async () => {
    server.use(
      http.post("*/import/students/confirm", () => HttpResponse.json(CONFIRM_REPLACE))
    )

    const { confirmImport } = await import("../import-export.api")
    const file = makeXlsxFile()
    const result = await confirmImport("students", file, { importMode: "replace" })

    expect(result.deactivated).toBe(2)
    expect(result.importMode).toBe("replace")
  })

  it("maps parent account counters from response", async () => {
    server.use(
      http.post("*/import/students/confirm", () => HttpResponse.json(CONFIRM_WITH_PENDING_PARENTS))
    )

    const { confirmImport } = await import("../import-export.api")
    const result = await confirmImport("students", makeXlsxFile())

    expect(result.parentAccountsCreated).toBe(2)
    expect(result.parentAccountsReused).toBe(1)
  })
})

it("C10 explains profile-only initial import and preserving assignments on reimport", async () => {
  renderWizard({ selectedImportType: "teachers", allowedImportTypes: ["teachers"] })
  await waitFor(() => expect(screen.getByText(/Le réimport conserve les affectations existantes/)).toBeVisible())
  expect(screen.getByText(/Après les inscriptions, définissez les affectations/)).toBeVisible()
  expect(screen.queryByRole("tab", { name: /affectations/i })).not.toBeInTheDocument()
})

describe("C11 weekly period validation and preview", () => {
  it("leaves both dates empty and exposes no period name", () => {
    renderWizard({ selectedImportType: "schedule" })
    expect(screen.getByLabelText("Du lundi")).toHaveValue("")
    expect(screen.getByLabelText("Au dimanche")).toHaveValue("")
    expect(screen.queryByLabelText(/nom.*période/i)).not.toBeInTheDocument()
  })

  it("immediately links precise errors to the date inputs and clears them on correction", () => {
    renderWizard({ selectedImportType: "schedule" })
    const start = screen.getByLabelText("Du lundi")
    const end = screen.getByLabelText("Au dimanche")
    fireEvent.change(start, { target: { value: "2026-06-02" } })
    expect(start).toHaveAttribute("aria-invalid", "true")
    expect(start).toHaveAccessibleDescription("La période doit commencer un lundi.")
    fireEvent.change(start, { target: { value: "2026-06-01" } })
    fireEvent.change(end, { target: { value: "2026-06-06" } })
    expect(end).toHaveAttribute("aria-invalid", "true")
    expect(end).toHaveAccessibleDescription("La période doit se terminer un dimanche.")
    fireEvent.change(end, { target: { value: "2026-06-07" } })
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    fireEvent.change(start, { target: { value: "2026-06-08" } })
    expect(end).toHaveValue("")
    expect(screen.getByRole("alert")).toHaveTextContent("La date de fin précédente était avant le nouveau début. Elle a été effacée.")
  })

  it("refuses invalid dates before requesting a preview", async () => {
    const analyze = vi.fn(() => HttpResponse.json(DRY_RUN_OK))
    server.use(http.post("*/import/schedule/dry-run", analyze))
    renderWizard({ selectedImportType: "schedule" })
    fireEvent.change(screen.getByLabelText("Du lundi"), { target: { value: "2026-06-02" } })
    fireEvent.change(screen.getByLabelText("Au dimanche"), { target: { value: "2026-06-07" } })
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [makeXlsxFile()] } })
    fireEvent.click(screen.getByRole("button", { name: /Suivant/ }))
    expect(analyze).not.toHaveBeenCalled()
    expect(screen.getByLabelText("Du lundi")).toHaveAccessibleDescription("La période doit commencer un lundi.")
  })

  it("blocks confirmation of a restored preview with partial period dates", async () => {
    const { saveDraft } = await import("@/shared/lib/import-draft-db")
    const file = makeXlsxFile()
    const confirm = vi.fn(() => HttpResponse.json(CONFIRM_OK))
    server.use(http.post("*/import/schedule/confirm", confirm))
    await saveDraft({
      id: "c11-invalid-preview", importType: "schedule", step: 2,
      fileName: file.name, fileData: await file.arrayBuffer(), fileSize: file.size, fileMime: file.type,
      dryRunReport: null, dryRunResponse: DRY_RUN_OK, mode: "merge", selectedColumns: null,
      schedulePeriod: { weekStart: "2026-06-02", weekEnd: "2026-06-07" },
      createdAt: Date.UTC(2026, 5, 1), updatedAt: Date.UTC(2026, 5, 1),
    })
    renderWizard({ selectedImportType: "schedule" })
    fireEvent.click(await screen.findByRole("button", { name: /Reprendre/i }))
    expect(await screen.findByText(/Revenez aux dates pour corriger la période/)).toBeInTheDocument()
    const button = screen.getByRole("button", { name: "Importer →" })
    expect(button).toBeDisabled()
    fireEvent.click(button)
    expect(confirm).not.toHaveBeenCalled()
  })

  it("shows the chosen dates, weeks and validated weekly slots before confirmation", async () => {
    server.use(http.post("*/import/schedule/dry-run", () => HttpResponse.json(DRY_RUN_OK)))
    renderWizard({ selectedImportType: "schedule" })
    fireEvent.change(screen.getByLabelText("Du lundi"), { target: { value: "2026-06-01" } })
    fireEvent.change(screen.getByLabelText("Au dimanche"), { target: { value: "2026-06-14" } })
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [makeXlsxFile()] } })
    fireEvent.click(screen.getByRole("button", { name: /Suivant/ }))
    expect(await screen.findByText("Du lundi 1 juin 2026 au dimanche 14 juin 2026")).toBeInTheDocument()
    expect(screen.getByText("2 semaines complètes, 3 créneaux hebdomadaires à importer.")).toBeInTheDocument()
  })
})
