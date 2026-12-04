import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { inningScoreDisplayValue } from './scoreboardStats.js'

test('completed innings with no score display zero for both teams', () => {
  const currentCount = { inning: 3, is_top_inning: true }
  assert.equal(inningScoreDisplayValue(null, 'home', 1, currentCount), 0)
  assert.equal(inningScoreDisplayValue(undefined, 'away', 2, currentCount), 0)
})

test('current inning display follows which half is underway', () => {
  assert.equal(
    inningScoreDisplayValue(null, 'away', 3, { inning: 3, is_top_inning: true }),
    0
  )
  assert.equal(
    inningScoreDisplayValue(null, 'home', 3, { inning: 3, is_top_inning: true }),
    '-'
  )
  assert.equal(
    inningScoreDisplayValue(null, 'home', 3, { inning: 3, is_top_inning: false }),
    0
  )
})

test('future innings remain blank and recorded scores are preserved', () => {
  const currentCount = { inning: 3, is_top_inning: false }
  assert.equal(inningScoreDisplayValue(null, 'away', 4, currentCount), '-')
  assert.equal(inningScoreDisplayValue(2, 'home', 1, currentCount), 2)
})
