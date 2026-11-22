/**
 * Photo de profil : la valeur est stockée telle quelle (data URL) dans `users.profile_photo_url`
 * et renvoyée avec chaque fiche de la liste des professeurs (jusqu'à 200 par requête).
 * On la recadre donc en carré et on la réduit avant l'envoi : quelques dizaines de Ko
 * au lieu de plusieurs Mo, et un rendu rond sans déformation.
 */
export const PROFILE_PHOTO_SIDE = 256
const PROFILE_PHOTO_QUALITY = 0.85

export type SquareCrop = { sx: number; sy: number; side: number; target: number }

/** Plus grand carré centré dans l'image, et taille de sortie (jamais agrandie au-delà de la source). */
export const computeSquareCrop = (width: number, height: number, maxSide = PROFILE_PHOTO_SIDE): SquareCrop => {
  const side = Math.min(width, height)
  return {
    sx: Math.floor((width - side) / 2),
    sy: Math.floor((height - side) / 2),
    side,
    target: Math.min(side, maxSide),
  }
}

const readAsDataUrl = (file: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "")
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

/**
 * Convertit un fichier image en data URL JPEG carrée et légère.
 * Si le navigateur ne sait pas décoder/dessiner l'image, on retombe sur la lecture brute du fichier.
 */
export const fileToProfilePhotoDataUrl = async (file: File): Promise<string> => {
  try {
    const bitmap = await createImageBitmap(file)
    const { sx, sy, side, target } = computeSquareCrop(bitmap.width, bitmap.height)
    const canvas = document.createElement("canvas")
    canvas.width = target
    canvas.height = target
    const context = canvas.getContext("2d")
    if (!context || side <= 0) {
      bitmap.close()
      return await readAsDataUrl(file)
    }
    // Fond blanc : un PNG transparent deviendrait noir une fois converti en JPEG.
    context.fillStyle = "white"
    context.fillRect(0, 0, target, target)
    context.drawImage(bitmap, sx, sy, side, side, 0, 0, target, target)
    bitmap.close()
    return canvas.toDataURL("image/jpeg", PROFILE_PHOTO_QUALITY)
  } catch {
    return readAsDataUrl(file)
  }
}
