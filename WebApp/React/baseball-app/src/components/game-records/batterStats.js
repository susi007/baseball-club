export function formatBattingAverage(hits, atBats) {
  if (!atBats) return '---'
  const average = (hits / atBats).toFixed(3)
  return average.startsWith('0') ? average.slice(1) : average
}

export function teamBatters(team, lineups, records) {
  const names = new Set()
  return [...lineups, ...records]
    .filter((player) => {
      if (player.team !== team || names.has(player.player_name)) return false
      names.add(player.player_name)
      return true
    })
    .map((player) => player.player_name)
}

export function groupInningAppearances(appearances) {
  const grouped = new Map()

  for (const appearance of appearances) {
    if (!appearance.team || !appearance.player_name || !appearance.inning) continue

    if (!grouped.has(appearance.team)) grouped.set(appearance.team, new Map())
    const teamRecords = grouped.get(appearance.team)
    if (!teamRecords.has(appearance.player_name)) {
      teamRecords.set(appearance.player_name, new Map())
    }
    const batterRecords = teamRecords.get(appearance.player_name)
    const inning = Number(appearance.inning)
    if (!batterRecords.has(inning)) batterRecords.set(inning, [])
    batterRecords.get(inning).push(appearance.result)
  }

  return grouped
}

export function plateAppearanceCategory(result) {
  if (result.startsWith('犠打')) return 'sacrifice'
  if (['単打', '二塁打', '三塁打', 'ホームラン'].some((hit) => result.startsWith(hit))) {
    return 'hit'
  }
  if (['ゴロ', 'フライ', 'アウト', '三振'].some((out) => result.startsWith(out))) {
    return 'out'
  }
  return ''
}
