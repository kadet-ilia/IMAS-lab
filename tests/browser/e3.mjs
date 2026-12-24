// Browser plugin not available. Run with the repository's Playwright against the production build.
import {preview} from '../../gui/node_modules/vite/dist/node/index.js'
import {chromium} from '../../gui/node_modules/playwright-core/index.mjs'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
const server=await preview({root:fileURLToPath(new URL('../../gui/',import.meta.url)),preview:{host:'127.0.0.1',port:4397,strictPort:true}})
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
 const page=await browser.newPage()
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.goto('http://127.0.0.1:4397/workspace.html?experiment=E3')
 const run=page.getByText('Рассчитать границы',{exact:true})
 await run.click({timeout:8000})
 await page.getByText(/65 из 120/).waitFor({timeout:3000})
 await page.getByLabel('Известный порядок').fill('32')
 await run.click()
 await page.getByText(/60 из 60/).waitFor({timeout:3000})
 const d=page.waitForEvent('download')
 await page.getByText('Скачать расчёт JSON').click()
 assert.equal((await d).suggestedFilename(),'e3-temporal.json')
 await page.setViewportSize({width:390,height:844})
 await page.getByLabel('Известный порядок').fill('32 23')
 await run.click()
 await page.getByText('Цикл предшествования').waitFor({timeout:3000})
 console.log('mobile width',await run.evaluate(b=>[b.closest('section').scrollWidth,b.closest('section').clientWidth]))
 assert.deepEqual(errors,[])
 console.log('E3 UI passed')
}finally{await browser.close();server.httpServer.close()}
