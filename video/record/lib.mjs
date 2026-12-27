// Records real browser pages in 2x resolution. Cursor and clicks are logged, not drawn: Remotion draws them.
import { chromium } from 'playwright-core'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import path from 'node:path'

export const VP = { width: 1600, height: 900 }
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const root = path.resolve(import.meta.dirname, '..')

export async function open(url) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--hide-scrollbars', '--force-device-scale-factor=2'] })
  const ctx = await browser.newContext({ viewport: VP, deviceScaleFactor: 2, locale: 'en-GB', colorScheme: 'dark' })
  const page = await ctx.newPage()
  if (url) await page.goto(url)
  return { browser, ctx, page }
}

export async function startTake(page, name) {
  const dir = path.join(root, 'takes', name)
  rmSync(dir, { recursive: true, force: true }) // only this take's own frames
  mkdirSync(dir, { recursive: true })
  const cdp = await page.context().newCDPSession(page)
  const frames = [], events = []
  const t0 = Date.now()
  const at = () => (Date.now() - t0) / 1000
  cdp.on('Page.screencastFrame', async (f) => {
    const file = `${String(frames.length).padStart(5, '0')}.jpg`
    frames.push({ file, t: at() })
    writeFileSync(path.join(dir, file), Buffer.from(f.data, 'base64'))
    await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
  })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: VP.width * 2, maxHeight: VP.height * 2, everyNthFrame: 1 })
  let pos = { x: 800, y: 880 }
  const take = {
    t0, at,
    mark: (label, extra = {}) => events.push({ type: 'mark', label, t: at(), ...extra }),
    async box(loc, label) {
      const b = await loc.boundingBox()
      if (b) events.push({ type: 'box', label, t: at(), ...b })
      return b
    },
    async move(loc, ms = 700, dy = 0) {
      await loc.scrollIntoViewIfNeeded()
      const b = await loc.boundingBox()
      const to = { x: b.x + b.width / 2, y: b.y + b.height / 2 + dy }
      events.push({ type: 'move', t: at(), ms, from: pos, to })
      const n = Math.round(ms / 40)
      for (let i = 1; i <= n; i++) {
        const k = i / n, e = k * k * (3 - 2 * k)
        await page.mouse.move(pos.x + (to.x - pos.x) * e, pos.y + (to.y - pos.y) * e)
        await sleep(25)
      }
      pos = to
    },
    async click(loc, ms) {
      await take.move(loc, ms)
      await sleep(150)
      events.push({ type: 'click', t: at(), ...pos })
      await loc.click()
    },
    async stop() {
      // a screencast can miss the last change of a page that went still, so finish on a real screenshot
      const last = at() - 0.5, file = `${String(frames.length).padStart(5, '0')}.jpg`
      await page.screenshot({ path: path.join(dir, file), type: 'jpeg', quality: 92 })
      frames.push({ file, t: Math.max(last, (frames.at(-1)?.t ?? 0) + 0.01) })
      const end = Math.max(at(), frames.at(-1).t + 0.1)
      await cdp.send('Page.stopScreencast')
      await sleep(200)
      let list = 'ffconcat version 1.0\n'
      frames.forEach((f, i) => { list += `file '${f.file}'\nduration ${Math.max(0.001, (frames[i + 1]?.t ?? end) - f.t).toFixed(4)}\n` })
      if (frames.length) list += `file '${frames.at(-1).file}'\n`
      writeFileSync(path.join(dir, 'list.txt'), list)
      const off = frames[0]?.t ?? 0
      events.forEach((e) => (e.t = Math.max(0, e.t - off)))
      mkdirSync(path.join(root, 'public', 'takes'), { recursive: true })
      writeFileSync(path.join(root, 'public', 'takes', `${name}.json`), JSON.stringify({ name, duration: end - off, startedAt: new Date(t0 + off * 1000).toISOString(), events }, null, 1))
      console.log(name, `${frames.length} frames, ${(end - off).toFixed(1)} s`)
    },
  }
  return take
}

// Encoding is separate, so it never slows down the platform being filmed: node record/lib.mjs <take...>
export function encode(name) {
  const r = spawnSync('npx', ['remotion', 'ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-i', `"${path.join(root, 'takes', name, 'list.txt')}"`, '-r', '30', '-c:v', 'libx264', '-crf', '16', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '30', `"${path.join(root, 'public', 'takes', `${name}.mp4`)}"`], { cwd: root, shell: true, encoding: 'utf8' })
  console.log(name, r.status === 0 ? 'encoded' : r.stderr.slice(-800))
}
if (process.argv[1] === import.meta.filename) process.argv.slice(2).forEach(encode)
