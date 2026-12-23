import {chromium} from '@playwright/test'
import {resolve} from 'node:path'
import {mkdir,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
const folder=process.argv[2]||'../../work/openTest'
await mkdir(folder,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']})
const page=await browser.newPage({viewport:{width:1366,height:860}})
const errors=[]
page.on('pageerror',err=>{console.log(err.message.slice(0,500));errors.push(err.message)})
page.on('console',m=>{if(m.type()==='error'){console.log(m.text().slice(0,700));errors.push(m.text())}})
const shot=async s=>page.screenshot({path:resolve(folder,s+'.png')})
try{
  await page.goto(pathToFileURL(resolve('dist/index.html')).href)
  await page.waitForSelector('[data-marker="02"]:visible')
  await page.waitForTimeout(800)
  await page.getByText('楼层展开',{exact:true}).click()
  const start=Date.now()
  const list=[]
  for(const ms of [290,920,1470,2020,2540,3050,3430,3870,4450,5250]){
    const remaining=ms-(Date.now()-start)
    if(remaining>0)await page.waitForTimeout(remaining)
    const progress=await page.locator('.scene').getAttribute('data-sequence')
    list.push(await page.screenshot({type:'jpeg',quality:96,path:resolve(folder,'frame'+ms+'.jpg')}))
    console.log(ms,Date.now()-start,progress)
  }
  await page.waitForFunction(()=>!document.querySelector('.scene').dataset.sequence)
  await shot('plan')
  await page.locator('.home-pin').first().click()
  await page.waitForTimeout(750)
  await shot('unit')
  await page.getByText('收拢楼层',{exact:true}).click()
  await page.waitForTimeout(4000)
  await shot('closed')
  const proof=await browser.newPage({viewport:{width:1080,height:1700}})
  await proof.setContent('<style>body{margin:0;display:grid;grid-template-columns:540px 540px}img{width:540px;height:340px}</style>'+list.map(b=>'<img src="data:image/jpeg;base64,'+b.toString('base64')+'">').join(''))
  await proof.screenshot({path:resolve(folder,'sheet.png')})
  if(errors.length)throw Error('Browser errors')
}finally{await browser.close()}
