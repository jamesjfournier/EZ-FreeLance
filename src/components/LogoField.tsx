import { useRef, useState, type DragEvent } from 'react'
import { LOGO_RECOMMENDED, prepareLogo, type PreparedLogo } from '../logo'

export function LogoField({
  logoDataUrl,
  onLogo,
}: {
  logoDataUrl: string
  onLogo: (logo: PreparedLogo | null) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)

  async function take(file: File | undefined) {
    if (!file) return
    setReading(true)
    setError('')
    try {
      onLogo(await prepareLogo(file))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not use that image.')
    } finally {
      setReading(false)
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setOver(false)
    void take(event.dataTransfer.files[0])
  }

  return (
    <div className="field">
      <span>Logo</span>
      <div
        className={over ? 'logo-drop over' : 'logo-drop'}
        onDragEnter={(event) => {
          event.preventDefault()
          setOver(true)
        }}
        onDragOver={(event) => {
          event.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        {logoDataUrl ? (
          <img src={logoDataUrl} alt="Logo preview" />
        ) : (
          <p>{reading ? 'Reading the logo…' : 'Drag and drop your logo here'}</p>
        )}
        <button type="button" className="text-btn" onClick={() => inputRef.current?.click()}>
          {logoDataUrl ? 'Replace logo' : 'Browse for a file'}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
          aria-label="Freelance logo"
          onChange={(event) => {
            void take(event.target.files?.[0])
            event.target.value = ''
          }}
        />
      </div>
      <p className="hint">
        Recommended size: {LOGO_RECOMMENDED}. A wide logo sits centered at the top of the sidebar, and in the top left of
        the client PDF. Taller logos are scaled down to fit. PNG, JPG, or WebP.
      </p>
      {logoDataUrl && (
        <button type="button" className="text-btn" onClick={() => onLogo(null)}>
          Remove logo
        </button>
      )}
      {error && <p className="field-error">{error}</p>}
    </div>
  )
}
