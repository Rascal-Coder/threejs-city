import test from 'node:test'
import assert from 'node:assert/strict'
import sample from '../src/sample.json' with {type:'json'}
import { metrics, parseSnapshot, grade } from '../src/estate.ts'

test('weighted totals, vacancy and power',()=>{
  const m = metrics(parseSnapshot(sample))
  assert.deepEqual([m.occupied,m.units,m.vacant,m.rate.toFixed(1),m.power],[325,372,47,'87.4',1811])
  assert.equal(metrics([sample[0]]).power,326)
})
test('bind by id, reject duplicate, missing, out of range and non-numeric data',()=>{
  assert.deepEqual(parseSnapshot([...sample].reverse()),sample)
  for (const patch of [{id:'02'},{occupied:73},{units:0},{kwh:[1]}, {kwh:Array(7).fill('0')},{floors:-2}])
    assert.throws(()=>parseSnapshot([{...sample[0],...patch},...sample.slice(1)]))
  assert.throws(()=>parseSnapshot([]))
})
test('thresholds include lower bound',()=>{
  for (const [i,n] of [84,85,90].entries()) {
    const b={...sample[0],units:100,occupied:n,kwh:Array(7).fill([249,250,350][i])}
    assert.equal(grade(b,'occupancy'),i)
    assert.equal(grade(b,'power'),i)
  }
})
