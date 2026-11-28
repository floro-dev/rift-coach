// Erzeugt build/icon.png (512 × 512) aus dem Logo der App. Start: npx electron build/make-icon.js
const path = require('path');
const fs = require('fs');
const { app, BrowserWindow } = require('electron');

const html = `<!doctype html><html><body style="margin:0;background:transparent">
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#262029"/><stop offset="1" stop-color="#141117"/></linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#ff5f8f" stop-opacity="0.45"/><stop offset="1" stop-color="#ff5f8f" stop-opacity="0"/></radialGradient>
  </defs>
  <rect x="16" y="16" width="480" height="480" rx="108" fill="url(#bg)"/>
  <rect x="16.5" y="16.5" width="479" height="479" rx="107.5" fill="none" stroke="rgba(255,240,250,0.10)" stroke-width="3"/>
  <circle cx="256" cy="256" r="190" fill="url(#glow)"/>
  <g transform="translate(256 256) rotate(45)">
    <rect x="-104" y="-104" width="208" height="208" rx="46" fill="#ff5f8f"/>
    <rect x="-52" y="-52" width="104" height="104" rx="22" fill="#141117"/>
    <rect x="-24" y="-24" width="48" height="48" rx="10" fill="#e8b04a"/>
  </g>
</svg></body></html>`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 600, height: 600, show: false });
  await win.loadURL('data:text/html;charset=utf-8,<body></body>');
  const svg = html.slice(html.indexOf('<svg'), html.indexOf('</svg>') + 6);
  // über eine Canvas zeichnen: so bleiben die Ecken transparent
  const dataUrl = await win.webContents.executeJavaScript(`new Promise((resolve) => {
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = 512; c.height = 512; c.getContext('2d').drawImage(img, 0, 0, 512, 512); resolve(c.toDataURL('image/png')); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(${JSON.stringify(svg)});
  })`);
  fs.writeFileSync(path.join(__dirname, 'icon.png'), Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log('build/icon.png geschrieben');
  app.quit();
});
