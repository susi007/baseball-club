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

export default function OrderSheet({ game, onUnsavedChange }) {
  const [lineups, setLineups] = useState([])
  const [changes, setChanges] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [selectedTeam, setSelectedTeam] = useState('home')
  const [drafts, setDrafts] = useState({})
  const [lineupSets, setLineupSets] = useState([])
  const [setsLoading, setSetsLoading] = useState(true)
  const [setsError, setSetsError] = useState('')
  const [selectedSetId, setSelectedSetId] = useState('')
  const [nameDialogOpen, setNameDialogOpen] = useState(false)
  const [setName, setSetName] = useState('')
  const [nameError, setNameError] = useState('')
  const hasUnsavedChanges = Object.keys(drafts).length > 0

  useEffect(() => {
    onUnsavedChange({ dirty: hasUnsavedChanges, saving })
    return () => onUnsavedChange({ dirty: false, saving: false })
  }, [hasUnsavedChanges, saving, onUnsavedChange])

  useEffect(() => {
    let active = true
    async function loadData() {
      const { data: lineupData, error: lineupError } = await supabase
        .from('game_lineups')
        .select('*')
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
        .select('id, name')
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
  }, [game.id])

  function updateDraft(lineup, battingOrder, field, value) {
    const key = `${selectedTeam}-${battingOrder}`
    setMessage('')
    setDrafts((prev) => {
      const base = {
        player_name: lineup?.player_name ?? '',
        position: lineup?.position ?? '',
      }
      const next = { ...base, ...prev[key], [field]: value }
      const updated = { ...prev }
      if (next.player_name === base.player_name && next.position === base.position) {
        delete updated[key]
      } else {
        updated[key] = next
      }
      return updated
    })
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
        is_active: existing?.is_active ?? true,
      }
    })
    const invalid = rows.find((row) =>
      (!row.player_name || !row.position) &&
      (row.player_name || row.position || teamLineups.some((lineup) =>
        lineup.batting_order === row.batting_order
      ))
    )
    if (invalid) {
      setNameError(`${invalid.batting_order}番の選手名とポジションを入力してください。`)
      return
    }
    if (!rows.some((row) => row.batting_order <= 9 && row.player_name)) {
      setNameError('1〜9番に選手を1人以上入力してください。')
      return
    }

    try {
      setSaving(true)
      setError('')
      setMessage('')
      setNameError('')
      const { data, error: saveError } = await supabase
        .rpc('save_named_lineup', {
          p_game_id: game.id,
          p_team: selectedTeam,
          p_name: name,
          p_rows: rows.filter((row) => row.player_name && row.position),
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
      setLineupSets((prev) => [...prev, { id: data.set_id, name }]
        .sort((a, b) => a.name.localeCompare(b.name, 'ja')))
      setNameDialogOpen(false)
      setSetName('')
      setMessage(`「${name}」としてオーダーを保存しました。`)
    } catch (err) {
      setNameError(err.code === '23505'
        ? '同じ名前のオーダーが既にあります。別の名前を入力してください。'
        : `保存に失敗しました: ${err.message}`)
    } finally {
      setSaving(false)
    }
  }

  async function applyLineupSet() {
    if (!selectedSetId) return
    if (!window.confirm(
      '選択したチームの1〜9番を保存済みオーダーで置き換えます。未保存の入力は破棄され、セットにない打順の選手とその交代履歴は削除されます。適用しますか？'
    )) return

    try {
      setSaving(true)
      setError('')
      setMessage('')
      const { data, error: applyError } = await supabase.rpc('apply_lineup_set', {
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
        for (let order = 1; order <= 9; order += 1) {
          delete updated[`${selectedTeam}-${order}`]
        }
        return updated
      })
      setMessage('保存済みオーダーを適用しました。')
    } catch (err) {
      setError(`オーダーの適用に失敗しました: ${err.message}`)
    } finally {
      setSaving(false)
    }
  }

  async function deleteLineup(lineup) {
    if (!window.confirm('このプレーヤーを削除しますか？関連する交代履歴も削除されます。')) return

    try {
      setSaving(true)
      setError('')
      setMessage('')
      const { data: deleted, error: deleteError } = await supabase
        .from('game_lineups')
        .delete()
        .eq('id', lineup.id)
        .select('id')
        .maybeSingle()

      if (deleteError) throw deleteError
      if (!deleted) throw new Error('対象の選手が見つからないか、削除する権限がありません。')

      setLineups((prev) => prev.filter((item) => item.id !== lineup.id))
      setChanges((prev) => prev.filter((change) => change.lineup_id !== lineup.id))
      setDrafts((prev) => {
        const updated = { ...prev }
        delete updated[`${lineup.team}-${lineup.batting_order}`]
        return updated
      })
    } catch (err) {
      setError(`削除に失敗しました: ${err.message}`)
    } finally {
      setSaving(false)
    }
  }

  const teamLineups = lineups.filter((l) => l.team === selectedTeam)
  const battingOrders = [
    ...Array.from({ length: 9 }, (_, index) => index + 1),
    ...teamLineups.map((lineup) => lineup.batting_order)
      .filter((order) => order > 9)
      .sort((a, b) => a - b),
  ]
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
          {game.home_team}
        </Button>
        <Button
          variant={selectedTeam === 'away' ? 'contained' : 'outlined'}
          onClick={() => {
            setSelectedTeam('away')
            setMessage('')
          }}
          disabled={saving}
        >
          {game.away_team}
        </Button>
      </div>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {loadError && <Alert severity="error" sx={{ mb: 2 }}>{loadError}</Alert>}
      {setsError && <Alert severity="error" sx={{ mb: 2 }}>{setsError} ページを再読み込みしてください。</Alert>}
      {message && <Alert severity="success" sx={{ mb: 2 }}>{message}</Alert>}
      <Typography sx={{ mb: 2 }}>
        選手名とポジションを入力し、チームごとに名前を付けて保存してください。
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
              <TableCell align="center">ステータス</TableCell>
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
            ) : (
              battingOrders.map((battingOrder) => {
                const lineup = teamLineups.find((row) => row.batting_order === battingOrder)
                const draft = drafts[`${selectedTeam}-${battingOrder}`]
                const playerName = draft?.player_name ?? lineup?.player_name ?? ''
                const position = draft?.position ?? lineup?.position ?? ''
                return (
                <TableRow key={battingOrder}>
                  <TableCell align="center" sx={{ fontWeight: 'bold' }}>
                    {battingOrder}
                  </TableCell>
                  <TableCell>
                    <TextField
                      value={playerName}
                      onChange={(event) => updateDraft(lineup, battingOrder, 'player_name', event.target.value)}
                      slotProps={{ htmlInput: { 'aria-label': `${battingOrder}番の選手名`, maxLength: 100 } }}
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
                      slotProps={{ select: { 'aria-label': `${battingOrder}番のポジション`, displayEmpty: true } }}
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
                  <TableCell align="center">
                    {lineup ? (lineup.is_active ? 'プレー中' : 'ベンチ') : '未登録'}
                  </TableCell>
                  <TableCell align="center">
                    {lineup && (
                      <IconButton
                        size="small"
                        aria-label={`${battingOrder}番を削除`}
                        disabled={saving}
                        onClick={() => deleteLineup(lineup)}
                      >
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    )}
                  </TableCell>
                </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </TableContainer>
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
              現在のチームのオーダーを試合に保存し、1〜9番を部員全員が使えるセットとして保存します。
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
