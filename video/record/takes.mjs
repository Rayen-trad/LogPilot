// node record/takes.mjs <take...>   takes: normal outage copilot summary clear fault kibana
// Films the running platform (docker compose up -d). Real data, nothing is mocked.
import { execFileSync, spawn } from 'node:child_process'
import { writeFileSync, statSync, openSync, readSync, closeSync } from 'node:fs'
import path from 'node:path'
import { open, startTake, sleep } from './lib.mjs'

const APP = 'http://localhost:4000'
const root = path.resolve(import.meta.dirname, '..', '..')
const pub = path.resolve(import.meta.dirname, '..', 'public', 'takes')
const docker = (...a) => execFileSync('docker', a, { encoding: 'utf8' }).trim()
// RESULTS_DIR=/tmp keeps the demo out of the evaluation's chaos_log.csv
const chaos = (cmd) => docker('exec', '-e', 'RESULTS_DIR=/tmp', 'logpilot-api-gateway', 'python', '/app/chaos/chaos.py', cmd)
const incidents = async () => (await (await fetch(`http://127.0.0.1:4000/api/dash/incidents?hours=24`)).json()).rows
const visit = async (p, ms = 3500) => { const s = await open(); await s.page.goto(`${APP}/#/${p}`); await s.page.waitForTimeout(ms); return s }
const range15 = (page) => page.getByRole('button', { name: '15m', exact: true }).click()
const save = (n, o) => writeFileSync(path.join(pub, n), JSON.stringify(o, null, 1))

const TAKES = {
  async normal() {
    const { browser, page } = await visit('overview'); await range15(page); await sleep(2500)
    const t = await startTake(page, 'normal')
    await sleep(2000)
    await t.move(page.getByText('Events / min'), 900); await sleep(2500)
    await t.move(page.getByText('Error rate').first(), 700); await sleep(2500)
    await t.move(page.locator('.recharts-wrapper').nth(1), 900); await sleep(2500)
    await t.click(page.getByRole('button', { name: 'Pipeline' })); t.mark('pipeline'); await sleep(5000)
    await t.move(page.locator('.recharts-wrapper').first(), 900); await sleep(3000)
    await t.stop(); await browser.close()
  },
  async outage() {
    const logs = ['api-gateway', 'orders', 'payments', 'inventory'].map((s) => ({ s, f: path.join(root, 'logs', 'shop', `${s}.log`) }))
    logs.forEach((l) => (l.pos = statSync(l.f).size))
    const before = new Set((await incidents()).map((r) => r.incident_id))
    const [a, b] = await Promise.all([visit('overview'), visit('incidents')])
    await Promise.all([range15(a.page), range15(b.page)]); await sleep(3000)
    const ta = await startTake(a.page, 'outage-overview'), tb = await startTake(b.page, 'outage-incidents')
    await sleep(5000)
    const out = chaos('payment-outage'); ta.mark('inject'); tb.mark('inject')
    const injected = new Date(out.split(' ')[0]).getTime()
    let inc
    for (let i = 0; i < 120 && !inc; i++) { await sleep(500); inc = (await incidents()).find((r) => !before.has(r.incident_id)) }
    if (!inc) throw new Error('no incident opened')
    await b.page.getByText(inc.incident_id).waitFor({ timeout: 30000 }); tb.mark('incident-visible')
    await tb.box(b.page.locator('tr', { hasText: inc.incident_id }), 'row')
    await tb.box(b.page.locator('tr', { hasText: inc.incident_id }).locator('td').nth(2), 'origin')
    await sleep(45000)
    await Promise.all([ta.stop(), tb.stop()])
    const lines = logs.flatMap((l) => {
      const n = statSync(l.f).size - l.pos, buf = Buffer.alloc(n), fd = openSync(l.f); readSync(fd, buf, 0, n, l.pos); closeSync(fd)
      return buf.toString().split('\n').map((x) => x.trim()).filter(Boolean)
    }).sort((x, y) => (x.slice(0, 19) < y.slice(0, 19) ? -1 : x.slice(0, 19) > y.slice(0, 19) ? 1 : 0))
    save('outage-facts.json', { command: out, incident: inc.incident_id, origin: inc.origin, delay_s: (new Date(inc.opened_at).getTime() - injected) / 1000, injected: out.split(' ')[0], opened: inc.opened_at })
    save('outage-lines.json', lines.slice(0, 6000))
    console.log(out, inc.incident_id, inc.origin, inc.opened_at)
    await Promise.all([a.browser.close(), b.browser.close()])
  },
  async copilot() {
    const { browser, ctx, page } = await visit('copilot')
    const t = await startTake(page, 'copilot')
    await sleep(1500)
    const box = page.locator('textarea')
    await t.click(box, 900)
    t.mark('typing'); await box.pressSequentially('Why are checkouts failing right now?', { delay: 55 }); await sleep(500)
    await t.click(page.getByRole('button', { name: 'Send' }), 600); t.mark('sent')
    await page.locator('.answer').first().waitFor({ timeout: 60000 }); t.mark('first-token')
    await page.getByText('sources cited').waitFor({ timeout: 90000 }); t.mark('answered'); await sleep(2500)
    const cites = page.locator('.answer button')
    // cite a log digest, not the incident record: it holds the raw lines
    let cite = cites.first()
    for (let i = 0; i < await cites.count(); i++) if (/payments ERROR/.test(await cites.nth(i).getAttribute('title') ?? '')) { cite = cites.nth(i); break }
    await t.click(cite, 1000); t.mark('cited'); await sleep(1500)
    const card = page.locator('aside .border-brand\\/60'); await t.box(card, 'card'); await sleep(2000)
    const link = card.getByText('Open in Kibana'); const href = await link.getAttribute('href')
    await t.move(link, 900); t.mark('to-kibana'); await sleep(800); await t.stop()
    const k = await ctx.newPage(); await k.goto(href); await k.getByText('Connection to provider').first().waitFor({ timeout: 90000 }).catch(() => {}); await sleep(4000)
    const tk = await startTake(k, 'kibana-line'); await sleep(1000); await tk.move(k.getByText('Connection to provider').first(), 1000).catch(() => {}); await sleep(4000); await tk.stop()
    await browser.close()
  },
  async summary() {
    const { browser, page } = await visit('incidents')
    const t = await startTake(page, 'summary'); await sleep(1500)
    await t.click(page.getByRole('button', { name: 'Summarize' }).first(), 1000); t.mark('sent')
    await page.getByText('sources cited').waitFor({ timeout: 90000 }); t.mark('answered'); await sleep(2000)
    await page.mouse.move(600, 450)
    for (let i = 0; i < 60; i++) { await page.mouse.wheel(0, -30); await sleep(40) }
    await sleep(3000); await t.stop(); await browser.close()
  },
  async clear() {
    const { browser, page } = await visit('incidents'); await range15(page)
    const t = await startTake(page, 'clear'); await sleep(3000); console.log(chaos('clear')); t.mark('cleared')
    await page.locator('tbody tr').first().getByText('closed').waitFor({ timeout: 420000 }); t.mark('closed'); await sleep(6000)
    await t.stop(); await browser.close()
  },
  async fault() {
    const { browser, page } = await visit('pipeline'); await range15(page); await sleep(3000)
    const t = await startTake(page, 'fault'); await sleep(4000)
    await new Promise((r) => spawn('docker', ['stop', 'logpilot-logstash']).on('exit', r)); t.mark('stopped'); await sleep(30000)
    await new Promise((r) => spawn('docker', ['start', 'logpilot-logstash']).on('exit', r)); t.mark('started'); await sleep(150000)
    await t.stop(); await browser.close()
  },
  async kibana() {
    const { browser, page } = await open()
    await page.goto('http://localhost:5601/app/dashboards#/view/logpilot-system-health?_g=(time:(from:now-30m,to:now))'); await sleep(20000)
    const t = await startTake(page, 'kibana'); await sleep(2500)
    await sleep(8000)
    await sleep(2500); await t.stop(); await browser.close()
  },
}
for (const n of process.argv.slice(2)) await TAKES[n]()
