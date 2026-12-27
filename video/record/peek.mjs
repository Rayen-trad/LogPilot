import { open } from './lib.mjs'
const { browser, page } = await open()
for (const p of ['overview', 'pipeline']) { await page.goto('http://localhost:4000/#/' + p); await page.waitForTimeout(3500); await page.screenshot({ path: `takes/peek-${p}.jpg`, type: 'jpeg', scale: 'css' }) }
await browser.close()
