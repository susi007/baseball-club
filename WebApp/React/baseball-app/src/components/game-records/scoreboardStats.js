export function inningScoreDisplayValue(score, team, inning, currentCount) {
  if (score !== null && score !== undefined) return score

  const currentInning = Number(currentCount.inning)
  const inningHasStarted = inning < currentInning ||
    (inning === currentInning && (
      !currentCount.is_top_inning || team === 'away'
    ))

  return inningHasStarted ? 0 : '-'
}
