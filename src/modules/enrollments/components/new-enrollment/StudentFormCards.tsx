import { useState, type ReactNode } from "react"
import { Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import type { Level, SchoolClass } from "@/modules/academic/academic.api"
import { ChoiceCards } from "@/shared/components/form-screen/ChoiceCards"
import { FormCard } from "@/shared/components/form-screen/FormCard"
import { FormField } from "@/shared/components/form-screen/FormField"
import { NationalityCombobox } from "@/shared/components/NationalityCombobox"
import { yesterdayInBusinessTimezone } from "@/shared/lib/date-validation"
import type { EnrollmentIdentityDraft } from "@/shared/lib/enrollment-class-flow"
import { BIRTH_PLACE_MAX, SEX_LABELS, type Sex } from "@/shared/lib/identity"
import { normalizePhoneInput } from "@/shared/utils/phone"
import type { FieldKey } from "./enrollment-form.helpers"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

/** Ce que chaque carte attend de la page : la saisie, et l'état d'affichage de chaque champ. */
export type FormBinding = {
  form: EnrollmentIdentityDraft
  set: <K extends keyof EnrollmentIdentityDraft>(key: K, value: EnrollmentIdentityDraft[K]) => void
  errorOf: (key: FieldKey) => string | null
  leave: (key: FieldKey) => void
}

// Deux champs par ligne au plus (maquette), un seul quand la carte est trop étroite.
const grid = "grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(15rem,calc(50%-0.5rem))),1fr))] items-start gap-x-4 gap-y-5"
const sexOptions = (Object.keys(SEX_LABELS) as Sex[]).map((value) => ({ value, label: SEX_LABELS[value] }))
const repeatingOptions = [{ value: "false" as const, label: "Non" }, { value: "true" as const, label: "Oui" }]

export function IdentityCard({ binding, title, pluralLower, onBirthInput, birthDateHint }: {
  binding: FormBinding
  title: string
  pluralLower: string
  /** Message d'une date saisie mais irréelle, ou null. */
  onBirthInput: (error: string | null) => void
  /** Date déjà enregistrée à corriger, sans bloquer le reste. */
  birthDateHint: string | null
}) {
  const { form, set, errorOf, leave } = binding
  const text = (key: "lastName" | "firstName" | "birthPlace" | "matricule") => ({
    value: form[key],
    onChange: (event: { target: { value: string } }) => set(key, event.target.value),
  })
  return (
    <FormCard titleId="student-identity-title" title={title} data-tour="enrollment-new-identity">
      <div className={grid}>
        <FormField id="last-name" label="Nom" required error={errorOf("lastName")} onLeave={() => leave("lastName")}>
          {(control) => <Input {...control} {...text("lastName")} autoComplete="off" />}
        </FormField>
        <FormField id="first-name" label="Prénom" required error={errorOf("firstName")} onLeave={() => leave("firstName")}>
          {(control) => <Input {...control} {...text("firstName")} autoComplete="off" />}
        </FormField>
        <FormField id="birth-date" label="Date de naissance" error={errorOf("birthDate")} help={birthDateHint ? <span className="text-danger-strong">{birthDateHint}</span> : undefined} onLeave={() => leave("birthDate")}>
          {(control) => (
            <Input {...control} type="date" max={yesterdayInBusinessTimezone()} value={form.birthDate}
              aria-invalid={control["aria-invalid"] ?? (birthDateHint ? true : undefined)}
              onInput={(event) => onBirthInput(event.currentTarget.validity.badInput ? "Date de naissance invalide : indiquez une date réelle." : null)}
              onChange={(event) => { onBirthInput(null); set("birthDate", event.target.value) }} />
          )}
        </FormField>
        <FormField id="enrollment-birth-place" label="Lieu de naissance" required error={errorOf("birthPlace")} onLeave={() => leave("birthPlace")}>
          {(control) => <Input {...control} {...text("birthPlace")} maxLength={BIRTH_PLACE_MAX + 20} placeholder="Ex. Abidjan" />}
        </FormField>
        <ChoiceCards idPrefix="enrollment-sex" legend="Sexe" required checkmark value={form.sex} options={sexOptions}
          onChange={(value) => set("sex", value)} onBlur={() => leave("sex")} error={errorOf("sex")} gridClassName="grid-cols-2" />
        <FormField id="matricule" label="Matricule" optional error={errorOf("matricule")} help={`Chaque matricule renseigné doit être unique parmi les ${pluralLower}.`}>
          {(control) => <Input {...control} {...text("matricule")} placeholder="Ex. ETS-234982" autoComplete="off" />}
        </FormField>
        <FormField id="enrollment-nationality" label="Nationalité" required error={errorOf("nationality")} onLeave={() => leave("nationality")}>
          {(control) => <NationalityCombobox {...control} className={`${control.className} bg-card`} required value={form.nationality} onChange={(code) => set("nationality", code)} />}
        </FormField>
        <ChoiceCards idPrefix="enrollment-repeating" legend="Redoublant pour cette année scolaire" required checkmark value={form.isRepeating} options={repeatingOptions}
          onChange={(value) => set("isRepeating", value)} onBlur={() => leave("isRepeating")} error={errorOf("isRepeating")} gridClassName="grid-cols-2" />
      </div>
    </FormCard>
  )
}

export function AssignmentCard({ binding, levels, classes, levelId, classId, onLevel, onClass, levelsLoading, classesLoading, levelDisabled, classDisabled, children }: {
  binding: FormBinding
  levels: Level[]
  classes: SchoolClass[]
  levelId: string
  classId: string
  onLevel: (id: string) => void
  onClass: (id: string) => void
  levelsLoading: boolean
  classesLoading: boolean
  levelDisabled: boolean
  classDisabled: boolean
  /** Création de classe et effectif de la classe choisie. */
  children?: ReactNode
}) {
  const studentLabels = useStudentLabels()
  const skeleton = (label: string) => <div role="status" aria-label={label}><Skeleton className="h-[3.25rem] rounded-md" /></div>
  return (
    <FormCard titleId="target-class-title" title="Affectation" data-tour="enrollment-new-class">
      <div className={grid}>
        <FormField id="enrollment-level" label="Niveau visé">
          {(control) => levelsLoading ? skeleton("Chargement des niveaux") : (
            <Select value={levelId} onValueChange={onLevel} disabled={levelDisabled}>
              <SelectTrigger {...control}><SelectValue placeholder="Choisir un niveau" /></SelectTrigger>
              <SelectContent>{levels.map((level) => <SelectItem key={level.id} value={level.id} className="min-h-11">{level.name}</SelectItem>)}</SelectContent>
            </Select>
          )}
        </FormField>
        <FormField id="enrollment-class" label="Classe visée" required help="Les classes proposées dépendent du niveau." error={binding.errorOf("classId")} onLeave={() => binding.leave("classId")}>
          {(control) => classesLoading ? skeleton("Chargement des classes") : (
            <Select value={classId} onValueChange={onClass} disabled={classDisabled}>
              <SelectTrigger {...control}><SelectValue placeholder="Choisir une classe" /></SelectTrigger>
              <SelectContent>
                {classes.map((item) => (
                  <SelectItem key={item.id} value={item.id} className="min-h-11">
                    {item.name} · {item.level.name} · {item.studentCount} {item.studentCount === 1 ? `${studentLabels.singularLower} confirmé` : `${studentLabels.pluralLower} confirmés`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>
      </div>
      {children}
    </FormCard>
  )
}

export function ParentCard({ binding }: { binding: FormBinding }) {
  const { form, set, errorOf, leave } = binding
  const secondNeeded = Boolean(form.parentName2 || form.parentPhone2 || errorOf("parentName2") || errorOf("parentPhone2"))
  const [secondOpen, setSecondOpen] = useState(secondNeeded)
  const [openedByUser, setOpenedByUser] = useState(false)
  // Une fois ouverts, les champs le restent : vider une valeur ne doit pas les faire disparaître en cours de frappe.
  if (secondNeeded && !secondOpen) setSecondOpen(true)
  return (
    <FormCard titleId="parent-title" title="Contact parent" description="Le nom et le téléphone se renseignent ensemble." data-tour="enrollment-new-parent"
      badge={<span className="rounded-full bg-neutral-soft px-2.5 py-0.5 text-xs font-bold text-neutral-strong">Facultatif</span>}>
      <div className={grid}>
        <FormField id="parent-name" label="Nom du parent" error={errorOf("parentName")} onLeave={() => leave("parentName")}>
          {(control) => <Input {...control} value={form.parentName} placeholder="Ex. Parent Koffi" onChange={(event) => set("parentName", event.target.value)} />}
        </FormField>
        <FormField id="parent-phone" label="Téléphone" error={errorOf("parentPhone")} onLeave={() => leave("parentPhone")}>
          {(control) => <Input {...control} inputMode="tel" value={form.parentPhone} placeholder="2250700000000" onChange={(event) => set("parentPhone", normalizePhoneInput(event.target.value))} />}
        </FormField>
        <FormField id="parent-email" label="E-mail du parent" className="col-span-full" error={errorOf("parentEmail")} onLeave={() => leave("parentEmail")}>
          {(control) => <Input {...control} type="email" value={form.parentEmail} placeholder="nom@exemple.com" onChange={(event) => set("parentEmail", event.target.value)} />}
        </FormField>
        {secondOpen ? (
          <>
            <FormField id="parent-name-2" label="Nom du second parent" error={errorOf("parentName2")} onLeave={() => leave("parentName2")}>
              {(control) => <Input {...control} autoFocus={openedByUser} value={form.parentName2} onChange={(event) => set("parentName2", event.target.value)} />}
            </FormField>
            <FormField id="parent-phone-2" label="Second téléphone" error={errorOf("parentPhone2")} onLeave={() => leave("parentPhone2")}>
              {(control) => <Input {...control} inputMode="tel" value={form.parentPhone2} placeholder="2250700000000" onChange={(event) => set("parentPhone2", normalizePhoneInput(event.target.value))} />}
            </FormField>
          </>
        ) : null}
      </div>
      {secondOpen ? null : (
        <Button type="button" variant="ghost" className="min-h-11 rounded-md px-2 font-bold text-brand-strong" onClick={() => { setOpenedByUser(true); setSecondOpen(true) }}>
          <Plus aria-hidden="true" className="h-4 w-4" />Ajouter un second parent
        </Button>
      )}
    </FormCard>
  )
}
