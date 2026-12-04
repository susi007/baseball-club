import { useEffect, useState } from 'react'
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

export default function OrderSheet({ game, onUnsavedChange, onGameUpdated }) {
  const [lineups, setLineups] = useState([])
  const [changes, setChanges] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [selectedTeam, setSelectedTeam] = useState('home')
  const [drafts, setDrafts] = useState({})
  const [newBenchOrders, setNewBenchOrders] = useState({ home: [], away: [] })
  const [lineupSets, setLineupSets] = useState([])
  const [setsLoading, setSetsLoading] = useState(true)
  const [setsError, setSetsError] = useState('')
  const [selectedSetId, setSelectedSetId] = useState('')
  const [nameDialogOpen, setNameDialogOpen] = useState(false)
  const [setName, setSetName] = useState('')
  const [nameError, setNameError] = useState('')
  const hasUnsavedChanges = Object.keys(drafts).length > 0 ||
    newBenchOrders.home.length > 0 || newBenchOrders.away.length > 0

  useEffect(() => {
    onUnsavedChange({ dirty: hasUnsavedChanges, saving })
    return () => onUnsavedChange({ dirty: false, saving: false })
  }, [hasUnsavedChanges, saving, onUnsavedChange])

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
        setLineups(lineupData || [])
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

  async function saveLineups() {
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
            slotProps={{ select: { 'aria-label': `${label}のポジション`, displayEmpty: true } }}
            size="small"
            fullWidth
            disabled={saving || Boolean(loadError)}
          >
            <MenuItem value="">選択してください</MenuItem>
            {position && !POSITIONS.includes(position) && (
              <MenuItem value={position}>{position}（既存）</MenuItem>
            )}
            {POSITIONS.map((item) => (
              <MenuItem key={item} value={item}>{item}</MenuItem>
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
        {benchIndex !== null && (
          <TableCell align="center">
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
      {hasUnsavedChanges && (
        <Typography variant="body2" sx={{ mb: 2 }}>
          入れ替える前にオーダーの変更を保存してください。
        </Typography>
      )}
      {!loading && !loadError && (game.play_started || game.status !== 'planning') && (
        <Typography variant="body2" sx={{ mb: 2 }}>
          試合開始後、または開始状態を確認できない既存試合は入れ替えできません。
        </Typography>
      )}

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {loadError && <Alert severity="error" sx={{ mb: 2 }}>{loadError}</Alert>}
      {setsError && <Alert severity="error" sx={{ mb: 2 }}>{setsError} ページを再読み込みしてください。</Alert>}
      {message && <Alert severity="success" sx={{ mb: 2 }}>{message}</Alert>}
      <Typography sx={{ mb: 2 }}>
        選手名とポジション、必要に応じてメモを入力し、チームごとに名前を付けて保存してください。メモはこの試合にのみ保存されます。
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
      <TableContainer component={Paper} sx={{ mb: 3 }}>
        <Table size="small">
          <TableHead>
            <TableRow sx={{ backgroundColor: '#f5f5f5' }}>
              <TableCell align="center">打順</TableCell>
              <TableCell>選手名</TableCell>
              <TableCell>ポジション</TableCell>
              <TableCell>メモ</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={4} align="center">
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
        <TableContainer component={Paper} sx={{ mb: 2 }}>
          <Table size="small">
            <TableHead>
              <TableRow sx={{ backgroundColor: '#f5f5f5' }}>
                <TableCell align="center">番号</TableCell>
                <TableCell>選手名</TableCell>
                <TableCell>ポジション</TableCell>
                <TableCell>メモ</TableCell>
                <TableCell align="center">削除</TableCell>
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
          saveLineups()
        }}>
          <DialogTitle>オーダーに名前を付けて保存</DialogTitle>
          <DialogContent>
            <Typography sx={{ mb: 1 }}>
              現在のチームのスタメンとベンチを試合に保存し、メモを除く内容を部員全員が使えるセットとして保存します。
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
                      <TableCell>{change.inning_top ? '表' : '裏'}</TableCell>
                      <TableCell>
                        {change.change_type === 'substitute_in'
                          ? '交代'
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
