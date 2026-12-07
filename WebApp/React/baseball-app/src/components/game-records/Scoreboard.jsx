import { useEffect, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material'
import { supabase } from '../../lib/supabaseClient'
import { formatBattingAverage, teamBatters } from './batterStats'
import { inningScoreDisplayValue } from './scoreboardStats'

const PLAY_TYPES = [
  { value: 'single', label: '単打' },
  { value: 'double', label: '二塁打' },
  { value: 'triple', label: '三塁打' },
  { value: 'home_run', label: 'ホームラン' },
  { value: 'grounder', label: 'ゴロアウト' },
  { value: 'fly', label: 'フライアウト' },
  { value: 'sacrifice_bunt', label: '犠打' },
  { value: 'error', label: 'エラー' },
]

const RUNNER_ACTIONS = [
  { value: 'stolen_base', label: '盗塁' },
  { value: 'wild_pitch', label: 'WP' },
  { value: 'passed_ball', label: 'パスボール' },
]

const HIT_DIRECTIONS = [
  'レフト',
  'センター',
  'ライト',
  'ファースト',
  'セカンド',
  'ショート',
  'サード',
  '投手',
  '捕手',
]

function createInitialCount() {
  return {
    balls: 0,
    strikes: 0,
    outs: 0,
    inning: 1,
    is_top_inning: true,
    batter_name: '',
    pitcher_name: '',
    home_batting_order: 1,
    away_batting_order: 1,
    first_base_runner: '',
    second_base_runner: '',
    third_base_runner: '',
  }
}

function battingTeam(count) {
  return count.is_top_inning ? 'away' : 'home'
}

function getBaseRunners(count) {
  return {
    first: count.first_base_runner || '',
    second: count.second_base_runner || '',
    third: count.third_base_runner || '',
  }
}

function setBaseRunners(count, runners) {
  return {
    ...count,
    first_base_runner: runners.first,
    second_base_runner: runners.second,
    third_base_runner: runners.third,
  }
}

function advanceRunners(runners, batterName, bases) {
  const next = { first: '', second: '', third: '' }
  let runs = 0

  const runnersOnBases = [
    [3, runners.third],
    [2, runners.second],
    [1, runners.first],
  ]
  runnersOnBases.forEach(([base, runner]) => {
    if (!runner) return
    const destination = base + bases
    if (destination > 3) runs += 1
    else next[['', 'first', 'second', 'third'][destination]] = runner
  })

  if (bases < 4) next[['', 'first', 'second', 'third'][bases]] = batterName
  else runs += 1

  return { runners: next, runs }
}

function advanceWalk(count, batterName) {
  const runners = getBaseRunners(count)
  let runs = 0

  if (runners.first) {
    if (runners.second) {
      if (runners.third) runs += 1
      runners.third = runners.second
    }
    runners.second = runners.first
  }
  runners.first = batterName

  return { runners, runs }
}

function nextBattingOrder(count, team, lineups) {
  const orderKey = `${team}_batting_order`
  const currentOrder = Number(count[orderKey] || 1)
  const orders = lineups[team]
    .map((lineup) => lineup.batting_order)
    .sort((first, second) => first - second)

  if (orders.length === 0) return (currentOrder % 9) + 1
  const nextOrder = orders.find((order) => order > currentOrder)
  return nextOrder ?? orders[0]
}

function mergeLineups(savedLineups, runtimeLineups) {
  const merged = [...savedLineups]
  for (const runtimeLineup of runtimeLineups) {
    if (runtimeLineup.batting_order > 9) continue
    const index = merged.findIndex((lineup) =>
      lineup.team === runtimeLineup.team &&
      lineup.batting_order === runtimeLineup.batting_order
    )
    if (index === -1) merged.push(runtimeLineup)
    else merged[index] = { ...merged[index], ...runtimeLineup }
  }
  return merged
}

export default function Scoreboard({ game, onGameUpdated, runtimeLineups = [] }) {
  const [gameScores, setGameScores] = useState([])
  const [currentCount, setCurrentCount] = useState(createInitialCount)
  const [lineups, setLineups] = useState({ home: [], away: [] })
  const [batterRecords, setBatterRecords] = useState([])
  const [careerTotals, setCareerTotals] = useState([])
  const [pitcherStatistics, setPitcherStatistics] = useState([])
  const [selectedHitDirection, setSelectedHitDirection] = useState('')
  const [selectedPlayType, setSelectedPlayType] = useState('')
  const [sacrificeRunnerBase, setSacrificeRunnerBase] = useState('')
  const [sacrificeDestination, setSacrificeDestination] = useState('')
  const [sacrificeOutcome, setSacrificeOutcome] = useState('')
  const [isPlayRegistrationOpen, setIsPlayRegistrationOpen] = useState(false)
  const [isRunnerActionOpen, setIsRunnerActionOpen] = useState(false)
  const [selectedRunner, setSelectedRunner] = useState(null)
  const [selectedRunnerAction, setSelectedRunnerAction] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [loadedGameId, setLoadedGameId] = useState(null)

  useEffect(() => {
    let active = true
    Promise.all([
      supabase
        .from('game_scores')
        .select('*')
        .eq('game_id', game.id)
        .order('inning', { ascending: true }),
      supabase.from('batter_records').select('*').eq('game_id', game.id),
      supabase.rpc('batter_career_totals', { p_game_id: game.id }),
      supabase
        .from('game_lineups')
        .select('team, batting_order, player_name, position')
        .eq('game_id', game.id)
        .lte('batting_order', 9)
        .order('batting_order', { ascending: true }),
      supabase.from('current_count').select('*').eq('id', 1).maybeSingle(),
      supabase.from('pitcher_statistics').select('*').eq('game_id', game.id),
    ])
      .then(([
        { data: scoresData, error: scoresError },
        { data: batterData, error: batterError },
        { data: careerData, error: careerError },
        { data: lineupData, error: lineupError },
        { data: countData, error: countError },
        { data: pitcherData, error: pitcherError },
      ]) => {
        if (scoresError) throw scoresError
        if (batterError) throw batterError
        if (careerError) throw careerError
        if (lineupError) throw lineupError
        if (countError) throw countError
        if (pitcherError) throw pitcherError
        if (!active) return

        const loadedLineups = { home: [], away: [] }
        for (const lineup of mergeLineups(lineupData || [], runtimeLineups)) {
          loadedLineups[lineup.team].push(lineup)
        }
        const loadedCount = countData?.game_id === game.id
          ? { ...createInitialCount(), ...countData }
          : createInitialCount()
        for (const team of ['home', 'away']) {
          const orderKey = `${team}_batting_order`
          if (Number(loadedCount[orderKey]) > 9) {
            loadedCount[orderKey] = loadedLineups[team][0]?.batting_order || 1
            if (battingTeam(loadedCount) === team) loadedCount.batter_name = ''
          }
        }

        setGameScores(scoresData || [])
        setBatterRecords(batterData || [])
        setCareerTotals(careerData || [])
        setPitcherStatistics(pitcherData || [])
        setLineups(loadedLineups)
        setCurrentCount(loadedCount)
        setLoadedGameId(game.id)
      })
      .catch((err) => {
        console.error('ゲームデータの取得に失敗しました:', err)
        if (active) setError(`ゲームデータの取得に失敗しました: ${err.message}`)
      })

    return () => {
      active = false
    }
  }, [game.id, runtimeLineups])

  function updatePitcherStatistics(statistic) {
    if (!statistic) return
    setPitcherStatistics((previous) => [
      ...previous.filter((item) => item.pitcher_name !== statistic.pitcher_name),
      statistic,
    ])
  }

  function updateGameScores(scoreUpdates) {
    const updatedScores = [
      ...gameScores.filter(
        (score) => !scoreUpdates.some((updated) => updated.id === score.id)
      ),
      ...scoreUpdates,
    ]
    setGameScores(updatedScores)
    onGameUpdated?.({
      ...game,
      home_score: updatedScores
        .filter((score) => score.team === 'home')
        .reduce((sum, score) => sum + Number(score.score), 0),
      away_score: updatedScores
        .filter((score) => score.team === 'away')
        .reduce((sum, score) => sum + Number(score.score), 0),
    })
  }

  function getCurrentPlayers(count = currentCount) {
    const offense = battingTeam(count)
    const defense = offense === 'home' ? 'away' : 'home'
    const batterOrder = Number(count[`${offense}_batting_order`] || 1)
    const batter = lineups[offense].find(
      (lineup) => lineup.batting_order === batterOrder
    )
    const pitcher = lineups[defense].find((lineup) => lineup.position === '投手')

    return {
      batter: batter?.player_name || count.batter_name || '打順表未登録',
      pitcher: pitcher?.player_name || count.pitcher_name || '投手未登録',
    }
  }

  function prepareCount(nextCount) {
    const { batter, pitcher } = getCurrentPlayers(nextCount)
    return {
      ...nextCount,
      batter_name: batter === '打順表未登録' ? '' : batter,
      pitcher_name: pitcher === '投手未登録' ? '' : pitcher,
    }
  }

  async function saveCount(nextCount, pitchThrown, pitcherName) {
    const countToSave = prepareCount(nextCount)
    const { data, error: saveError } = await supabase.rpc(
      'save_current_count_with_pitch',
      {
        p_game_id: game.id,
        p_count: countToSave,
        p_pitcher_name: pitcherName,
        p_pitch_thrown: pitchThrown,
      }
    )
    if (saveError) throw saveError
    updatePitcherStatistics(data.pitcher_statistics)
    return data.count
  }

  function openRunnerAction(base, runner) {
    setError('')
    setSelectedRunner({ ...base, runner })
    setSelectedRunnerAction('')
    setIsRunnerActionOpen(true)
  }

  function closeRunnerAction() {
    if (busy) return
    setIsRunnerActionOpen(false)
    setSelectedRunner(null)
    setSelectedRunnerAction('')
    setError('')
  }

  async function recordRunnerAction(success) {
    if (!selectedRunner || !selectedRunnerAction) return

    const runners = getBaseRunners(currentCount)
    if (runners[selectedRunner.position] !== selectedRunner.runner) {
      setError('走者の状態が変わりました。画面を確認してください。')
      return
    }

    const nextRunners = { ...runners }
    let nextCount = { ...currentCount }
    if (success) {
      const nextBase = {
        first: 'second',
        second: 'third',
        third: 'home',
      }[selectedRunner.position]
      if (nextBase === 'home') {
        nextRunners[selectedRunner.position] = ''
      } else if (nextRunners[nextBase]) {
        const baseName = nextBase === 'second' ? '二塁' : '三塁'
        setError(`${baseName}に別の走者がいます。先にその走者を進めてください。`)
        return
      } else {
        nextRunners[nextBase] = selectedRunner.runner
        nextRunners[selectedRunner.position] = ''
      }
    } else {
      nextRunners[selectedRunner.position] = ''
      nextCount.outs = Number(currentCount.outs) + 1
      if (nextCount.outs >= 3) {
        nextCount = {
          ...nextCount,
          outs: 0,
          balls: 0,
          strikes: 0,
          batter_name: '',
          pitcher_name: '',
          first_base_runner: '',
          second_base_runner: '',
          third_base_runner: '',
          is_top_inning: !currentCount.is_top_inning,
          inning: currentCount.is_top_inning
            ? currentCount.inning
            : Number(currentCount.inning) + 1,
        }
        nextRunners.first = ''
        nextRunners.second = ''
        nextRunners.third = ''
      }
    }

    const nextCountWithRunners = setBaseRunners(nextCount, nextRunners)
    try {
      setBusy(true)
      setError('')
      const { data, error: saveError } = await supabase.rpc('record_runner_action', {
        p_game_id: game.id,
        p_team: battingTeam(currentCount),
        p_runner_name: selectedRunner.runner,
        p_from_base: selectedRunner.position,
        p_action_type: selectedRunnerAction,
        p_success: success,
        p_count: prepareCount(nextCountWithRunners),
      })
      if (saveError) throw saveError

      setCurrentCount(data.count)
      if (data.score) {
        updateGameScores([data.score])
      }
      setIsRunnerActionOpen(false)
      setSelectedRunner(null)
      setSelectedRunnerAction('')
    } catch (err) {
      console.error('走者の進塁記録に失敗しました:', err)
      setError(`走者の進塁記録に失敗しました: ${err.message}`)
    } finally {
      setBusy(false)
    }
  }

  async function commitPlay(
    nextCount,
    playerName = '',
    result = '',
    runs = 0,
    direction = '',
    pitchThrown = false,
    runnerAction = null
  ) {
    try {
      setBusy(true)
      setError('')
      const pitcherName = getCurrentPlayers(currentCount).pitcher
      if (result) {
        const team = battingTeam(currentCount)
        const rpcArgs = {
          p_game_id: game.id,
          p_team: team,
          p_player_name: playerName,
          p_result: result,
          p_runs: runs,
          p_count: prepareCount(nextCount),
          p_direction: direction || null,
          p_pitcher_name: pitcherName,
          p_pitch_thrown: pitchThrown,
        }
        const { data, error: saveError } = runnerAction
          ? await supabase.rpc('record_sacrifice_bunt_with_pitch', {
              ...rpcArgs,
              ...runnerAction,
            })
          : await supabase.rpc('record_batter_appearance_with_pitch', rpcArgs)
        if (saveError) throw saveError
        setCurrentCount(data.count)
        updatePitcherStatistics(data.pitcher_statistics)
        setBatterRecords((previous) => [
          ...previous.filter((record) => record.team !== team || record.player_name !== playerName),
          data.record,
        ])
        setCareerTotals((previous) => {
          const current = previous.find((item) => item.team === team && item.player_name === playerName)
          return [
            ...previous.filter((item) => item.team !== team || item.player_name !== playerName),
            {
              ...current,
              team,
              player_name: playerName,
              at_bats: Number(current?.at_bats || 0) +
                (
                  result === '四球' ||
                  (result === '犠打' && runnerAction?.p_success)
                    ? 0
                    : 1
                ),
              hits: Number(current?.hits || 0) + (['単打', '二塁打', '三塁打', 'ホームラン'].includes(result) ? 1 : 0),
            },
          ]
        })
        const scoreUpdates = [data.score, data.error_score].filter(Boolean)
        if (scoreUpdates.length > 0) {
          updateGameScores(scoreUpdates)
        }
      } else {
        setCurrentCount(await saveCount(nextCount, pitchThrown, pitcherName))
      }
      setSelectedPlayType('')
      setSelectedHitDirection('')
      return true
    } catch (err) {
      console.error('プレイ記録に失敗しました:', err)
      setError(`プレイ記録に失敗しました: ${err.message}`)
      return false
    } finally {
      setBusy(false)
    }
  }

  function finishPlateAppearance({
    outsAdded = 0,
    runners,
    runs = 0,
    result,
    direction = '',
    pitchThrown = false,
    runnerAction = null,
  }) {
    const offense = battingTeam(currentCount)
    const players = getCurrentPlayers()
    if (!lineups[offense].some(
      (lineup) => lineup.batting_order === Number(currentCount[`${offense}_batting_order`])
    )) {
      setError('打席結果を記録するには、オーダー表に現在の打者を登録してください。')
      return
    }
    const nextCount = {
      ...currentCount,
      balls: 0,
      strikes: 0,
      batter_name: '',
      pitcher_name: '',
      [`${offense}_batting_order`]: nextBattingOrder(currentCount, offense, lineups),
    }
    if (runners) Object.assign(nextCount, setBaseRunners(nextCount, runners))

    const outs = Number(currentCount.outs) + outsAdded
    if (outs >= 3) {
      nextCount.outs = 0
      nextCount.first_base_runner = ''
      nextCount.second_base_runner = ''
      nextCount.third_base_runner = ''
      if (currentCount.is_top_inning) {
        nextCount.is_top_inning = false
      } else {
        nextCount.is_top_inning = true
        nextCount.inning += 1
      }
    } else {
      nextCount.outs = outs
    }

    return commitPlay(
      nextCount,
      players.batter,
      result,
      runs,
      direction,
      pitchThrown,
      runnerAction
    )
  }

  function handleBall() {
    if (currentCount.balls < 3) {
      commitPlay({ ...currentCount, balls: currentCount.balls + 1 }, '', '', 0, '', true)
      return
    }

    const players = getCurrentPlayers()
    const walk = advanceWalk(currentCount, players.batter)
    finishPlateAppearance({
      runners: walk.runners,
      runs: walk.runs,
      result: '四球',
      pitchThrown: true,
    })
  }

  function handleStrike() {
    if (currentCount.strikes < 2) {
      commitPlay({ ...currentCount, strikes: currentCount.strikes + 1 }, '', '', 0, '', true)
      return
    }

    finishPlateAppearance({
      outsAdded: 1,
      result: '三振',
      pitchThrown: true,
    })
  }

  function handleOut(result = 'アウト', direction = '', pitchThrown = true) {
    return finishPlateAppearance({ outsAdded: 1, result, direction, pitchThrown })
  }

  async function recordPlay() {
    if (!selectedHitDirection || !selectedPlayType) return

    const players = getCurrentPlayers()
    const { batter } = players
    let recorded

    if (selectedPlayType === 'sacrifice_bunt') {
      const sacrificeRunners = [
        { value: 'first', runner: currentCount.first_base_runner },
        { value: 'second', runner: currentCount.second_base_runner },
        { value: 'third', runner: currentCount.third_base_runner },
      ]
      const runner = sacrificeRunners.find(
        (item) => item.value === sacrificeRunnerBase && item.runner
      )
      if (!runner || !sacrificeDestination || !sacrificeOutcome) return

      const runners = getBaseRunners(currentCount)
      let runs = 0
      if (sacrificeOutcome === 'success') {
        if (sacrificeDestination === 'home') {
          runners[runner.value] = ''
          runs = Number(currentCount.outs) < 2 ? 1 : 0
        } else {
          if (runners[sacrificeDestination]) {
            setError('進塁先に別の走者がいます。走者の状態を確認してください。')
            return
          }
          runners[sacrificeDestination] = runner.runner
          runners[runner.value] = ''
        }
      }

      recorded = await finishPlateAppearance({
        outsAdded: 1,
        runners,
        runs,
        result: '犠打',
        direction: selectedHitDirection,
        pitchThrown: true,
        runnerAction: {
          p_runner_name: runner.runner,
          p_from_base: runner.value,
          p_to_base: sacrificeDestination,
          p_success: sacrificeOutcome === 'success',
        },
      })
    } else if (selectedPlayType === 'grounder' || selectedPlayType === 'fly') {
      recorded = await handleOut(
        selectedPlayType === 'grounder' ? 'ゴロ' : 'フライ',
        selectedHitDirection,
        true
      )
    } else {
      const bases = {
        single: 1,
        double: 2,
        triple: 3,
        home_run: 4,
        error: 1,
      }[selectedPlayType]
      if (!bases) return

      const advanced = advanceRunners(getBaseRunners(currentCount), batter, bases)
      recorded = await finishPlateAppearance({
        runners: advanced.runners,
        runs: advanced.runs,
        result: PLAY_TYPES.find((play) => play.value === selectedPlayType).label,
        direction: selectedHitDirection,
        pitchThrown: true,
      })
    }

    if (recorded) setIsPlayRegistrationOpen(false)
  }

  function closePlayRegistration() {
    if (busy) return
    setIsPlayRegistrationOpen(false)
    setSelectedHitDirection('')
    setSelectedPlayType('')
    setSacrificeRunnerBase('')
    setSacrificeDestination('')
    setSacrificeOutcome('')
  }

  function resetCount() {
    commitPlay({ ...currentCount, balls: 0, strikes: 0 })
  }

  const players = getCurrentPlayers()
  const controlsDisabled = busy || loadedGameId !== game.id
  const totalScore = (team) => gameScores
    .filter((score) => score.team === team)
    .reduce((sum, score) => sum + Number(score.score), 0)
  const countIndicators = [
    { key: 'balls', label: 'ボール', count: currentCount.balls, lamps: 3, color: 'green' },
    { key: 'strikes', label: 'ストライク', count: currentCount.strikes, lamps: 2, color: 'yellow' },
    { key: 'outs', label: 'アウト', count: currentCount.outs, lamps: 2, color: 'red' },
  ]
  const baseRunners = getBaseRunners(currentCount)
  const sacrificeRunners = [
    { value: 'first', label: '一塁', runner: baseRunners.first },
    { value: 'second', label: '二塁', runner: baseRunners.second },
    { value: 'third', label: '三塁', runner: baseRunners.third },
  ].filter((runner) => runner.runner)
  const selectedSacrificeRunner = sacrificeRunners.find(
    (runner) => runner.value === sacrificeRunnerBase
  )
  const baseOrder = { first: 1, second: 2, third: 3, home: 4 }
  const basesAhead = {
    first: ['second', 'third'],
    second: ['third'],
    third: [],
  }
  const sacrificeDestinations = [
    { value: 'second', label: '二塁' },
    { value: 'third', label: '三塁' },
    { value: 'home', label: '本塁' },
  ].filter((destination) => (
    selectedSacrificeRunner &&
    baseOrder[destination.value] > baseOrder[selectedSacrificeRunner.value] &&
    basesAhead[selectedSacrificeRunner.value]
      .filter((base) => baseOrder[base] <= baseOrder[destination.value])
      .every((base) => !baseRunners[base])
  ))
  const sacrificeInputIncomplete = selectedPlayType === 'sacrifice_bunt' && (
    !selectedSacrificeRunner || !sacrificeDestination || !sacrificeOutcome
  )

  return (
    <div>
      <Typography className="scoreboard-game-title" variant="h5" sx={{ mb: 3 }}>
        {game.home_team} vs {game.away_team}
      </Typography>

      {error && !isPlayRegistrationOpen && !isRunnerActionOpen && (
        <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>
      )}

      <TableContainer
        className="scoreboard-score-table-container"
        component={Paper}
        sx={{ mb: 3 }}
      >
        <Table className="scoreboard-score-table" size="small">
          <TableHead>
            <TableRow sx={{ backgroundColor: '#f5f5f5' }}>
              <TableCell>チーム</TableCell>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((inning) => (
                <TableCell key={inning} align="center">{inning}</TableCell>
              ))}
              <TableCell align="center">計</TableCell>
              <TableCell align="center">H</TableCell>
              <TableCell align="center">E</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {['away', 'home'].map((team) => {
              const teamScores = gameScores.filter((score) => score.team === team)
              const totalHits = teamScores.reduce((sum, score) => sum + Number(score.hits), 0)
              const totalErrors = teamScores.reduce((sum, score) => sum + Number(score.errors), 0)

              return (
                <TableRow key={team}>
                  <TableCell sx={{ fontWeight: 'bold' }}>
                    {team === 'home' ? game.home_team : game.away_team}
                  </TableCell>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((inning) => {
                    const score = teamScores.find((item) => item.inning === inning)
                    return (
                      <TableCell key={inning} align="center">
                        {inningScoreDisplayValue(
                          score?.score,
                          team,
                          inning,
                          currentCount
                        )}
                      </TableCell>
                    )
                  })}
                  <TableCell align="center" sx={{ fontWeight: 'bold' }}>{totalScore(team)}</TableCell>
                  <TableCell align="center">{totalHits}</TableCell>
                  <TableCell align="center">{totalErrors}</TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </TableContainer>

      <Card className="scoreboard-live-card" sx={{ mb: 3 }}>
        <CardContent>
          <Box className="scoreboard-live-layout">
            <Box className="scoreboard-field-section">
              <Box className="scoreboard-field" role="group" aria-label="野球グラウンド">
                <Typography className="scoreboard-inning-badge">
                  {currentCount.inning}回 {currentCount.is_top_inning ? '表' : '裏'}
                </Typography>
                <svg
                  className="scoreboard-field__art"
                  viewBox="0 0 650 430"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path
                    className="scoreboard-field__outfield"
                    d="M 70.44 155.44 A 360 360 0 0 1 579.56 155.44 L 325 410 Z"
                  />
                  <path
                    className="scoreboard-field__dirt"
                    d="M 325 400 L 203 278 Q 325 178 447 278 Z"
                  />
                  <path
                    className="scoreboard-field__foul-lines"
                    d="M 75.4 150.4 L 325 400 L 574.6 150.4"
                  />
                  <path
                    className="scoreboard-field__diamond"
                    d="M 325 400 L 247.5 322.5 L 325 245 L 402.5 322.5 Z"
                  />
                  <circle className="scoreboard-field__mound" cx="325" cy="322.5" r="11" />
                  <path className="scoreboard-field__mound-mark" d="M 321 322.5 H 329" />
                  <rect className="scoreboard-field__batter-box" x="299" y="386" width="12" height="23" />
                  <rect className="scoreboard-field__batter-box" x="339" y="386" width="12" height="23" />
                </svg>
                {[
                  { name: '二塁', key: 'second_base_runner', position: 'second' },
                  { name: '三塁', key: 'third_base_runner', position: 'third' },
                  { name: '一塁', key: 'first_base_runner', position: 'first' },
                ].map((base) => {
                  const runner = currentCount[base.key]
                  return (
                    <span
                      className={`scoreboard-base scoreboard-base--${base.position}`}
                      key={base.key}
                      data-occupied={Boolean(runner)}
                      aria-label={`${base.name}${runner ? `、走者 ${runner}` : '、走者なし'}`}
                    >
                      <span className="scoreboard-base__bag" />
                      {runner && (
                        <button
                          className="scoreboard-base__runner"
                          type="button"
                          disabled={controlsDisabled}
                          aria-label={`${base.name}走者 ${runner} の進塁操作`}
                          onClick={() => openRunnerAction(base, runner)}
                        >
                          {runner}
                        </button>
                      )}
                    </span>
                  )
                })}
                <span
                  className="scoreboard-field-player scoreboard-field-player--pitcher"
                  aria-label={`投手: ${players.pitcher}`}
                >
                  {players.pitcher}
                </span>
                <span
                  className="scoreboard-field-player scoreboard-field-player--batter"
                  aria-label={`打者: ${players.batter}`}
                >
                  {players.batter}
                </span>
                <span className="scoreboard-home-plate" aria-label="本塁" />
                <Box className="scoreboard-count-panel" aria-label="現在のカウント">
                  {countIndicators.map((indicator) => (
                    <Box
                      className="scoreboard-count-row"
                      key={indicator.key}
                      role="img"
                      aria-label={`${indicator.label}: ${indicator.count}`}
                    >
                      <Box className="scoreboard-lamps">
                        {Array.from({ length: indicator.lamps }, (_, index) => (
                          <span
                            key={index}
                            className={[
                              'scoreboard-lamp',
                              index < indicator.count && `scoreboard-lamp--${indicator.color} scoreboard-lamp--lit`,
                            ].filter(Boolean).join(' ')}
                          />
                        ))}
                      </Box>
                    </Box>
                  ))}
                </Box>
              </Box>
            </Box>
          </Box>

          <Box className="scoreboard-controls">
            <Button variant="contained" disabled={controlsDisabled} onClick={handleBall}>ボール +</Button>
            <Button variant="contained" color="secondary" disabled={controlsDisabled} onClick={handleStrike}>ストライク +</Button>
            <Button
              variant="contained"
              onClick={() => {
                setError('')
                setSelectedHitDirection('')
                setSelectedPlayType('')
                setSacrificeRunnerBase('')
                setSacrificeDestination('')
                setSacrificeOutcome('')
                setIsPlayRegistrationOpen(true)
              }}
              disabled={controlsDisabled}
            >
              結果入力
            </Button>
            <Button variant="contained" color="error" disabled={controlsDisabled} onClick={() => handleOut()}>アウト</Button>
            <Button variant="outlined" disabled={controlsDisabled} onClick={resetCount}>カウントリセット</Button>
          </Box>
        </CardContent>
      </Card>

      <Dialog
        open={isPlayRegistrationOpen}
        onClose={closePlayRegistration}
        fullWidth
        maxWidth="sm"
      >
        <form onSubmit={(event) => {
          event.preventDefault()
          recordPlay()
        }}>
          <DialogTitle>打席結果を登録</DialogTitle>
          <DialogContent>
            <Typography sx={{ mb: 2 }}>
              {currentCount.inning}回{currentCount.is_top_inning ? '表' : '裏'}・打者: {players.batter}
            </Typography>
            {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
            {!selectedHitDirection ? (
              <>
                <Typography sx={{ mb: 1 }}>最初に打球方向を選択してください。</Typography>
                <ToggleButtonGroup
                  value={selectedHitDirection}
                  exclusive
                  onChange={(event, newValue) => {
                    if (newValue) {
                      setSelectedHitDirection(newValue)
                      setSelectedPlayType('')
                      setSacrificeRunnerBase('')
                      setSacrificeDestination('')
                      setSacrificeOutcome('')
                    }
                  }}
                  fullWidth
                  aria-label="打球方向"
                  sx={{
                    mb: 2,
                    flexWrap: 'wrap',
                    '& .MuiToggleButton-root': { flex: '1 1 30%' },
                  }}
                >
                  {HIT_DIRECTIONS.map((direction) => (
                    <ToggleButton key={direction} value={direction} disabled={controlsDisabled}>
                      {direction}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              </>
            ) : (
              <>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                  <Typography>打球方向: {selectedHitDirection}</Typography>
                  <Button
                    size="small"
                    disabled={controlsDisabled}
                    onClick={() => {
                      setSelectedHitDirection('')
                      setSelectedPlayType('')
                      setSacrificeRunnerBase('')
                      setSacrificeDestination('')
                      setSacrificeOutcome('')
                    }}
                  >
                    方向を変更
                  </Button>
                </Box>
                <Typography sx={{ mb: 1 }}>次に打席結果を選択してください。</Typography>
                <ToggleButtonGroup
                  value={selectedPlayType}
                  exclusive
                  onChange={(event, newValue) => {
                    setSelectedPlayType(newValue || '')
                    setSacrificeRunnerBase('')
                    setSacrificeDestination('')
                    setSacrificeOutcome('')
                  }}
                  fullWidth
                  aria-label="打席結果"
                  sx={{ flexWrap: 'wrap' }}
                >
                  {PLAY_TYPES.map((play) => (
                    <ToggleButton key={play.value} value={play.value} disabled={controlsDisabled}>
                      {play.label}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
                {selectedPlayType === 'sacrifice_bunt' && (
                  <Box sx={{ mt: 2 }}>
                    <Typography sx={{ mb: 1 }}>進塁する走者を選択してください。</Typography>
                    {sacrificeRunners.length === 0 ? (
                      <Alert severity="info" sx={{ mb: 2 }}>
                        犠打を記録するには塁上に走者が必要です。
                      </Alert>
                    ) : (
                      <>
                        <ToggleButtonGroup
                          value={sacrificeRunnerBase}
                          exclusive
                          onChange={(event, newValue) => {
                            if (newValue) setSacrificeRunnerBase(newValue)
                            setSacrificeDestination('')
                            setSacrificeOutcome('')
                          }}
                          fullWidth
                          aria-label="犠打で進塁する走者"
                          sx={{
                            mb: 2,
                            flexWrap: 'wrap',
                            '& .MuiToggleButton-root': { flex: '1 1 30%' },
                          }}
                        >
                          {sacrificeRunners.map((runner) => (
                            <ToggleButton key={runner.value} value={runner.value}>
                              {runner.label}: {runner.runner}
                            </ToggleButton>
                          ))}
                        </ToggleButtonGroup>
                        <Typography sx={{ mb: 1 }}>進塁先を選択してください。</Typography>
                        <ToggleButtonGroup
                          value={sacrificeDestination}
                          exclusive
                          onChange={(event, newValue) => {
                            if (newValue) setSacrificeDestination(newValue)
                            setSacrificeOutcome('')
                          }}
                          fullWidth
                          aria-label="犠打の進塁先"
                          sx={{
                            mb: 2,
                            flexWrap: 'wrap',
                            '& .MuiToggleButton-root': { flex: '1 1 30%' },
                          }}
                        >
                          {sacrificeDestinations.map((destination) => (
                            <ToggleButton key={destination.value} value={destination.value}>
                              {destination.label}
                            </ToggleButton>
                          ))}
                        </ToggleButtonGroup>
                        <Typography sx={{ mb: 1 }}>結果を選択してください。</Typography>
                        <ToggleButtonGroup
                          value={sacrificeOutcome}
                          exclusive
                          onChange={(event, newValue) => {
                            if (newValue) setSacrificeOutcome(newValue)
                          }}
                          fullWidth
                          aria-label="犠打の成否"
                        >
                          <ToggleButton value="success">成功</ToggleButton>
                          <ToggleButton value="failure">失敗</ToggleButton>
                        </ToggleButtonGroup>
                        <Typography variant="caption" color="text.secondary">
                          失敗時は走者は元の塁に残り、打者アウトを記録します。
                        </Typography>
                      </>
                    )}
                  </Box>
                )}
              </>
            )}
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={closePlayRegistration} disabled={busy}>キャンセル</Button>
            <Button
              type="submit"
              variant="contained"
              disabled={
                controlsDisabled ||
                !selectedHitDirection ||
                !selectedPlayType ||
                sacrificeInputIncomplete
              }
            >
              {selectedPlayType === 'sacrifice_bunt' ? '犠打を記録' : '結果を記録'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog
        open={isRunnerActionOpen}
        onClose={closeRunnerAction}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>{selectedRunner?.runner || '走者'}の進塁</DialogTitle>
        <DialogContent>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <Typography sx={{ mb: 1 }}>プレイを選択してください。</Typography>
          <ToggleButtonGroup
            value={selectedRunnerAction}
            exclusive
            onChange={(event, newValue) => {
              if (newValue) setSelectedRunnerAction(newValue)
            }}
            fullWidth
            aria-label="走者のプレイ"
            sx={{
              flexWrap: 'wrap',
              '& .MuiToggleButton-root': { flex: '1 1 30%' },
            }}
          >
            {RUNNER_ACTIONS.map((action) => (
              <ToggleButton key={action.value} value={action.value} disabled={busy}>
                {action.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={closeRunnerAction} disabled={busy}>キャンセル</Button>
          <Button
            color="error"
            disabled={!selectedRunnerAction || busy}
            onClick={() => recordRunnerAction(false)}
          >
            失敗
          </Button>
          <Button
            variant="contained"
            disabled={!selectedRunnerAction || busy}
            onClick={() => recordRunnerAction(true)}
          >
            成功
          </Button>
        </DialogActions>
      </Dialog>

      <Typography variant="h6" sx={{ mb: 2 }}>成績</Typography>
      {batterRecords.some((record) => !record.team) && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          過去の成績の一部はチームを特定できないため表示・通算集計に含まれていません。
        </Alert>
      )}
      <Box className="scoreboard-batter-teams">
        {['away', 'home'].map((team) => {
          const names = teamBatters(team, lineups[team], batterRecords)
          const pitcher = lineups[team].find((lineup) => lineup.position === '投手')
          const pitcherStat = pitcherStatistics.find(
            (item) => item.pitcher_name === pitcher?.player_name
          )
          const inningsPitched = Number(pitcherStat?.innings_pitched || 0)
          const earnedRuns = Number(pitcherStat?.earned_runs || 0)
          const earnedRunAverage = inningsPitched > 0
            ? ((earnedRuns / inningsPitched) * 9).toFixed(2)
            : '---'
          return (
            <Paper className="scoreboard-batter-team" key={team}>
              <Typography variant="h6" component="h3">
                {team === 'home' ? game.home_team : game.away_team}
              </Typography>
              <Box className="scoreboard-pitcher-summary">
                <Typography variant="subtitle2" component="h4">
                  投手成績
                </Typography>
                <div className="scoreboard-batter-summary">
                  <strong>{pitcher?.player_name || '投手未登録'}</strong>
                  <span>投球数: {Number(pitcherStat?.total_pitches || 0)}球</span>
                  <span>防御率: {earnedRunAverage}</span>
                </div>
              </Box>
              {names.length === 0 ? (
                <Typography color="text.secondary">選手が登録されていません。</Typography>
              ) : (
                <ul className="scoreboard-batter-list">
                  {names.map((name) => {
                    const record = batterRecords.find((item) => item.team === team && item.player_name === name)
                    const career = careerTotals.find((item) => item.team === team && item.player_name === name)
                    return (
                      <li className="scoreboard-batter-item" key={name}>
                        <div className="scoreboard-batter-summary">
                          <strong>{name}</strong>
                          <span>打率: {formatBattingAverage(Number(career?.hits || 0), Number(career?.at_bats || 0))}</span>
                        </div>
                        <div className="scoreboard-batter-results">
                          {record?.previous_results_unavailable && <span>過去の打席結果は未記録{record.plate_appearances?.length > 0 && '、'}</span>}
                          {record?.plate_appearances?.length > 0
                            ? record.plate_appearances.join('、')
                            : !record?.previous_results_unavailable && '打席結果なし'}
                        </div>
                        {career?.has_unassigned_records && (
                          <Typography variant="caption" color="warning.main">
                            チームを特定できない過去の成績は打率に含まれていません。
                          </Typography>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </Paper>
          )
        })}
      </Box>
    </div>
  )
}
