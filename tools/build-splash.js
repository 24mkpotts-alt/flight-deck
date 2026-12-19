/* Makes splash/*.png, the picture an iPhone shows while the home screen app opens. Each one has to match
   a screen exactly, so the sizes come from SPLASH in index.html. To add an iPhone, add its size there
   (width x height in points, then pixels per point) and run: node tools/build-splash.js
   It draws icon-512.png on the night background, using the Edge or Chrome on this computer. */
const fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'splash'), PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'splash-'));
const EXE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => fs.existsSync(p));
if (!EXE) throw new Error('No Edge or Chrome found.');
const SIZES = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').match(/const SPLASH = \[(.*?)\]/)[1].match(/\d+x\d+@\d/g);
const icon = fs.readFileSync(path.join(ROOT, 'icon-512.png')).toString('base64');
const html = `<body style="margin:0;height:100vh;display:grid;place-items:center;background:#050D14"><img src="data:image/png;base64,${icon}" style="width:200px;-webkit-mask-image:radial-gradient(closest-side,#000 72%,transparent)">`;

(async () => {
  const proc = spawn(EXE, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${PROFILE}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  try {
    const file = path.join(PROFILE, 'DevToolsActivePort');
    for (let i = 0; i < 200 && !(fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes('\n')); i++) await new Promise((ok) => setTimeout(ok, 50));
    const port = fs.readFileSync(file, 'utf8').split('\n')[0];
    const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
    const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    let n = 0; const wait = new Map();
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)(d); };
    const send = (method, params) => new Promise((ok, no) => { const id = ++n; wait.set(id, (d) => d.error ? no(new Error(d.error.message)) : ok(d.result)); ws.send(JSON.stringify({ id, method, params })); });
    await send('Runtime.evaluate', { expression: `document.write(${JSON.stringify(html)}); document.close(); document.querySelector('img').decode()`, awaitPromise: true });
    fs.mkdirSync(OUT, { recursive: true });
    for (const size of SIZES) {
      const [width, height, deviceScaleFactor] = size.split(/[x@]/).map(Number);
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false });
      const { data } = await send('Page.captureScreenshot', { format: 'png' }), png = Buffer.from(data, 'base64');
      if (png.readUInt32BE(16) !== width * deviceScaleFactor || png.readUInt32BE(20) !== height * deviceScaleFactor) throw new Error(`${size} came out the wrong size`);
      fs.writeFileSync(path.join(OUT, size + '.png'), png);
      console.log(size, Math.round(png.length / 1024) + ' KB');
    }
    const gone = new Promise((ok) => proc.once('exit', ok)); send('Browser.close').catch(() => {}); await gone;
  } finally { proc.kill(); fs.rmSync(PROFILE, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
