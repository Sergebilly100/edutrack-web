import { useNavigate } from "react-router-dom"

import { ProfileMenuSheet } from "@/shared/components/layout/ProfileMenuSheet"
import { useAuthStore } from "@/shared/store/auth.store"

type TeacherProfileMenuProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onLogout: () => void
}

/** Panneau du bas ouvert par le bouton profil du professeur : identité, apparence, aide et déconnexion. */
export function TeacherProfileMenu({ open, onOpenChange, onLogout }: TeacherProfileMenuProps) {
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)

  return (
    <ProfileMenuSheet
      open={open}
      onOpenChange={onOpenChange}
      name={user?.name ?? "Professeur"}
      subtitle="Professeur · IvoirEdu"
      photoUrl={user?.profilePhotoUrl}
      onHelp={() => {
        onOpenChange(false)
        navigate("/aide")
      }}
      onLogout={onLogout}
    />
  )
}
