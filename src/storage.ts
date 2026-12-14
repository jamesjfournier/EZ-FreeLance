const STORAGE_KEY = 'freelance-pricing-tool.sqlite.b64'

function encode(bytes: Uint8Array): string {
  let binary = ''
  const size = 0x8000
  for (let index = 0; index < bytes.length; index += size) {
    binary += String.fromCharCode(...bytes.subarray(index, index + size))
  }
  return btoa(binary)
}

function decode(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

function asBytes(value: unknown): Uint8Array | null {
  if (!value) return null
  if (value instanceof Uint8Array) return value
  if (Array.isArray(value) && value.every((item) => typeof item === 'number')) {
    return new Uint8Array(value)
  }
  if (typeof value === 'object' && value && 'length' in value) {
    const length = Number((value as { length: number }).length)
    if (Number.isFinite(length)) {
      const copy = new Uint8Array(length)
      const source = value as ArrayLike<number>
      for (let index = 0; index < length; index += 1) copy[index] = source[index]
      return copy
    }
  }
  return null
}

export const storage = {
  load(): Uint8Array | null {
    if (window.desktop) return asBytes(window.desktop.readDatabase())
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved ? decode(saved) : null
  },
  save(bytes: Uint8Array): void {
    if (window.desktop) {
      window.desktop.writeDatabase(bytes)
      return
    }
    localStorage.setItem(STORAGE_KEY, encode(bytes))
  },
  clear(): void {
    if (window.desktop) {
      window.desktop.clearDatabase()
      return
    }
    localStorage.removeItem(STORAGE_KEY)
  },
  locationLabel(): string {
    if (window.desktop) return window.desktop.databasePath
    return 'Saved in this browser on this computer, as a SQLite database.'
  },
}
