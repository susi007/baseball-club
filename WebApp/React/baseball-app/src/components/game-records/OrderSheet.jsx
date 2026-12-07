import { useEffect, useRef, useState } from 'react'
import {
  Alert,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material'
import DeleteIcon from '@mui/icons-material/Delete'
import SwapHorizIcon from '@mui/icons-material/SwapHoriz'
import { supabase } from '../../lib/supabaseClient'

const POSITIONS = [
  '投手',
  '捕手',
  '一塁手',
  '二塁手',
  '三塁手',
  '遊撃手',
  '左翼手',
  '中堅手',
  '右翼手',
  '指名打者',
]

function mergeLineups(savedLineups, temporaryLineups) {
  const merged = [...savedLineups]
  for (const temporaryLineup of temporaryLineups) {
    const index = merged.findIndex((lineup) =>
      lineup.team === temporaryLineup.team &&
      lineup.batting_order === temporaryLineup.batting_order
    )
    if (index === -1) merged.push(temporaryLineup)
    else merged[index] = { ...merged[index], ...temporaryLineup }
  }
  return merged
}

export default function OrderSheet({
  game,
  onUnsavedChange,
  onGameUpdated,
  runtimeLineups,
  onRuntimeLineupsChange,
}) {
  const [lineups, setLineups] = useState([])
  const [changes, setChanges] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [autoSaveFailed, setAutoSaveFailed] = useState(false)
  const [autoSaveRetry, setAutoSaveRetry] = useState(0)
  const [message, setMessage] = useState('')
  const [selectedTeam, setSelectedTeam] = useState('home')
  const [drafts, setDrafts] = useState({})
  const [newBenchOrders, setNewBenchOrders] = useState({ home: [], away: [] })
  const [substitutionBench, setSubstitutionBench] = useState(null)
  const [substitutionTargetId, setSubstitutionTargetId] = useState('')
  const [positionChangeStarter, setPositionChangeStarter] = useState(null)
  const [positionChangeTargetId, setPositionChangeTargetId] = useState('')
  const [lineupSets, setLineupSets] = useState([])
  const [setsLoading, setSetsLoading] = useState(true)
  const [setsError, setSetsError] = useState('')
  const [selectedSetId, setSelectedSetId] = useState('')
  const [nameDialogOpen, setNameDialogOpen] = useState(false)
  const [setName, setSetName] = useState('')
  const [nameError, setNameError] = useState('')
  const runtimeLineupsRef = useRef(runtimeLineups)
  const hasUnsavedChanges = Object.keys(drafts).length > 0 ||
    newBenchOrders.home.length > 0 || newBenchOrders.away.length > 0

  useEffect(() => {
    onUnsavedChange({ dirty: hasUnsavedChanges, saving })
    return () => onUnsavedChange({ dirty: false, saving: false })
  }, [hasUnsavedChanges, saving, onUnsavedChange])

  useEffect(() => {
    runtimeLineupsRef.current = runtimeLineups
  }, [runtimeLineups])

  useEffect(() => {
    let active = true
    async function loadData() {
      const { data: latestGame, error: gameError } = await supabase
        .from('games')
        .select('*')
        .eq('id', game.id)
        .single()
      if (!active) return
      if (gameError || !latestGame || typeof latestGame.play_started !== 'boolean') {
        setLoadError(gameError
          ? `試合情報の読み込みに失敗しました: ${gameError.message}`
          : '試合の開始状態を取得できません。最新のマイグレーションを適用してください。')
        setLoading(false)
        return
      }
      onGameUpdated(latestGame)

      const { data: lineupData, error: lineupError } = await supabase
        .from('game_lineups')
        .select('id, game_id, team, batting_order, player_name, position, is_active, memo')
        .eq('game_id', game.id)
        .order('batting_order', { ascending: true })
      if (!active) return
      if (lineupError) {
        setLoadError(`オーダー表の読み込みに失敗しました: ${lineupError.message}`)
      } else {
        setLineups(mergeLineups(lineupData || [], runtimeLineupsRef.current || []))
      }
      setLoading(false)

      const { data: changeData, error: changeError } = await supabase
        .from('game_lineup_changes')
        .select('*')
        .eq('game_id', game.id)
        .order('changed_at', { ascending: false })
      if (!active) return
      if (changeError) {
        setError(`変更履歴の読み込みに失敗しました: ${changeError.message}`)
      } else {
        setChanges(changeData || [])
      }

      const { data: setsData, error: setsLoadError } = await supabase
        .from('lineup_sets')
        .select('id, name, revision')
        .order('name')
      if (!active) return
      if (setsLoadError) {
        setSetsError(`保存済みオーダーの読み込みに失敗しました: ${setsLoadError.message}`)
      } else {
        setLineupSets(setsData || [])
      }
      setSetsLoading(false)
    }
    loadData()
    return () => { active = false }
  }, [game.id, onGameUpdated])

  useEffect(() => {
    if (loading || loadError) return

    const effectiveLineups = lineups.map((lineup) => ({
      ...lineup,
      ...drafts[`${lineup.team}-${lineup.batting_order}`],
    }))
    for (const team of ['home', 'away']) {
      for (const battingOrder of newBenchOrders[team]) {
        const draft = drafts[`${team}-${battingOrder}`]
        if (draft?.player_name.trim()) {
          effectiveLineups.push({
            team,
            batting_order: battingOrder,
            player_name: draft.player_name,
            position: draft.position,
          })
        }
      }
    }

    onRuntimeLineupsChange(
      game.id,
      effectiveLineups.filter((lineup) => lineup.player_name?.trim())
    )
  }, [
    drafts,
    game.id,
    lineups,
    loadError,
    loading,
    newBenchOrders,
    onRuntimeLineupsChange,
  ])

  useEffect(() => {
    if (loading || saving || autoSaveFailed) return undefined

    const changedRows = Object.entries(drafts)
      .filter(([, draft]) => draft.player_name.trim() && draft.position.trim())
      .map(([key, draft]) => {
        const [team, order] = key.split('-')
        const battingOrder = Number(order)
        const existing = lineups.find(
          (lineup) => lineup.team === team && lineup.batting_order === battingOrder
        )
        return {
          game_id: game.id,
          team,
          batting_order: battingOrder,
          player_name: draft.player_name.trim(),
          position: draft.position.trim(),
          is_active: existing?.is_active ?? battingOrder <= 9,
          memo: draft.memo,
        }
      })

    if (changedRows.length === 0) {
      return undefined
    }

    const timeout = window.setTimeout(async () => {
      setSaving(true)
      setError('')
      setMessage('')
      try {
        const { data, error: saveError } = await supabase
          .from('game_lineups')
          .upsert(changedRows, { onConflict: 'game_id,team,batting_order' })
          .select('id, game_id, team, batting_order, player_name, position, is_active, memo')
        if (saveError) throw saveError
        if (!data || data.length !== changedRows.length) {
          throw new Error('保存したオーダーを確認できませんでした。')
        }

        const savedKeys = new Set(changedRows.map(
          (row) => `${row.team}-${row.batting_order}`
        ))
        setLineups((previous) => [
          ...previous.filter((lineup) =>
            !data.some((saved) =>
              saved.team === lineup.team && saved.batting_order === lineup.batting_order
            )
          ),
          ...data,
        ])
        setDrafts((previous) => {
          const updated = { ...previous }
          savedKeys.forEach((key) => delete updated[key])
          return updated
        })
        setNewBenchOrders((previous) => ({
          home: previous.home.filter((order) => !savedKeys.has(`home-${order}`)),
          away: previous.away.filter((order) => !savedKeys.has(`away-${order}`)),
        }))
        setMessage('この試合用のオーダーを自動保存しました。')
      } catch (err) {
        setError(`試合用オーダーの自動保存に失敗しました: ${err.message}`)
        setAutoSaveFailed(true)
      } finally {
        setSaving(false)
      }
    }, 700)

    return () => window.clearTimeout(timeout)
  }, [
    autoSaveFailed,
    autoSaveRetry,
    drafts,
    game.id,
    lineups,
    loading,
    saving,
  ])

  async function swapBattingOrder() {
    if (!window.confirm('先攻と後攻を入れ替えます。オーダーも各チームに追従します。よろしいですか？')) return

    try {
      setSaving(true)
      setError('')
      setMessage('')
      const { data, error: swapError } = await supabase.rpc('swap_batting_order', {
        p_game_id: game.id,
        p_expected_home_team: game.home_team,
        p_expected_away_team: game.away_team,
      })
      if (swapError) throw swapError
      onGameUpdated(data.game)
      setLineups(data.lineups)
      setSelectedTeam((team) => team === 'home' ? 'away' : 'home')
      setMessage('先攻と後攻を入れ替えました。')
    } catch (err) {
      setError(`先攻・後攻の入れ替えに失敗しました: ${err.message}`)
    } finally {
      setSaving(false)
    }
  }

  function updateDraft(lineup, battingOrder, field, value) {
    const key = `${selectedTeam}-${battingOrder}`
    setMessage('')
    setAutoSaveFailed(false)
    setDrafts((prev) => {
      const base = {
        player_name: lineup?.player_name ?? '',
        position: lineup?.position ?? '',
        memo: lineup?.memo ?? '',
      }
      const next = { ...base, ...prev[key], [field]: value }
      const updated = { ...prev }
      if (
        next.player_name === base.player_name &&
        next.position === base.position &&
        next.memo === base.memo
      ) {
        delete updated[key]
      } else {
        updated[key] = next
      }
      return updated
    })
  }

  function addBenchMember() {
    let order = 10
    while (benchOrders.includes(order)) order += 1
    setNewBenchOrders((previous) => ({
      ...previous,
      [selectedTeam]: [...previous[selectedTeam], order],
    }))
    setMessage('')
  }

  async function deleteBenchMember(battingOrder) {
    const lineup = teamLineups.find((row) => row.batting_order === battingOrder)
    if (lineup && !window.confirm(
      'このベンチ選手をすぐに削除します。関連する交代履歴も削除されます。よろしいですか？'
    )) return

    try {
      setSaving(true)
      setError('')
      setMessage('')
      if (lineup) {
        const { data: deleted, error: deleteError } = await supabase
          .from('game_lineups')
          .delete()
          .eq('id', lineup.id)
          .select('id')
          .maybeSingle()
        if (deleteError) throw deleteError
        if (!deleted) throw new Error('対象の選手が見つからないか、削除する権限がありません。')
        setLineups((previous) => previous.filter((item) => item.id !== lineup.id))
        setChanges((previous) => previous.filter((change) => change.lineup_id !== lineup.id))
      }
      setNewBenchOrders((previous) => ({
        ...previous,
        [selectedTeam]: previous[selectedTeam].filter((order) => order !== battingOrder),
      }))
      setDrafts((previous) => {
        const updated = { ...previous }
        delete updated[`${selectedTeam}-${battingOrder}`]
        return updated
      })
    } catch (err) {
      setError(`ベンチ選手の削除に失敗しました: ${err.message}`)
    } finally {
      setSaving(false)
    }
  }

  async function substituteBenchMember() {
    const starter = teamLineups.find(
      (lineup) => lineup.id === Number(substitutionTargetId)
    )
    if (!substitutionBench || !starter) return

    try {
      setSaving(true)
      setError('')
      setMessage('')
      const { data, error: substitutionError } = await supabase.rpc(
        'substitute_bench_player',
        {
          p_game_id: game.id,
          p_team: selectedTeam,
          p_bench_lineup_id: substitutionBench.id,
          p_starter_lineup_id: starter.id,
        }
      )
      if (substitutionError) throw substitutionError
      setLineups((previous) => [
        ...previous.filter((lineup) => lineup.team !== selectedTeam),
        ...data.lineups,
      ])
      setChanges(data.changes)
      setMessage(
        `${substitutionBench.player_name}選手が${starter.position}に入り、${starter.player_name}選手がベンチに移動しました。`
      )
      setSubstitutionBench(null)
      setSubstitutionTargetId('')
    } catch (err) {
      setError(`選手の交代に失敗しました: ${err.message}`)
    } finally {
      setSaving(false)
    }
  }

  async function swapStarterPositions() {
    const otherStarter = activeStarters.find(
      (lineup) => lineup.id === Number(positionChangeTargetId)
    )
    if (!positionChangeStarter || !otherStarter) return

    try {
      setSaving(true)
      setError('')
      setMessage('')
      const { data, error: swapError } = await supabase.rpc('swap_starter_positions', {
        p_game_id: game.id,
        p_team: selectedTeam,
        p_first_lineup_id: positionChangeStarter.id,
        p_second_lineup_id: otherStarter.id,
      })
      if (swapError) throw swapError
      setLineups((previous) => [
        ...previous.filter((lineup) => lineup.team !== selectedTeam),
        ...data.lineups,
      ])
      setChanges(data.changes)
      setMessage(
        `${positionChangeStarter.player_name}選手と${otherStarter.player_name}選手の守備位置を入れ替えました。`
      )
      setPositionChangeStarter(null)
      setPositionChangeTargetId('')
    } catch (err) {
      setError(`スタメンのポジション変更に失敗しました: ${err.message}`)
    } finally {
      setSaving(false)
    }
  }

  async function saveNamedLineup() {
    const name = setName.trim()
    if (!name) {
      setNameError('オーダーの名前を入力してください。')
      return
    }

    const rows = battingOrders.map((battingOrder) => {
      const existing = teamLineups.find((row) => row.batting_order === battingOrder)
      const draft = drafts[`${selectedTeam}-${battingOrder}`]
      return {
        batting_order: battingOrder,
        player_name: (draft?.player_name ?? existing?.player_name ?? '').trim(),
        position: (draft?.position ?? existing?.position ?? '').trim(),
        memo: draft?.memo ?? existing?.memo ?? '',
        is_active: battingOrder <= 9 ? (existing?.is_active ?? true) : false,
      }
    })
    const invalid = rows.find((row) =>
      (!row.player_name || !row.position) &&
      (row.player_name || row.position || row.memo || benchOrders.includes(row.batting_order) || teamLineups.some((lineup) =>
        lineup.batting_order === row.batting_order
      ))
    )
    if (invalid) {
      const label = invalid.batting_order <= 9 ? `${invalid.batting_order}番` : 'ベンチ選手'
      setNameError(`${label}の選手名とポジションを入力してください。`)
      return
    }
    if (!rows.some((row) => row.batting_order <= 9 && row.player_name)) {
      setNameError('1〜9番に選手を1人以上入力してください。')
      return
    }

    const existingSet = lineupSets.find((set) => set.name === name)
    if (existingSet && !window.confirm(
      `共有オーダー「${name}」を上書きします。ほかの部員が今後適用する内容も変更されます。よろしいですか？`
    )) return

    try {
      setSaving(true)
      setError('')
      setMessage('')
      setNameError('')
      const { data, error: saveError } = await supabase
        .rpc('save_named_lineup_with_overwrite', {
          p_game_id: game.id,
          p_team: selectedTeam,
          p_name: name,
          p_rows: rows.filter((row) => row.player_name && row.position),
          p_expected_set_id: existingSet?.id ?? null,
          p_expected_revision: existingSet?.revision ?? null,
        })
      if (saveError) throw saveError
      setLineups((prev) => [
        ...prev.filter((lineup) => lineup.team !== selectedTeam),
        ...data.lineups,
      ])
      setDrafts((prev) => {
        const updated = { ...prev }
        Object.keys(updated).forEach((key) => {
          if (key.startsWith(`${selectedTeam}-`)) delete updated[key]
        })
        return updated
      })
      setNewBenchOrders((previous) => ({ ...previous, [selectedTeam]: [] }))
      setLineupSets((prev) => [
        ...prev.filter((set) => set.id !== data.set_id),
        { id: data.set_id, name, revision: data.set_revision },
      ].sort((a, b) => a.name.localeCompare(b.name, 'ja')))
      setNameDialogOpen(false)
      setSetName('')
      setMessage(existingSet
        ? `「${name}」を上書き保存しました。`
        : `「${name}」としてオーダーを保存しました。`)
    } catch (err) {
      setNameError(err.code === '23505'
        ? '同じ名前のオーダーが既にあります。画面を開き直してから上書きしてください。'
        : `保存に失敗しました: ${err.message}`)
    } finally {
      setSaving(false)
    }
  }

  async function applyLineupSet() {
    if (!selectedSetId) return
    if (!window.confirm(
      '選択したチームのスタメンとベンチを保存済みオーダーで置き換えます。未保存の入力は破棄され、変更された選手のメモと、セットにない選手および交代履歴は削除されます。適用しますか？'
    )) return

    try {
      setSaving(true)
      setError('')
      setMessage('')
      const { data, error: applyError } = await supabase.rpc('apply_lineup_set_with_bench', {
        p_game_id: game.id,
        p_team: selectedTeam,
        p_set_id: selectedSetId,
      })
      if (applyError) throw applyError
      setLineups((prev) => [
        ...prev.filter((lineup) => lineup.team !== selectedTeam),
        ...data.lineups,
      ])
      setChanges(data.changes)
      setDrafts((prev) => {
        const updated = { ...prev }
        Object.keys(updated).forEach((key) => {
          if (key.startsWith(`${selectedTeam}-`)) delete updated[key]
        })
        return updated
      })
      setNewBenchOrders((previous) => ({ ...previous, [selectedTeam]: [] }))
      setMessage('保存済みオーダーを適用しました。')
    } catch (err) {
      setError(`オーダーの適用に失敗しました: ${err.message}`)
    } finally {
      setSaving(false)
    }
  }

  const teamLineups = lineups.filter((l) => l.team === selectedTeam)
  const starterOrders = Array.from({ length: 9 }, (_, index) => index + 1)
  const benchOrders = [
    ...teamLineups.map((lineup) => lineup.batting_order).filter((order) => order > 9),
    ...newBenchOrders[selectedTeam],
  ].sort((a, b) => a - b)
  const battingOrders = [...starterOrders, ...benchOrders]
  const activeStarters = teamLineups.filter(
    (lineup) => lineup.batting_order <= 9 && lineup.is_active && lineup.player_name.trim()
  )

  function renderLineupRow(battingOrder, benchIndex = null) {
    const lineup = teamLineups.find((row) => row.batting_order === battingOrder)
    const draft = drafts[`${selectedTeam}-${battingOrder}`]
    const playerName = draft?.player_name ?? lineup?.player_name ?? ''
    const position = draft?.position ?? lineup?.position ?? ''
    const memo = draft?.memo ?? lineup?.memo ?? ''
    const label = benchIndex === null ? `${battingOrder}番` : `ベンチ${benchIndex + 1}`
    return (
      <TableRow key={battingOrder}>
        <TableCell align="center" sx={{ fontWeight: 'bold' }}>
          {benchIndex === null ? battingOrder : benchIndex + 1}
        </TableCell>
        <TableCell>
          <TextField
            value={playerName}
            onChange={(event) => updateDraft(lineup, battingOrder, 'player_name', event.target.value)}
            slotProps={{ htmlInput: { 'aria-label': `${label}の選手名`, maxLength: 100 } }}
            size="small"
            fullWidth
            disabled={saving || Boolean(loadError)}
          />
        </TableCell>
        <TableCell>
          <TextField
            select
            value={position}
            onChange={(event) => updateDraft(lineup, battingOrder, 'position', event.target.value)}
            slotProps={{
              select: {
                native: true,
                'aria-label': `${label}のポジション`,
                displayEmpty: true,
              },
            }}
            size="small"
            fullWidth
            disabled={saving || Boolean(loadError)}
          >
            <option value="">選択してください</option>
            {position && !POSITIONS.includes(position) && (
              <option value={position}>{position}（既存）</option>
            )}
            {POSITIONS.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </TextField>
        </TableCell>
        <TableCell>
          <TextField
            value={memo}
            onChange={(event) => updateDraft(lineup, battingOrder, 'memo', event.target.value)}
            slotProps={{ htmlInput: { 'aria-label': `${label}のメモ` } }}
            size="small"
            fullWidth
            disabled={saving || Boolean(loadError)}
          />
        </TableCell>
        {benchIndex === null ? (
          <TableCell align="center">
            <Button
              size="small"
              startIcon={<SwapHorizIcon />}
              disabled={
                saving ||
                Boolean(loadError) ||
                !lineup ||
                !lineup.is_active ||
                activeStarters.length < 2 ||
                hasUnsavedChanges ||
                game.status === 'completed' ||
                game.status === 'cancelled'
              }
              onClick={() => {
                setPositionChangeStarter(lineup)
                setPositionChangeTargetId('')
                setError('')
                setMessage('')
              }}
            >
              守備位置入替
            </Button>
          </TableCell>
        ) : (
          <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
            <Button
              size="small"
              startIcon={<SwapHorizIcon />}
              disabled={
                saving ||
                Boolean(loadError) ||
                !lineup ||
                hasUnsavedChanges ||
                game.status === 'completed' ||
                game.status === 'cancelled' ||
                activeStarters.length === 0
              }
              onClick={() => {
                setSubstitutionBench(lineup)
                setSubstitutionTargetId('')
                setError('')
                setMessage('')
              }}
            >
              交代
            </Button>
            <IconButton
              size="small"
              aria-label={`${label}を削除`}
              disabled={saving || Boolean(loadError)}
              onClick={() => deleteBenchMember(battingOrder)}
            >
              <DeleteIcon fontSize="small" />
            </IconButton>
          </TableCell>
        )}
      </TableRow>
    )
  }
  return (
    <div>
      <Typography variant="h5" sx={{ mb: 3 }}>
        オーダー表
      </Typography>

      {/* チーム選択 */}
      <div style={{ marginBottom: 20 }}>
        <Button
          variant={selectedTeam === 'home' ? 'contained' : 'outlined'}
          onClick={() => {
            setSelectedTeam('home')
            setMessage('')
            setSubstitutionBench(null)
          }}
          disabled={saving}
          sx={{ mr: 1 }}
        >
          後攻: {game.home_team}
        </Button>
        <Button
          variant={selectedTeam === 'away' ? 'contained' : 'outlined'}
          onClick={() => {
            setSelectedTeam('away')
            setMessage('')
            setSubstitutionBench(null)
          }}
          disabled={saving}
        >
          先攻: {game.away_team}
        </Button>
      </div>

      <Button
        variant="outlined"
        onClick={swapBattingOrder}
        disabled={loading || saving || Boolean(loadError) || hasUnsavedChanges || game.play_started || game.status !== 'planning'}
        sx={{ mb: 2 }}
      >
        先攻・後攻を入れ替え
      </Button>
      {hasUnsavedChanges && !saving && (
        <Typography variant="body2" sx={{ mb: 2 }}>
          選手名とポジションが揃うと、この試合用のオーダーに自動保存されます。保存が完了するまで画面を移動できません。
        </Typography>
      )}
      {!loading && !loadError && (game.play_started || game.status !== 'planning') && (
        <Typography variant="body2" sx={{ mb: 2 }}>
          試合開始後、または開始状態を確認できない既存試合は入れ替えできません。
        </Typography>
      )}

      {error && (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
          action={autoSaveFailed && (
            <Button
              color="inherit"
              size="small"
              onClick={() => {
                setError('')
                setAutoSaveFailed(false)
                setAutoSaveRetry((attempt) => attempt + 1)
              }}
            >
              再試行
            </Button>
          )}
        >
          {error}
        </Alert>
      )}

      {loadError && <Alert severity="error" sx={{ mb: 2 }}>{loadError}</Alert>}
      {setsError && <Alert severity="error" sx={{ mb: 2 }}>{setsError} ページを再読み込みしてください。</Alert>}
      {message && <Alert severity="success" sx={{ mb: 2 }}>{message}</Alert>}
      <Typography sx={{ mb: 2 }}>
        入力した選手名は保存完了前でもこの試合のスコアボードで使えます。オーダーはこの試合用に自動保存され、
        ほかの試合でも使う場合は名前を付けて保存してください。
        メモはこの試合にのみ保存されます。
      </Typography>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 24 }}>
        <TextField
          select
          label="保存済みオーダー"
          value={selectedSetId}
          onChange={(event) => setSelectedSetId(event.target.value)}
          size="small"
          sx={{ minWidth: 220 }}
          disabled={setsLoading || saving || Boolean(setsError)}
        >
          <MenuItem value="">選択してください</MenuItem>
          {lineupSets.map((set) => (
            <MenuItem key={set.id} value={String(set.id)}>{set.name}</MenuItem>
          ))}
        </TextField>
        <Button
          variant="outlined"
          disabled={!selectedSetId || loading || setsLoading || saving || Boolean(loadError) || Boolean(setsError)}
          onClick={applyLineupSet}
        >
          選択したオーダーを適用
        </Button>
      </div>

      {/* オーダー表 */}
      <TableContainer
        component={Paper}
        className="order-sheet-lineup-table-container"
        sx={{ mb: 3 }}
      >
        <Table size="small" className="order-sheet-lineup-table">
          <TableHead>
            <TableRow sx={{ backgroundColor: '#f5f5f5' }}>
              <TableCell align="center">打順</TableCell>
              <TableCell>選手名</TableCell>
              <TableCell>ポジション</TableCell>
              <TableCell>メモ</TableCell>
              <TableCell align="center">操作</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={5} align="center">
                  読み込み中...
                </TableCell>
              </TableRow>
            ) : starterOrders.map((order) => renderLineupRow(order))}
          </TableBody>
        </Table>
      </TableContainer>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 8 }}>
        <Typography variant="h6">ベンチメンバー</Typography>
        <Button
          variant="outlined"
          onClick={addBenchMember}
          disabled={loading || saving || Boolean(loadError)}
        >
          ベンチ追加
        </Button>
      </div>
      {benchOrders.length > 0 && (
        <TableContainer
          component={Paper}
          className="order-sheet-lineup-table-container"
          sx={{ mb: 2 }}
        >
          <Table size="small" className="order-sheet-lineup-table">
            <TableHead>
              <TableRow sx={{ backgroundColor: '#f5f5f5' }}>
                <TableCell align="center">番号</TableCell>
                <TableCell>選手名</TableCell>
                <TableCell>ポジション</TableCell>
                <TableCell>メモ</TableCell>
                <TableCell align="center">操作</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {benchOrders.map((order, index) => renderLineupRow(order, index))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      <Button
        variant="contained"
        onClick={() => {
          setNameError('')
          setNameDialogOpen(true)
        }}
        disabled={loading || setsLoading || saving || Boolean(loadError) || Boolean(setsError)}
        sx={{ mb: 3 }}
      >
        名前を付けて保存
      </Button>

      <Dialog
        open={nameDialogOpen}
        onClose={() => {
          if (!saving) setNameDialogOpen(false)
        }}
        fullWidth
        maxWidth="sm"
      >
        <form onSubmit={(event) => {
          event.preventDefault()
          saveNamedLineup()
        }}>
          <DialogTitle>オーダーに名前を付けて保存</DialogTitle>
          <DialogContent>
            <Typography sx={{ mb: 1 }}>
              現在のチームのスタメンとベンチを、メモを除いて部員全員が使えるセットとして保存します。
              既存の名前を入力すると、確認後に共有セットを上書きできます。
            </Typography>
            {nameError && <Alert severity="error" sx={{ mb: 2 }}>{nameError}</Alert>}
            <TextField
              label="オーダー名"
              value={setName}
              onChange={(event) => setSetName(event.target.value)}
              slotProps={{ htmlInput: { maxLength: 100 } }}
              autoFocus
              fullWidth
              required
              disabled={saving}
              margin="normal"
            />
          </DialogContent>
          <DialogActions>
            <Button disabled={saving} onClick={() => setNameDialogOpen(false)}>キャンセル</Button>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? '保存中...' : '保存'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(substitutionBench)}
        onClose={() => {
          if (!saving) {
            setSubstitutionBench(null)
            setSubstitutionTargetId('')
          }
        }}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>交代先のポジションを選択</DialogTitle>
        <DialogContent>
          <Typography sx={{ mb: 1 }}>
            {substitutionBench?.player_name}選手と交代するスタメンを選択してください。交代したスタメンはベンチに移動します。
          </Typography>
          <TextField
            select
            label="交代するポジション"
            value={substitutionTargetId}
            onChange={(event) => setSubstitutionTargetId(event.target.value)}
            slotProps={{ select: { native: true } }}
            fullWidth
            required
            margin="normal"
            disabled={saving}
          >
            <option value="">選択してください</option>
            {activeStarters.map((starter) => (
              <option key={starter.id} value={String(starter.id)}>
                {starter.position}（{starter.player_name}・{starter.batting_order}番）
              </option>
            ))}
          </TextField>
        </DialogContent>
        <DialogActions>
          <Button
            disabled={saving}
            onClick={() => {
              setSubstitutionBench(null)
              setSubstitutionTargetId('')
            }}
          >
            キャンセル
          </Button>
          <Button
            variant="contained"
            disabled={saving || !substitutionTargetId}
            onClick={substituteBenchMember}
          >
            {saving ? '交代中...' : '交代する'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={Boolean(positionChangeStarter)}
        onClose={() => {
          if (!saving) {
            setPositionChangeStarter(null)
            setPositionChangeTargetId('')
          }
        }}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>スタメン同士の守備位置変更</DialogTitle>
        <DialogContent>
          <Typography sx={{ mb: 1 }}>
            {positionChangeStarter?.player_name}選手と、選択したスタメン選手のポジションを入れ替えます。
          </Typography>
          <TextField
            select
            label="入れ替える相手"
            value={positionChangeTargetId}
            onChange={(event) => setPositionChangeTargetId(event.target.value)}
            slotProps={{ select: { native: true } }}
            fullWidth
            required
            margin="normal"
            disabled={saving}
          >
            <option value="">選択してください</option>
            {activeStarters
              .filter((starter) => starter.id !== positionChangeStarter?.id)
              .map((starter) => (
                <option key={starter.id} value={String(starter.id)}>
                  {starter.position}（{starter.player_name}・{starter.batting_order}番）
                </option>
              ))}
          </TextField>
        </DialogContent>
        <DialogActions>
          <Button
            disabled={saving}
            onClick={() => {
              setPositionChangeStarter(null)
              setPositionChangeTargetId('')
            }}
          >
            キャンセル
          </Button>
          <Button
            variant="contained"
            disabled={saving || !positionChangeTargetId}
            onClick={swapStarterPositions}
          >
            {saving ? '変更中...' : 'ポジションを入れ替える'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* 交代履歴 */}
      {changes.length > 0 && (
        <Card sx={{ mb: 3 }}>
          <CardContent>
            <Typography variant="h6" sx={{ mb: 2 }}>
              交代履歴
            </Typography>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow sx={{ backgroundColor: '#f5f5f5' }}>
                    <TableCell>イニング</TableCell>
                    <TableCell>交代タイプ</TableCell>
                    <TableCell>前ポジション</TableCell>
                    <TableCell>新ポジション</TableCell>
                    <TableCell>代替選手</TableCell>
                    <TableCell>時刻</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {changes.map((change) => (
                    <TableRow key={change.id}>
                      <TableCell>
                        {change.inning == null
                          ? `回数未記録・${change.inning_top ? '表' : '裏'}`
                          : `${change.inning}回 ${change.inning_top ? '表' : '裏'}`}
                      </TableCell>
                      <TableCell>
                        {change.change_type === 'substitute_in'
                          ? 'イン'
                          : change.change_type === 'substitute_out'
                            ? 'アウト'
                            : 'ポジション変更'}
                      </TableCell>
                      <TableCell>{change.previous_position || '-'}</TableCell>
                      <TableCell>{change.new_position || '-'}</TableCell>
                      <TableCell>
                        {change.substitute_player_name || '-'}
                      </TableCell>
                      <TableCell>
                        {new Date(change.changed_at).toLocaleTimeString()}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </CardContent>
        </Card>
      )}

    </div>
  )
}
