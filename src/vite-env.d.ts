/// <reference types="vite/client" />

interface DesktopApi {
  platform: string
  databasePath: string
  readDatabase: () => Uint8Array | null
  writeDatabase: (data: Uint8Array) => void
  clearDatabase: () => void
}

interface Window {
  desktop?: DesktopApi
}
