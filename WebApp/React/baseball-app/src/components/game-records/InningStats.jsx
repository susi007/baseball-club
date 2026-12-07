import { useEffect, useState } from 'react'
import {
  Alert,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'
import { supabase } from '../../lib/supabaseClient'
import {
  groupInningAppearances,
  plateAppearanceCategory,
  teamBatters,
} from './batterStats'

export default function InningStats({ game }) {
  const [lineups, setLineups] = useState({ home: [], away: [] })
  const [appearances, setAppearances] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    async function loadStats() {
      setLoading(true)
      setError('')

      try {
        const [lineupResult, appearanceResult] = await Promise.all([
          supabase
            .from('game_lineups')
            .select('team, batting_order, player_name')
            .eq('game_id', game.id)
            .order('batting_order', { ascending: true }),
          supabase
            .from('batter_inning_records')
            .select('id, team, player_name, inning, result')
            .eq('game_id', game.id)
            .order('id', { ascending: true }),
        ])

        if (lineupResult.error) throw lineupResult.error
        if (appearanceResult.error) throw appearanceResult.error
        if (!active) return

        const teamLineups = { home: [], away: [] }
        for (const lineup of lineupResult.data || []) {
          if (teamLineups[lineup.team]) teamLineups[lineup.team].push(lineup)
        }

        setLineups(teamLineups)
        setAppearances(appearanceResult.data || [])
      } catch (loadError) {
        console.error('イニング別打撃成績の取得に失敗しました:', loadError)
        if (active) setError(`イニング別打撃成績の取得に失敗しました: ${loadError.message}`)
      } finally {
        if (active) setLoading(false)
      }
    }

    loadStats()
    return () => {
      active = false
    }
  }, [game.id])

  const innings = Math.max(
    9,
    ...appearances.map((appearance) => Number(appearance.inning) || 0)
  )
  const groupedAppearances = groupInningAppearances(appearances)

  return (
    <div>
      <Typography variant="h6" sx={{ mb: 1 }}>
        {game.home_team} vs {game.away_team} 打撃成績
      </Typography>
      <Typography color="text.secondary" variant="body2" sx={{ mb: 2 }}>
        各セルに、そのイニングでの打席結果を表示します。
      </Typography>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Alert severity="info" sx={{ mb: 2 }}>
        成績表はこの機能の追加後に記録された打席から表示されます。過去の打席はイニング情報がないため表示できません。
      </Alert>

      {loading ? (
        <Typography>打撃成績を読み込み中...</Typography>
      ) : (
        <TableContainer component={Paper} sx={{ maxWidth: '100%', overflow: 'visible' }}>
          <Table size="small" stickyHeader aria-label="イニング別打撃成績">
            <TableHead>
              <TableRow>
                <TableCell
                  sx={{
                    left: 0,
                    minWidth: 140,
                    position: 'sticky',
                    zIndex: 3,
                    backgroundColor: 'background.paper',
                  }}
                >
                  打者
                </TableCell>
                {Array.from({ length: innings }, (_, index) => (
                  <TableCell key={index + 1} align="center" sx={{ minWidth: 110 }}>
                    {index + 1}回
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {['home', 'away'].map((team) => {
                const batters = teamBatters(team, lineups[team], appearances)
                const teamName = team === 'home' ? game.home_team : game.away_team

                return [
                  <TableRow key={`${team}-heading`} sx={{ backgroundColor: '#f5f5f5' }}>
                    <TableCell
                      colSpan={innings + 1}
                      sx={{ fontWeight: 'bold', backgroundColor: '#f5f5f5' }}
                    >
                      {teamName}
                    </TableCell>
                  </TableRow>,
                  ...(batters.length > 0
                    ? batters.map((batter) => (
                        <TableRow key={`${team}-${batter}`}>
                          <TableCell
                            component="th"
                            scope="row"
                            sx={{
                              left: 0,
                              position: 'sticky',
                              backgroundColor: 'background.paper',
                            }}
                          >
                            {batter}
                          </TableCell>
                          {Array.from({ length: innings }, (_, index) => {
                            const results = groupedAppearances
                              .get(team)
                              ?.get(batter)
                              ?.get(index + 1)

                            return (
                              <TableCell key={index + 1} align="center">
                                {results?.length
                                  ? results.map((result, resultIndex) => {
                                      const category = plateAppearanceCategory(result)
                                      return (
                                        <span
                                          className={category
                                            ? `inning-stats-result inning-stats-result--${category}`
                                            : 'inning-stats-result'}
                                          key={`${result}-${resultIndex}`}
                                        >
                                          {result}
                                        </span>
                                      )
                                    })
                                  : '—'}
                              </TableCell>
                            )
                          })}
                        </TableRow>
                      ))
                    : [
                        <TableRow key={`${team}-empty`}>
                          <TableCell colSpan={innings + 1} align="center">
                            選手が登録されていません。
                          </TableCell>
                        </TableRow>,
                      ]),
                ]
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </div>
  )
}
