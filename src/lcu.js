// Zugriff auf die lokale League Client API (LCU).
// Der Client schreibt Port und Passwort in die "lockfile" im Installationsordner.
// Fallback: Werte aus der Kommandozeile von LeagueClientUx.exe lesen.
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const { execFile } = require('child_process');

// Der Client nutzt ein selbstsigniertes Riot-Zertifikat. Die Prüfung wird nur
// für diese Verbindung zu 127.0.0.1 abgeschaltet.
const localAgent = new https.Agent({ rejectUnauthorized: false });

const MOCK_CREDS = { port: 2997, password: 'mock', protocol: 'http' };

function fromLockfile(dir) {
  try {
    const [, , port, password, protocol] = fs.readFileSync(path.join(dir, 'lockfile'), 'utf8').trim().split(':');
    return { port: Number(port), password, protocol };
  } catch {
    return null;
  }
}

function fromProcess() {
  const cmd = "Get-CimInstance Win32_Process -Filter \"name='LeagueClientUx.exe'\" | Select-Object -ExpandProperty CommandLine";
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-Command', cmd], { windowsHide: true, timeout: 5000 }, (err, out) => {
      if (err || !out) return resolve(null);
      const port = out.match(/--app-port=(\d+)/);
      const token = out.match(/--remoting-auth-token=([\w-]+)/);
      resolve(port && token ? { port: Number(port[1]), password: token[1], protocol: 'https' } : null);
    });
  });
}

class LcuClient {
  constructor({ mock, getLeaguePath }) {
    this.mock = mock;
    this.getLeaguePath = getLeaguePath;
    this.creds = null;
  }

  async connect() {
    if (this.mock) this.creds = MOCK_CREDS;
    else this.creds = fromLockfile(this.getLeaguePath()) || (await fromProcess());
    return Boolean(this.creds);
  }

  get(apiPath, opts) {
    return this.request('GET', apiPath, undefined, opts);
  }

  // Schreibzugriffe (nur für Runen- und Zauber-Import auf ausdrücklichen Klick)
  request(method, apiPath, body, { timeout = 4000 } = {}) {
    if (!this.creds) return Promise.reject(new Error('not connected'));
    const { port, password, protocol } = this.creds;
    const lib = protocol === 'https' ? https : http;
    const data = body === undefined ? null : JSON.stringify(body);
    return new Promise((resolve, reject) => {
      const req = lib.request(
        {
          method,
          host: '127.0.0.1',
          port,
          path: apiPath,
          agent: protocol === 'https' ? localAgent : undefined,
          headers: {
            Authorization: `Basic ${Buffer.from(`riot:${password}`).toString('base64')}`,
            Accept: 'application/json',
            ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
          },
          timeout,
        },
        (res) => {
          let text = '';
          res.setEncoding('utf8');
          res.on('data', (c) => (text += c));
          res.on('end', () => {
            if (res.statusCode === 404 && method === 'GET') return resolve(null);
            if (res.statusCode === 204 || (res.statusCode < 300 && !text)) return resolve(null);
            if (res.statusCode >= 300) {
              let msg = '';
              try { msg = JSON.parse(text).message || ''; } catch {}
              return reject(new Error(`LCU ${method} ${apiPath}: HTTP ${res.statusCode}${msg ? ` (${msg})` : ''}`));
            }
            try {
              resolve(JSON.parse(text));
            } catch (e) {
              reject(e);
            }
          });
        }
      );
      req.on('timeout', () => req.destroy(new Error('timeout')));
      req.on('error', (e) => {
        if (e.message !== 'timeout') this.creds = null; // Client wurde geschlossen oder neu gestartet
        reject(e);
      });
      if (data) req.write(data);
      req.end();
    });
  }

  // Spielzeit aus der Live Client API des laufenden Spiels (Port 2999).
  // Im Ladebildschirm antwortet sie noch nicht: dann null.
  liveGameTime() {
    const mock = this.mock;
    const lib = mock ? http : https;
    return new Promise((resolve) => {
      const req = lib.get(
        { host: '127.0.0.1', port: mock ? MOCK_CREDS.port : 2999, path: '/liveclientdata/gamestats', agent: mock ? undefined : localAgent, timeout: 1500 },
        (res) => {
          let text = '';
          res.setEncoding('utf8');
          res.on('data', (c) => (text += c));
          res.on('end', () => {
            if (res.statusCode !== 200) return resolve(null);
            try {
              const t = JSON.parse(text)?.gameTime;
              resolve(typeof t === 'number' ? t : null);
            } catch {
              resolve(null);
            }
          });
        }
      );
      req.on('timeout', () => req.destroy(new Error('timeout')));
      req.on('error', () => resolve(null));
    });
  }
}

module.exports = { LcuClient };
