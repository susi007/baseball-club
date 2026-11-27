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
