import { useCallback, useEffect, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  IconButton,
  Paper,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import DeleteIcon from '@mui/icons-material/Delete'
import { supabase } from './lib/supabaseClient'
import Scoreboard from './components/game-records/Scoreboard'
import OrderSheet from './components/game-records/OrderSheet'
import InningStats from './components/game-records/InningStats'

const EMPTY_LINEUPS = []

function TabPanel(props) {
  const { children, value, index, ...other } = props

  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`game-tabpanel-${index}`}
      aria-labelledby={`game-tab-${index}`}
      {...other}
    >
      {value === index && <Box sx={{ p: 2 }}>{children}</Box>}
    </div>
  )
}

export default function GameRecords({ canLeaveOrder, onUnsavedOrderChange, screen, setScreen }) {
  const [games, setGames] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedGameId, setSelectedGameId] = useState(null)
  const [gameTab, setGameTab] = useState(0)
  const [temporaryLineups, setTemporaryLineups] = useState({})
  const [gameForm, setGameForm] = useState({
    game_date: new Date().toISOString().split('T')[0],
    home_team: '',
    away_team: '',
  })
  const updateTemporaryLineups = useCallback((gameId, lineups) => {
    setTemporaryLineups((previous) => ({ ...previous, [gameId]: lineups }))
  }, [])
  const updateGame = useCallback((updatedGame) => {
    setGames((previous) => previous.map((game) =>
      game.id === updatedGame.id ? { ...game, ...updatedGame } : game
    ))
  }, [])

  useEffect(() => () => setScreen('list'), [setScreen])

  // ゲーム一覧を取得
  useEffect(() => {
    fetchGames()
  }, [])

  async function fetchGames() {
    setLoading(true)
    setError('')

    try {
      const { data, error: fetchError } = await supabase
        .from('games')
        .select('*')
        .order('game_date', { ascending: false })

      if (fetchError) throw fetchError

      setGames(data || [])
      if (data && data.length > 0) {
        setSelectedGameId(data[0].id)
      }
    } catch (err) {
      setError(`ゲーム一覧の読み込みに失敗しました: ${err.message}`)
    } finally {
      setLoading(false)
    }
  }

  async function createGame() {
    if (!gameForm.home_team.trim() || !gameForm.away_team.trim()) {
      setError('チーム名を入力してください')
      return
    }

    try {
      setError('')
      const {
        data: { user },
      } = await supabase.auth.getUser()

      const { data, error: insertError } = await supabase
        .from('games')
        .insert([
          {
            game_date: gameForm.game_date,
            home_team: gameForm.home_team,
            away_team: gameForm.away_team,
            created_by: user?.id,
            status: 'planning',
          },
        ])
        .select()
        .single()

      if (insertError) throw insertError

      setGames((prev) => [data, ...prev])
      setSelectedGameId(data.id)
      setScreen('recording')
      setGameForm({
        game_date: new Date().toISOString().split('T')[0],
        home_team: '',
        away_team: '',
      })
    } catch (err) {
      setError(`ゲーム作成に失敗しました: ${err.message}`)
    }
  }

  async function deleteGame(gameId) {
    if (!window.confirm('このゲームを削除しますか？')) return

    try {
      const { error: deleteError } = await supabase
        .from('games')
        .delete()
        .eq('id', gameId)

      if (deleteError) throw deleteError

      setGames((prev) => prev.filter((g) => g.id !== gameId))
      if (selectedGameId === gameId) {
        setSelectedGameId(games.find((g) => g.id !== gameId)?.id || null)
        setGameTab(0)
      }
    } catch (err) {
      setError(`ゲーム削除に失敗しました: ${err.message}`)
    }
  }

  function openGameRecord(gameId) {
    setSelectedGameId(gameId)
    setGameTab(0)
    setScreen('recording')
  }

  const selectedGame = games.find((g) => g.id === selectedGameId)

  return (
    <div style={{ display: 'flex', flex: 1, minHeight: 0, width: '100%' }}>
      {screen === 'list' ? (
        <Paper
          className="game-record-list-panel"
          elevation={0}
          sx={{ flex: 1, overflowY: 'auto', p: 2 }}
        >
          <Button
            className="game-record-create-button"
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => {
              setError('')
              setScreen('new-game')
            }}
          >
            新規作成
          </Button>

          <Typography variant="h6" sx={{ my: 2 }}>
            試合記録
          </Typography>

          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}

          {loading ? (
            <Typography>読み込み中...</Typography>
          ) : games.length === 0 ? (
            <Typography color="textSecondary">試合記録がありません</Typography>
          ) : (
            <ul className="game-record-list" aria-label="試合一覧">
              {games.map((game) => (
                <li className="game-record-list-item" key={game.id}>
                  <button
                    className="game-record-select"
                    type="button"
                    aria-pressed={selectedGameId === game.id}
                    onClick={() => openGameRecord(game.id)}
                  >
                    <span className="game-record-date">{game.game_date}</span>
                    <span className="game-record-teams">
                      {game.home_team} vs {game.away_team}
                    </span>
                    <span className="game-record-meta">
                      {game.home_score} - {game.away_score}
                      <span
                        className={`game-record-status game-record-status-${game.status}`}
                      >
                        {game.status === 'planning'
                          ? '計画中'
                          : game.status === 'in_progress'
                            ? '進行中'
                            : game.status === 'completed'
                              ? '完了'
                              : 'キャンセル'}
                      </span>
                    </span>
                  </button>
                  <div className="game-record-actions">
                    <IconButton
                      size="small"
                      aria-label={`${game.home_team} 対 ${game.away_team}を削除`}
                      onClick={() => deleteGame(game.id)}
                    >
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Paper>
      ) : screen === 'new-game' ? (
        <Paper className="game-record-form-view" elevation={0}>
          <Button
            startIcon={<ArrowBackIcon />}
            onClick={() => setScreen('list')}
          >
            試合一覧に戻る
          </Button>
          <Typography variant="h5" sx={{ my: 2 }}>
            新しい試合を作成
          </Typography>
          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}
          <form
            className="game-record-form"
            onSubmit={(event) => {
              event.preventDefault()
              createGame()
            }}
          >
            <TextField
              type="date"
              label="試合日"
              value={gameForm.game_date}
              onChange={(event) =>
                setGameForm((prev) => ({
                  ...prev,
                  game_date: event.target.value,
                }))
              }
              required
              fullWidth
              margin="normal"
              InputLabelProps={{ shrink: true }}
            />
            <TextField
              label="ホームチーム"
              value={gameForm.home_team}
              onChange={(event) =>
                setGameForm((prev) => ({
                  ...prev,
                  home_team: event.target.value,
                }))
              }
              required
              fullWidth
              margin="normal"
            />
            <TextField
              label="アウェイチーム"
              value={gameForm.away_team}
              onChange={(event) =>
                setGameForm((prev) => ({
                  ...prev,
                  away_team: event.target.value,
                }))
              }
              required
              fullWidth
              margin="normal"
            />
            <Button type="submit" variant="contained" startIcon={<AddIcon />}>
              試合を作成して記録へ
            </Button>
          </form>
        </Paper>
      ) : selectedGame ? (
        <div className="game-recording-view">
          <Button
            className="game-record-back-button"
            startIcon={<ArrowBackIcon />}
            onClick={() => {
              if (canLeaveOrder()) setScreen('list')
            }}
          >
            試合一覧に戻る
          </Button>
          <Tabs
            value={gameTab}
            onChange={(event, newValue) => {
              if (newValue === gameTab || canLeaveOrder()) setGameTab(newValue)
            }}
            sx={{ borderBottom: '1px solid #ddd' }}
          >
            <Tab label="スコアボード" id="game-tab-0" />
            <Tab label="オーダー表" id="game-tab-1" />
            <Tab label="成績表" id="game-tab-2" />
          </Tabs>

          <div className="game-recording-content">
            {gameTab === 0 && (
              <TabPanel value={gameTab} index={0}>
                <Scoreboard
                  game={selectedGame}
                  onGameUpdated={updateGame}
                  runtimeLineups={temporaryLineups[selectedGame.id] || EMPTY_LINEUPS}
                />
              </TabPanel>
            )}
            {gameTab === 1 && (
              <TabPanel value={gameTab} index={1}>
                <OrderSheet
                  game={selectedGame}
                  onUnsavedChange={onUnsavedOrderChange}
                  onGameUpdated={updateGame}
                  runtimeLineups={temporaryLineups[selectedGame.id] || EMPTY_LINEUPS}
                  onRuntimeLineupsChange={updateTemporaryLineups}
                />
              </TabPanel>
            )}
            {gameTab === 2 && (
              <TabPanel value={gameTab} index={2}>
                <InningStats game={selectedGame} />
              </TabPanel>
            )}
          </div>
        </div>
      ) : (
        <Paper className="game-record-form-view" elevation={0}>
          <Button
            startIcon={<ArrowBackIcon />}
            onClick={() => setScreen('list')}
          >
            試合一覧に戻る
          </Button>
          <Typography sx={{ mt: 2 }}>試合を選択してください。</Typography>
        </Paper>
      )}
    </div>
  )
}
