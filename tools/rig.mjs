import {createServer} from 'vite'
import {chromium} from '@playwright/test'
import {writeFile,mkdir,readFile} from 'node:fs/promises'
import {resolve} from 'node:path'

export async function rig(width,height,fn){
  const server=await createServer({server:{port:54321,host:'127.0.0.1',hmr:false},logLevel:'error'})
  await server.listen()
  const browser=await chromium.launch({channel:process.env.TEST_BROWSER||'chrome',headless:true,
     args:['--enable-gpu','--force-color-profile=srgb','--disable-background-timer-throttling']})
  try{
    const page=await browser.newPage({viewport:{width,height}})
    page.on('pageerror',e=>console.error('ERROR: '+e.message.slice(0,900)))
    const errors=[]
    page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());if(errors.length<4)console.error(m.text().slice(0,720))}})
    await page.goto(server.resolvedUrls.local[0]+'tools/director.html')
    await page.waitForFunction(()=>window.ready,{},{timeout:30000})
    await fn(page)
    if(errors.length)throw Error('WebGL render failure')
  }finally{await browser.close();await server.close()}
}

if(process.argv[1].endsWith('rig.mjs')){
  const [config,out,width='1280',height='720',cols='2',sw='740',sh='416']=process.argv.slice(2)
  const shots=JSON.parse((await readFile(config,'utf8')).replace(/^\uFEFF/,''))
  await mkdir(out,{recursive:true})
  await rig(+width,+height,async page=>{
    if(+cols){
      const sheet=await page.evaluate(args=>window.sheet(...args),[shots,+cols,+sw,+sh])
      await writeFile(resolve(out,'sheet.jpg'),Buffer.from(sheet,'base64'))
    } else {
      for(const shot of shots){
        const data=await page.evaluate(p=>window.take(p),shot)
        await writeFile(resolve(out,shot.name+'.png'),Buffer.from(data,'base64'))
      }
    }
  })
}
