const { contextBridge, ipcRenderer } = require('electron');

const on = (ch) => (fn) => ipcRenderer.on(ch, (_e, payload) => fn(payload));

contextBridge.exposeInMainWorld('coach', {
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (patch) => ipcRenderer.invoke('save-settings', patch),
  setRole: (role) => ipcRenderer.invoke('set-role', role),
  setTier: (tier) => ipcRenderer.invoke('set-tier', tier),
  setRegion: (region) => ipcRenderer.invoke('set-region', region),
  setRuneSource: (source) => ipcRenderer.invoke('set-rune-source', source),
  refreshData: () => ipcRenderer.invoke('refresh-data'),
  getChampions: () => ipcRenderer.invoke('get-champions'),
  openChampion: (id, pos) => ipcRenderer.invoke('open-champion', id, pos),
  closeChampion: () => ipcRenderer.invoke('close-champion'),
  lookupPlayer: (q) => ipcRenderer.invoke('lookup-player', q),
  suggestPlayers: (q) => ipcRenderer.invoke('suggest-players', q),
  getMe: () => ipcRenderer.invoke('get-me'),
  openPlayer: (puuid, label) => ipcRenderer.invoke('open-player', puuid, label),
  closePlayer: () => ipcRenderer.invoke('close-player'),
  playerRegion: (region) => ipcRenderer.invoke('player-region', region),
  openRecap: (id) => ipcRenderer.invoke('open-recap', id),
  closeRecap: () => ipcRenderer.invoke('close-recap'),
  importRunes: (payload) => ipcRenderer.invoke('import-runes', payload),
  setLaneOpponent: (id) => ipcRenderer.invoke('set-lane-opponent', id),
  getTips: () => ipcRenderer.invoke('get-tips'),
  onTips: on('tips'),
  onPlayer: on('player'),
  onRecap: on('recap'),
  onChamp: on('champ'),
  onStatus: on('status'),
  onSelect: on('select'),
  onIdle: on('idle'),
});
