import assert from 'node:assert/strict'
import test from 'node:test'
import {growthReference} from '../src/growth-reference.js'

const pages = {
  height: 'length-height-for-age',
  weight: 'weight-for-age',
  head: 'head-circumference-for-age',
}

test('WHO medians cover every completed month from birth to five years', () => {
  for (const [key, page] of Object.entries(pages)) {
    let previous = {boys: 0, girls: 0}
    for (let month = 0; month <= 60; month++) {
      const current = growthReference(key, month)
      assert.equal(current.source, 'https://www.who.int/tools/child-growth-standards/standards/' + page)
      for (const sex of ['boys', 'girls']) {
        const value = current[sex]
        assert.ok(Number.isFinite(value) && value > 0, [key, sex, month].join(' '))
        assert.ok(Number.isInteger(value * 10))
        assert.ok(value >= previous[sex])
      }
      previous = current
    }
  }
})

test('published 50th percentiles include standing height from month 24', () => {
  // Pairs are boys then girls, in cm, kg and cm respectively.
  for (const [month, height, weight, head] of [
    [0,  [49.9, 49.1],   [3.3, 3.2],   [34.5, 33.9]],
    [12, [75.7, 74.0],   [9.6, 8.9],   [46.1, 44.9]],
    [23, [86.9, 85.5],   [12.0, 11.3], [48.1, 47.0]],
    [24, [87.1, 85.7],   [12.2, 11.5], [48.3, 47.2]],
    [36, [96.1, 95.1],   [14.3, 13.9], [49.5, 48.5]],
    [48, [103.3, 102.7], [16.3, 16.1], [50.2, 49.3]],
    [60, [110.0, 109.4], [18.3, 18.2], [50.7, 49.9]],
  ]) {
    for (const [key, expected] of Object.entries({height, weight, head})) {
      const {boys, girls} = growthReference(key, month)
      assert.deepEqual([boys, girls], expected, key + ' at month ' + month)
    }
  }
})

test('unsupported measures and invalid months return null', () => {
  for (const key of ['length', 'bmi', 'constructor', '__proto__', ['height'], null]) {
    assert.equal(growthReference(key, 12), null)
  }
  for (const age of [-1, 0.5, 61, Infinity, NaN, '12', null, undefined]) {
    assert.equal(growthReference('weight', age), null)
  }
})
