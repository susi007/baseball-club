import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import {
  formatBattingAverage,
  groupInningAppearances,
  plateAppearanceCategory,
  teamBatters,
} from './batterStats.js'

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

test('打席結果をチーム・打者・イニングごとに時系列でまとめる', () => {
  const grouped = groupInningAppearances([
    { team: 'home', player_name: '松本', inning: 1, result: '単打（レフト）' },
    { team: 'away', player_name: '佐藤', inning: 1, result: '三振' },
    { team: 'home', player_name: '松本', inning: 1, result: '四球' },
    { team: 'home', player_name: '松本', inning: 2, result: '二塁打（センター）' },
  ])

  assert.deepEqual(grouped.get('home').get('松本').get(1), [
    '単打（レフト）',
    '四球',
  ])
  assert.deepEqual(grouped.get('home').get('松本').get(2), ['二塁打（センター）'])
  assert.deepEqual(grouped.get('away').get('佐藤').get(1), ['三振'])
})

test('打席結果をヒット・アウト・犠打に分類する', () => {
  assert.equal(plateAppearanceCategory('単打（センター）'), 'hit')
  assert.equal(plateAppearanceCategory('ホームラン（ライト）'), 'hit')
  assert.equal(plateAppearanceCategory('アウト'), 'out')
  assert.equal(plateAppearanceCategory('三振'), 'out')
  assert.equal(plateAppearanceCategory('犠打失敗'), 'sacrifice')
  assert.equal(plateAppearanceCategory('四球'), '')
})
