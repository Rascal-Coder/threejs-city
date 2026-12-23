export type Mode = 'overview' | 'occupancy' | 'power'
export type Block = {
  id: string
  floors: number
  units: number
  occupied: number
  kwh: number[] // chronological, last entry is today
}
export const sites = [
  {id:'01', x:-66, z:-38}, {id:'02', x:0, z:-38}, {id:'03', x:66, z:-38},
  {id:'04', x:-66, z:38}, {id:'05', x:0, z:38}, {id:'06', x:66, z:38},
]
const integer = (n:unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0

// The layout and the snapshots share a stable ID, not an array index.
export function parseSnapshot(input: unknown): Block[] {
  if (!Array.isArray(input) || input.length !== sites.length) throw Error('需要 6 栋楼的完整快照')
  return sites.map(({id}) => {
    const b = input.find(item => item?.id === id)
    if (!b || !integer(b.units) || !b.units || !integer(b.occupied) || b.occupied > b.units ||
        !integer(b.floors) || b.floors < 1 || b.floors > 60 || !Array.isArray(b.kwh) ||
        b.kwh.length !== 7 || !b.kwh.every((n:unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0))
      throw Error(id + ' 号楼数据不完整或越界')
    return b as Block
  })
}

export function metrics(blocks: Block[]) {
  const units = blocks.reduce((n,b) => n+b.units,0)
  const occupied = blocks.reduce((n,b) => n+b.occupied,0)
  const trend = Array.from({length:7},(_,i) => blocks.reduce((n,b) => n+b.kwh[i],0))
  return { units, occupied, vacant: units-occupied, rate: units ? occupied/units*100 : 0, trend, power:trend[6] }
}

export function grade(b:Block, mode:Mode) {
  const {rate,power} = metrics([b])
  const thresholds = mode === 'occupancy' ? [85,90] : [250,350]
  const value = mode === 'occupancy' ? rate : power
  return Number(value >= thresholds[0]) + Number(value >= thresholds[1])
}

export const layers = {
  occupancy: { colors:['#f5ac4e','#4c99ee','#00ac92'], labels:['< 85%', '85% – < 90%', '≥ 90%'] },
  power: { colors:['#16b8b1','#f5ab42','#ef634b'], labels:['< 250', '250 – < 350', '≥ 350'] },
}
export const format = (n:number) => n.toLocaleString('zh-CN',{maximumFractionDigits:1})
