const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('desktop', {
  platform: process.platform,
  databasePath: ipcRenderer.sendSync('db:path'),
  readDatabase() {
    return ipcRenderer.sendSync('db:read')
  },
  writeDatabase(data) {
    const result = ipcRenderer.sendSync('db:write', data)
    if (result !== true) {
      throw new Error(typeof result === 'string' ? result : 'Could not save the database')
    }
  },
  clearDatabase() {
    const result = ipcRenderer.sendSync('db:clear')
    if (result !== true) {
      throw new Error(typeof result === 'string' ? result : 'Could not reset the database')
    }
  },
})
