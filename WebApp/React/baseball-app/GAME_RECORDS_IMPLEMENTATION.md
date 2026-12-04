# 試合記録機能 - 実装ガイド

## 概要

野球クラブ管理システムに試合記録機能を追加しました。試合のスコアボード、オーダー表、投手・打者成績を一元管理できます。

---

## ファイル構成

### データベース関連
- **`supabase/migrations/20261125160000_create_game_records.sql`**
  - 試合記録用の 8 つのテーブル定義
  - RLS ポリシー設定
  - インデックス定義
- **`supabase/migrations/20261126070000_add_lineup_sets.sql`**
  - 部員で共有する名前付きオーダーセットと保存・適用用の関数
- **`supabase/migrations/20261127134600_batter_appearance_history.sql`**
  - 打者のチーム・打席結果、通算打率の集計、打席終了時の保存用関数

### React コンポーネント
```
src/
├── GameRecords.jsx                      # メインコンポーネント（試合管理）
└── components/game-records/
    ├── Scoreboard.jsx                   # スコアボード・成績入力ページ
    └── OrderSheet.jsx                   # オーダー表ページ
```

### ドキュメント
- **`DATABASE_SCHEMA.md`** - 試合記録テーブル群の説明
- **`GAME_RECORDS_IMPLEMENTATION.md`** - このファイル

---

## UI フロー

```
App.jsx
  ├─ Tabs: "income", "expense", "equipment", "game_records" ← 新規タブ
  │
  └─ [game_records タブ]
      └─ GameRecords.jsx
          ├─ 左サイドバー: 試合リスト
          │  ├─ 新規作成ボタン
          │  └─ 試合カード（クリックで選択）
          │
          └─ メインエリア: 試合詳細
              ├─ Tabs: "スコアボード", "オーダー表"
              │
              ├─ [スコアボード]
              │  └─ Scoreboard.jsx
              │     ├─ スコアボード（9 回制のグリッド）
              │     ├─ 現在のカウント表示
              │     ├─ カウント操作ボタン
              │     ├─ プレイ記録（ゴロ、飛、ヒット等）
              │     └─ 打者成績一覧
              │
              └─ [オーダー表]
                 └─ OrderSheet.jsx
                    ├─ チーム選択ボタン
                    ├─ プレーヤー追加ボタン
                    ├─ オーダー表（打順、選手名、ポジション）
                    └─ 交代履歴
```

---

## 使用方法

### 1. 新規試合を作成

```javascript
// GameRecords.jsx の createGame() 関数
{
  game_date: "2026-11-25",
  home_team: "野球クラブ A",
  away_team: "野球クラブ B",
  status: "planning"
}
```

新規作成ボタン → ダイアログで試合日、チーム名入力 → 作成

### 2. スコアボードでプレイを記録

試合の記録画面ではアカウント情報などのヘッダーを非表示にします。「試合一覧に戻る」で一覧に戻ると再表示されます。

**カウント操作**:
- ボールが 4 つになると四球となり、押し出しを含めて走者を進め、次の打者に交代
- ストライクが 3 つになると三振・1 アウトとなり、次の打者に交代
- 3 アウトで攻守交代。裏の 3 アウト後は次の回の表へ進む
- カウントリセットはボール・ストライクのみを 0 に戻す

**プレイ記録**:
1. プレイタイプを選択（ゴロアウト、フライアウト、単打、二塁打、三塁打、ホームラン、犠打、エラー）
2. 「結果を記録」をクリック。打者はオーダー表の打順から自動選択

安打では走者を塁打数分進め、得点・打者成績・イニングスコアを更新します。エラーでは打者と走者を1塁分進め、守備側チームのイニングエラー数を加算します。画面には現在の打者と相手チームの投手を「打者 VS 投手」と表示します。走者と両チームの次打順は `current_count` に保存されます。

塁上の走者をクリックすると盗塁、WP、パスボールを選択し、成功・失敗を記録できます。成功時は選択した走者が1塁進み、三塁からの進塁は得点になります。失敗時は走者アウトとして記録し、3アウトなら攻守交代します。

打席結果の「犠打」では、走者・進塁先・成否を選択して記録します。成功時は選択した走者を進塁させ、失敗時は走者を元の塁に残して打者アウトとし、打数に加算します。成功した犠打は打数に含めず、2アウト時の本塁進塁は3アウト目となるため得点に加算しません。

打者成績はチーム別に表示し、打率は登録済みの全試合の安打数を打数で割って算出します。チーム名と選手名の組み合わせを同一選手として扱い、四球は打数に含めません。打席結果はこの試合で記録された順に表示します。既存の集計には打席ごとの結果がないため、過去の結果は復元できません。また、既存の記録でチームを特定できないものは一覧と通算から除外します。

試合記録関連のマイグレーションを順に適用してください。打席終了時には成績・カウント・得点・エラーをまとめて保存します。得点や安打、エラーを記録するには、既存の試合更新ポリシーにより試合の作成者または管理者である必要があります。

### 3. オーダー表を編集

チーム選択には先攻・後攻を表示します。試合開始前は「先攻・後攻を入れ替え」でチームと登録済みオーダーを入れ替えられます。未保存の入力がある場合は先に保存してください。試合記録やカウントを保存すると入れ替えできなくなります。また、マイグレーション適用前の既存試合は開始状態を確実に判別できないため入れ替えできません。入れ替えには試合の作成者または管理者の権限が必要です。

1. チームを選択し、表に選手名とポジション、必要に応じてメモを直接入力する。「ベンチ追加」でベンチ選手の入力欄を追加でき、各ベンチ選手の削除ボタンで削除できる。保存済み選手の削除はすぐに反映される。
2. 「名前を付けて保存」でオーダー名を入力する。試合のオーダーとメモ、再利用できるスタメンとベンチのセットが保存される。メモは試合ごとの記録であり、セットには含まれない。
3. 既存のオーダー名で保存すると確認画面が表示され、認証済み部員なら共有セットを上書きできる。すでに他の試合に適用されたオーダーは変更されない。ほかの部員が先にセットを更新した場合は、画面を開き直してから保存する。
4. 別の試合では「保存済みオーダー」からセットを選んで適用する。セットは認証済み部員全員で共有される。

適用すると、選択したチームのスタメンとベンチがセットの内容に置き換わる。同じ位置の選手が変わる場合、そのメモは消去される。セットにない選手と、その選手に紐づく交代履歴は削除される。以前に保存したスタメンのみのセットを適用すると、既存のベンチ選手も削除される。ベンチ選手はスコアボードの打順には含まれない。

---

## データモデル

### games（試合基本情報）
```sql
CREATE TABLE games (
  id: bigint PRIMARY KEY,
  game_date: date,
  home_team: varchar(100),
  away_team: varchar(100),
  home_score: integer,
  away_score: integer,
  status: varchar(20), -- 'planning', 'in_progress', 'completed', 'cancelled'
  created_at: timestamp,
  created_by: uuid REFERENCES auth.users(id)
);
```

### game_scores（各回の得点）
```sql
CREATE TABLE game_scores (
  id: bigint PRIMARY KEY,
  game_id: bigint REFERENCES games(id),
  inning: integer,       -- 1-9
  team: varchar(10),     -- 'home' or 'away'
  score: integer,        -- その回の得点
  hits: integer,
  errors: integer
);
```

### game_lineups（オーダー表）
```sql
CREATE TABLE game_lineups (
  id: bigint PRIMARY KEY,
  game_id: bigint REFERENCES games(id),
  team: varchar(10),     -- 'home' or 'away'
  batting_order: integer,-- 1-9
  player_name: varchar(100),
  position: varchar(50), -- 投手、捕手等
  is_active: boolean     -- true = プレー中
);
```

### batter_records（打者成績）
```sql
CREATE TABLE batter_records (
  id: bigint PRIMARY KEY,
  game_id: bigint REFERENCES games(id),
  player_name: varchar(100),
  at_bats: integer,  -- 打数
  hits: integer,     -- 安打
  singles: integer,  -- 単打
  doubles: integer,  -- 二塁打
  triples: integer,  -- 三塁打
  home_runs: integer,-- ホームラン
  rbis: integer,     -- 打点
  strikeouts: integer,
  errors: integer,
  plate_appearances: text[] -- 打席結果。方向がある場合は「単打（レフト）」形式
);
```

打席結果フォームでは打球方向（レフト、センター、ライト、ファースト、セカンド、ショート、サード、投手、捕手）を先に選択し、その後に結果を選択します。方向は打席履歴に「結果（方向）」形式で保存され、四球や自動記録など方向を伴わない結果は従来どおり方向なしで記録されます。

### pitcher_statistics（試合ごとの投手成績）
```sql
CREATE TABLE pitcher_statistics (
  id: bigint PRIMARY KEY,
  game_id: bigint REFERENCES games(id),
  pitcher_name: varchar(100),
  total_pitches: integer, -- 試合中に記録した投球数
  strikes: integer,
  balls: integer,
  hits_allowed: integer,
  runs_allowed: integer,
  earned_runs: integer,
  innings_pitched: numeric
);
```
試合中に記録した投球数は投手ごとに加算し、スコアボードの回数表示の近くに表示します。導入前に投球履歴が保存されていない試合の投球数は遡及できません。

### pitcher_career_stats（通算投手成績）
```sql
CREATE TABLE pitcher_career_stats (
  id: bigint PRIMARY KEY,
  pitcher_name: varchar(100) UNIQUE,
  total_games: integer,
  total_pitches: integer,
  total_strikes: integer,
  total_balls: integer,
  total_hits_allowed: integer,
  total_runs_allowed: integer,
  total_earned_runs: integer,
  total_innings_pitched: numeric
  -- 防御率 = (total_earned_runs / total_innings_pitched) * 9
);
```

### current_count（現在のカウント状況）
```sql
CREATE TABLE current_count (
  id: smallint PRIMARY KEY (常に1),
  game_id: bigint REFERENCES games(id),
  inning: integer,
  is_top_inning: boolean,  -- true = 表
  batter_name: varchar(100),
  pitcher_name: varchar(100),
  balls: integer,          -- 0-3
  strikes: integer,        -- 0-2
  outs: integer,           -- 0-2（3アウトで攻守交代）
  home_batting_order: integer,
  away_batting_order: integer,
  first_base_runner: varchar(100),
  second_base_runner: varchar(100),
  third_base_runner: varchar(100)
);
```

---

## API 操作例

### 試合作成
```javascript
const { data, error } = await supabase
  .from('games')
  .insert([{
    game_date: '2026-11-25',
    home_team: 'クラブ A',
    away_team: 'クラブ B',
    status: 'planning'
  }])
  .select()
  .single()
```

### オーダー表取得
```javascript
const { data } = await supabase
  .from('game_lineups')
  .select('*')
  .eq('game_id', gameId)
  .eq('team', 'home')
  .order('batting_order', { ascending: true })
```

### 打者成績更新
```javascript
const { error } = await supabase
  .from('batter_records')
  .update({
    at_bats: record.at_bats + 1,
    hits: record.hits + 1,
    singles: record.singles + 1
  })
  .eq('id', recordId)
```

### 投手通算成績自動更新
```javascript
// pitcher_statistics から pitcher_career_stats へ集計
const { data: pitcherData } = await supabase
  .from('pitcher_statistics')
  .select('*')
  .eq('pitcher_name', name)

// pitcher_career_stats に合算で upsert
await supabase
  .from('pitcher_career_stats')
  .upsert({
    pitcher_name: name,
    total_games: totalGames,
    total_pitches: sumPitches,
    total_strikes: sumStrikes,
    // ...
  })
```

---

## セキュリティ設定

### RLS ポリシー

すべての試合記録テーブルは以下の基本ポリシーで保護されています：

```sql
-- SELECT: 全認証ユーザー
CREATE POLICY games_select_authenticated ON games
  FOR SELECT TO authenticated USING (true);

-- INSERT: 認証済みなら可能
CREATE POLICY games_insert_authenticated ON games
  FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);

-- UPDATE/DELETE: 作成者または管理者のみ
CREATE POLICY games_update_own ON games
  FOR UPDATE TO authenticated 
  USING (auth.uid() = created_by OR public.is_club_admin());
```

---

## トラブルシューティング

### Q: プレイを記録したが成績が更新されない

**A**: 以下を確認してください：
1. 選手名が正確に入力されているか（大文字小文字の区別）
2. 試合（game_id）が正しく設定されているか
3. ブラウザのコンソールにエラーが出ていないか

### Q: オーダー表でプレーヤーを追加できない

**A**: 以下を確認してください：
1. 打順（1-20の範囲）が入力されているか
2. 選手名が空白でないか
3. ポジションが入力されているか
4. 同じチームの同じ打順にプレーヤーがいないか（UNIQUE 制約）

### Q: 防御率が計算されない

**A**: 投手統計の更新に時間がかかる場合があります：
1. `pitcher_statistics` テーブルにデータが入っているか確認
2. `pitcher_career_stats` が自動集計されているか確認
3. 手動で計算式 `(自責点 / 投球イニング) × 9` で検証

---

## パフォーマンス最適化

### インデックス
```sql
CREATE INDEX games_game_date_idx ON games (game_date DESC);
CREATE INDEX games_status_idx ON games (status);
CREATE INDEX game_scores_game_id_idx ON game_scores (game_id);
CREATE INDEX game_lineups_game_id_idx ON game_lineups (game_id);
CREATE INDEX pitcher_statistics_game_id_idx ON pitcher_statistics (game_id);
CREATE INDEX equipment_history_item_created_idx 
  ON equipment_history (equipment_id, created_at DESC);
```

### 推奨クエリ最適化
1. 試合リスト取得時は `order('game_date', {ascending: false})` で最新順
2. オーダー表は `order('batting_order', {ascending: true})` で打順順
3. 交代履歴は `order('changed_at', {ascending: false})` で最新順

---

## 次のステップ

1. ✅ マイグレーション実行
   ```bash
   supabase migration up
   ```

2. ✅ コンポーネント確認
   - GameRecords.jsx が正常に動作するか
   - 試合リストが表示されるか
   - タブ切り替えが動作するか

3. ✅ App.jsx の統合確認
   - "game_records" タブが表示されるか
   - ハンバーガーメニューで試合記録ページに遷移できるか

4. 📋 テスト実施
   - 試合作成・編集・削除
   - プレイ記録と成績自動集計
   - オーダー表編集と交代記録

5. 🚀 本番デプロイ

---

## 参考資料

- [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md) - テーブル設計詳細
- [App.jsx](./src/App.jsx) - メインアプリケーション
- [Supabase ドキュメント](https://supabase.com/docs)

---

**作成日**: 2026-11-25  
**最終更新**: 2026-11-25
