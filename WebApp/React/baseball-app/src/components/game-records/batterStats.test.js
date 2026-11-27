import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { formatBattingAverage, teamBatters } from './batterStats.js'

test('打率は打数がない場合を区別し、3桁で表示する', () => {
  assert.equal(formatBattingAverage(0, 0), '---')
  assert.equal(formatBattingAverage(0, 4), '.000')
  assert.equal(formatBattingAverage(2, 10), '.200')
  assert.equal(formatBattingAverage(2, 3), '.667')
  assert.equal(formatBattingAverage(1, 1), '1.000')
})

test('チーム別に打順の選手と交代後も残る記録を重複なく表示する', () => {
  const lineups = [
    { team: 'home', player_name: '松本' },
    { team: 'home', player_name: '佐藤' },
  ]
  const records = [
    { team: 'home', player_name: '松本' },
    { team: 'home', player_name: '田中' },
    { team: 'away', player_name: '松本' },
    { team: null, player_name: '未所属' },
  ]
  assert.deepEqual(teamBatters('home', lineups, records), ['松本', '佐藤', '田中'])
  assert.deepEqual(teamBatters('away', [], records), ['松本'])
})
