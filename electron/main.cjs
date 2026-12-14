const { app, BrowserWindow, dialog, ipcMain, Menu, screen } = require('electron')
const path = require('path')
const fs = require('fs')

const APP_TITLE = 'EZ FreeLance'
const APP_VERSION = '1.0'
const APP_CREDIT = '100% Vibe coded by Jimmy & Cursor AI'
const USER_DATA_DIR = 'Freelance Pricing Tool BETA'

app.setName(APP_TITLE)
app.setPath('userData', path.join(app.getPath('appData'), USER_DATA_DIR))

const isDev = !app.isPackaged
const devUrl = process.env.ELECTRON_START_URL || 'http://127.0.0.1:5173'

function databaseFile() {
  return path.join(app.getPath('userData'), 'freelance-pricing.sqlite')
}

function writeDatabase(data) {
  const file = databaseFile()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const buffer = Buffer.from(data)
  const temporary = `${file}.tmp`
  fs.writeFileSync(temporary, buffer)
  fs.renameSync(temporary, file)
}

ipcMain.on('db:path', (event) => {
  event.returnValue = databaseFile()
})

ipcMain.on('db:read', (event) => {
  const file = databaseFile()
  event.returnValue = fs.existsSync(file) ? fs.readFileSync(file) : null
})

ipcMain.on('db:write', (event, data) => {
  try {
    writeDatabase(data)
    event.returnValue = true
  } catch (error) {
    event.returnValue = error instanceof Error ? error.message : 'Could not save the database'
  }
})

ipcMain.on('db:clear', (event) => {
  try {
    fs.rmSync(databaseFile(), { force: true })
    fs.rmSync(`${databaseFile()}.tmp`, { force: true })
    event.returnValue = true
  } catch (error) {
    event.returnValue = error instanceof Error ? error.message : 'Could not reset the database'
  }
})

function createWindow() {
  const display = screen.getPrimaryDisplay()
  const width = Math.min(1440, display.workAreaSize.width)
  const height = Math.min(920, display.workAreaSize.height)
  const icon = iconFile()

  const window = new BrowserWindow({
    width,
    height,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: '#efeae3',
    title: APP_TITLE,
    ...(icon ? { icon } : {}),
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 14 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  const reveal = () => {
    if (!window.isDestroyed() && !window.isVisible()) window.show()
  }
  window.once('ready-to-show', reveal)
  window.webContents.once('did-finish-load', reveal)
  window.webContents.once('did-fail-load', reveal)

  if (isDev) {
    window.loadURL(devUrl)
  } else {
    window.loadFile(path.join(__dirname, '../dist/index.html'))
  }
}

function iconFile() {
  const candidates = app.isPackaged
    ? [path.join(process.resourcesPath, 'icon.png')]
    : [path.join(__dirname, '../build/icon.png'), path.join(__dirname, '../icon.png')]
  return candidates.find((file) => fs.existsSync(file)) ?? null
}

function showAbout() {
  if (process.platform === 'darwin') {
    app.showAboutPanel()
    return
  }
  const icon = iconFile()
  dialog.showMessageBox({
    type: 'info',
    title: `About ${APP_TITLE}`,
    message: `${APP_TITLE} Ver ${APP_VERSION}`,
    detail: APP_CREDIT,
    ...(icon ? { icon } : {}),
    buttons: ['OK'],
    noLink: true,
  })
}

function installMenu() {
  const icon = iconFile()
  if (process.platform === 'darwin') {
    if (icon) app.dock.setIcon(icon)
    app.setAboutPanelOptions({
      applicationName: APP_TITLE,
      applicationVersion: APP_VERSION,
      copyright: APP_CREDIT,
      ...(icon ? { iconPath: icon } : {}),
    })
  }
  const template = []
  if (process.platform === 'darwin') template.push({ role: 'appMenu' })
  template.push(
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
    {
      label: 'Help',
      submenu: [{ label: `About ${APP_TITLE}`, click: showAbout }],
    },
  )
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

app.whenReady().then(() => {
  try {
    installMenu()
  } catch (error) {
    console.error(error)
  }
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
