// node stills.mjs <composition> <sec> <sec> ... -> out/stills/<sec>.jpg, one bundle for all
import { bundle } from '@remotion/bundler'
import { selectComposition, renderStill, openBrowser } from '@remotion/renderer'
import path from 'node:path'
const [comp, ...secs] = process.argv.slice(2)
const serveUrl = await bundle({ entryPoint: path.resolve('src/index.ts') })
const puppeteerInstance = await openBrowser('chrome')
const composition = await selectComposition({ serveUrl, id: comp, puppeteerInstance })
console.log(comp, composition.durationInFrames / 30, 's')
const todo = [...secs]
await Promise.all([1, 2, 3, 4].map(async () => { for (let x; (x = todo.shift()); ) await renderStill({ composition, serveUrl, puppeteerInstance, frame: Math.round(x * 30), output: `out/stills/${comp}-${x}.jpg`, imageFormat: 'jpeg', scale: 0.5 }).catch((e) => console.log(x, String(e).slice(0, 300))) }))
await puppeteerInstance.close({ silent: true }); process.exit(0)
