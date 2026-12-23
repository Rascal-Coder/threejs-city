import { chromium } from '@playwright/test'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {mkdir} from 'node:fs/promises'
const [folder='../../work/look', width='1600',height='960',views='home']=process.argv.slice(2)
const browser=await chromium.launch({channel:process.env.TEST_BROWSER||'chrome',headless:true,
  args:['--enable-gpu','--force-color-profile=srgb']})
const page=await browser.newPage({viewport:{width:+width,height:+height}})
const errors=[]
page.on('pageerror',e=>{errors.push(e.message);console.log('pageerror',e.message.slice(0,1500))})
page.on('console',m=>{
  if(m.type()==='error'||(m.type()==='warning'&&!m.text().includes('ReadPixels'))){
    if(m.type()==='error')errors.push(m.text())
    if(m.type()==='error'&&errors.length<7)console.log(m.text().slice(0,2700))
  }
})
const shot=async tag=>{await page.waitForTimeout(1100);await page.screenshot({path:resolve(folder,tag+'.png')})}
const txt=(s)=>page.getByText(s,{exact:true})
try{
  await mkdir(folder,{recursive:true})
  await page.goto(pathToFileURL(resolve('dist/index.html')).href)
  await page.waitForSelector('.scene canvas',{timeout:9000}).catch(()=>{})
  await shot('home')
  console.log(await page.evaluate(()=>({markers:[...document.querySelectorAll('[data-marker]')].filter(b=>getComputedStyle(b).visibility==='visible').length,alert:document.querySelector('.notice')?.innerText,canvas:document.querySelector('canvas')?.width})))
  if(errors.length)throw Error('WebGL or page errors: '+errors.length)
  for(const view of views.split(',')){
    if(view==='home')continue
    if(view==='day')await page.getByTitle('日间模式').click()
    if(view==='night')await page.getByTitle('流光夜景').click()
    if(view==='walk')await txt('自由漫游').click()
    if(view==='off')await page.keyboard.press('Escape')
    if(view==='tour')await txt('自动巡航').click()
    if(view==='focus')await page.locator('[data-marker="02"]').click()
    if(view==='levels')await txt('楼层展开').click()
    if(view==='suite')await page.locator('.inside-menu button').first().click()
    if(view==='core')await txt('电梯与楼梯').click()
    if(view==='whole')await txt('返回整层').click()
    if(view==='stack')await txt('整栋分层').click()
    if(view==='power')await txt('能耗分析').click()
    if(view==='top')await txt('俯视').click()
    if(view==='minimal')await page.getByTitle('收起面板').click()
    if(view==='mobile')await page.setViewportSize({width:390,height:844})
    if(view==='perf'){
      console.log('avg animation rAF interval',await page.evaluate(async()=>{
        const a=performance.now()
        for(let i=0;i<70;i++)await new Promise(requestAnimationFrame)
        return (performance.now()-a)/70
      }))
      continue
    }
    await shot(view)
  }
  console.log('errors:',errors.length)
  if(errors.length)throw Error(errors.join(';').slice(0,420))
}finally{await browser.close()}
