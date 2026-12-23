import { useEffect, useState } from 'react'
import sample from './sample.json'
import { parseSnapshot, type Block } from './estate'

const url = import.meta.env.VITE_ESTATE_URL
export function useSnapshot() {
  const [blocks, setBlocks] = useState<Block[]>(() => url ? [] : parseSnapshot(sample))
  const [status,setStatus] = useState(url ? '连接中' : '模拟数据')
  useEffect(() => {
    if (!url) return
    const controller = new AbortController()
    let timer: number
    async function refresh() {
      try {
        const res = await fetch(url, {cache:'no-store',
          signal:AbortSignal.any([controller.signal, AbortSignal.timeout(10000)])})
        if (!res.ok) throw Error(String(res.status))
        const next = parseSnapshot(await res.json())
        if (!controller.signal.aborted) {
          setBlocks(next)
          setStatus('更新于 ' + new Date().toTimeString().slice(0,5))
        }
      } catch {
        if (!controller.signal.aborted) setStatus('同步失败')
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(refresh,30000)
      }
    }
    void refresh()
    return () => { controller.abort(); clearTimeout(timer) }
  },[])
  return {blocks,status}
}
