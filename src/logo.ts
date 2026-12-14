export const LOGO_WIDTH = 720
export const LOGO_HEIGHT = 160
export const LOGO_RECOMMENDED = `${LOGO_WIDTH} × ${LOGO_HEIGHT} pixels`

const MAX_BYTES = 4_000_000

export type PreparedLogo = {
  dataUrl: string
  width: number
  height: number
}

export function fitLogo(
  width: number,
  height: number,
  maxWidth: number,
  maxHeight: number,
): { width: number; height: number } | null {
  if (!(width > 0) || !(height > 0) || !(maxWidth > 0) || !(maxHeight > 0)) return null
  const scale = Math.min(maxWidth / width, maxHeight / height)
  return { width: width * scale, height: height * scale }
}

export function assertLogoFit(): void {
  const fitted = fitLogo(LOGO_WIDTH, LOGO_HEIGHT, 324, 46)
  if (!fitted) throw new Error('A recommended logo should fit the PDF header.')
  if (Math.abs(fitted.height - 46) > 0.01) throw new Error('A 720 × 160 logo should use the full header height.')
  if (fitted.width > 324) throw new Error('A 720 × 160 logo should stay clear of the amount due.')
}

function logoType(file: File): boolean {
  if (file.type === 'image/png' || file.type === 'image/jpeg' || file.type === 'image/webp') return true
  return /\.(png|jpe?g|webp)$/i.test(file.name)
}

export async function prepareLogo(file: File): Promise<PreparedLogo> {
  if (!logoType(file)) throw new Error('Use a PNG, JPG, or WebP logo.')
  if (file.size > MAX_BYTES) throw new Error('That file is over 4 MB. Use a smaller image.')
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, LOGO_WIDTH / bitmap.width, LOGO_HEIGHT / bitmap.height)
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not read that image.')
    context.drawImage(bitmap, 0, 0, width, height)
    return { dataUrl: canvas.toDataURL('image/png'), width, height }
  } finally {
    bitmap.close()
  }
}
