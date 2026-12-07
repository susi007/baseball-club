# 野球クラブ管理システム - データベーススキーマ解説

## 概要
このドキュメントは、Supabase を使用した野球クラブ管理システムの全テーブルについて説明します。

---

## テーブル一覧

### 1. **income** - 収入管理
**目的**: 野球クラブの収入を記録・管理するテーブル

| カラム | 型 | 説明 |
|--------|-----|------|
| `id` | `bigint` | 主キー（自動採番） |
| `date` | `date` | 収入発生日 |
| `name` | `varchar(100)` | 収入源の名前（例：会費、スポンサー） |
| `amount` | `integer` | 金額（1 円以上） |
| `people` | `integer` | 関連人数（デフォルト：1、1 人以上） |

**制約**:
- `amount > 0`: 金額は必ず正の値
- `people > 0`: 人数は必ず 1 人以上

**権限設定**:
- **全認証ユーザー**: 閲覧可能
- **クラブ管理者のみ**: 追加・更新・削除可能

---

### 2. **inventory** - 物品在庫管理
**目的**: 野球用品や備品の在庫状況を記録するテーブル

| カラム | 型 | 説明 |
|--------|-----|------|
| `id` | `bigint` | 主キー（自動採番） |
| `date` | `date` | 記録日 |
| `name` | `varchar(100)` | 物品名（例：グローブ、ボール） |
| `category` | `varchar(50)` | カテゴリ（例：グローブ、グラウンド） |
| `amount` | `integer` | 物品の価格など（0 円以上） |
| `quantity` | `integer` | 個数（1 個以上） |
| `owner` | `varchar(100)` | 保有者・所有者名 |

**制約**:
- `amount >= 0`: 金額は非負
- `quantity > 0`: 個数は必ず 1 個以上

**権限設定**:
- **全認証ユーザー**: 閲覧可能
- **クラブ管理者のみ**: 追加・更新・削除可能

---

### 3. **club_admins** - クラブ管理者マスタ
**目的**: クラブの管理者を一元管理し、権限判定に使用

| カラム | 型 | 説明 |
|--------|-----|------|
| `id` | `bigint` | 主キー（自動採番） |
| `email` | `varchar(255)` | 管理者のメールアドレス（小文字で統一、ユニーク） |
| `created_at` | `timestamp with time zone` | 登録日時（デフォルト：UTC 現在時刻） |

**制約**:
- `email = lower(email)`: メールアドレスは常に小文字に統一
- `UNIQUE`: 同じメールアドレスは 1 度だけ登録可能

**初期データ**:
```
susi007garu@gmail.com
komesouta@gmail.com
tigertora7571@gmail.com
```

**権限設定**:
- **一般ユーザー**: 閲覧・操作不可（完全に隠蔽）
- **クラブ管理者のみ**: 管理者リストの操作可能

**関連機能**:
- `is_club_admin()` 関数で管理者判定

---

### 4. **profiles** - ユーザープロフィール
**目的**: 認証ユーザーのプロフィール情報を管理

| カラム | 型 | 説明 |
|--------|-----|------|
| `id` | `uuid` | 主キー（Supabase auth.users(id) への外部キー） |
| `nickname` | `varchar(30)` | ニックネーム（1 文字以上の必須項目） |
| `created_at` | `timestamp with time zone` | 作成日時（デフォルト：現在時刻） |

**制約**:
- `char_length(btrim(nickname)) > 0`: 空白のみのニックネームは不可
- `UNIQUE (lower(nickname))`: ニックネームは大文字小文字を区別せずユニーク
- 外部キー: ユーザー削除時に自動削除

**権限設定**:
- **全認証ユーザー**: 全員のニックネーム閲覧可能
- **本人のみ**: 自分のプロフィール追加・更新可能

---

### 5. **equipment_items** - 備品マスタ
**目的**: 野球チームの備品を管理（グローブ、バット、ボール等）

| カラム | 型 | 説明 |
|--------|-----|------|
| `id` | `bigint` | 主キー（自動採番） |
| `name` | `varchar(100)` | 備品名（ユニーク） |
| `category` | `varchar(50)` | カテゴリ（デフォルト：その他、例：グローブ、バット） |
| `changed_on` | `date` | 最後に変更・購入した日付 |
| `disposed_on` | `date` | 廃棄日（NULL = 現役、日付入力で廃棄済み） |

**制約**:
- `name UNIQUE`: 同じ備品は 1 つだけ

**権限設定**:
- **全認証ユーザー**: 閲覧のみ

**関連テーブル**:
- `equipment_assignments`: この備品の管理者・個数を記録
- `equipment_history`: この備品の変更履歴を記録

---

### 6. **equipment_assignments** - 備品割り当て
**目的**: 各備品がどの管理者に何個割り当てられているかを記録

| カラム | 型 | 説明 |
|--------|-----|------|
| `id` | `bigint` | 主キー（自動採番） |
| `equipment_id` | `bigint` | 備品 ID（equipment_items への外部キー、削除時に自動削除） |
| `manager` | `varchar(100)` | 管理者のニックネーム（1 文字以上） |
| `quantity` | `integer` | 管理数（1 個以上） |

**制約**:
- `char_length(btrim(manager)) > 0`: 管理者名は空白のみ不可
- `quantity > 0`: 個数は 1 個以上
- `UNIQUE (equipment_id, manager)`: 同じ備品で同じ管理者は 1 行だけ

**権限設定**:
- **全認証ユーザー**: 閲覧のみ

**関連データ検証**:
- `save_equipment_assignments()` 関数が呼ばれた時に manager が profiles テーブルに存在するか検証

---

### 7. **equipment_history** - 備品変更履歴
**目的**: 備品の割り当て変更や廃棄の履歴を追跡

| カラム | 型 | 説明 |
|--------|-----|------|
| `id` | `bigint` | 主キー（自動採番） |
| `equipment_id` | `bigint` | 備品 ID（equipment_items への外部キー） |
| `changed_on` | `date` | 変更日 |
| `before_state` | `jsonb` | 変更前の状態（JSON 配列で管理者と個数を記録） |
| `after_state` | `jsonb` | 変更後の状態（JSON 配列で管理者と個数を記録） |
| `changed_by` | `uuid` | 変更者のユーザー ID（null 可能） |
| `changed_by_nickname` | `varchar(30)` | 変更者のニックネーム（例：「初期登録」） |
| `change_type` | `varchar(20)` | 変更タイプ（`'assignment_change'` = 割り当て変更、`'disposal'` = 廃棄） |
| `created_at` | `timestamp with time zone` | 履歴作成日時（デフォルト：現在時刻） |

**制約**:
- `change_type IN ('assignment_change', 'disposal')`: 変更タイプは指定値のみ
- `created_at` インデックス: 検索性能向上のため equipment_id と created_at でインデックス作成

**権限設定**:
- **全認証ユーザー**: 閲覧のみ

**データ例**（before_state/after_state）:
```json
[
  {
    "manager": "田中太郎",
    "quantity": 2
  },
  {
    "manager": "佐藤花子",
    "quantity": 1
  }
]
```

---

### 8. **announcement** - お知らせ
**目的**: クラブ全体へのお知らせを 1 件管理（シングルトン的な設計）

| カラム | 型 | 説明 |
|--------|-----|------|
| `id` | `smallint` | 主キー（常に 1 に固定） |
| `content` | `text` | お知らせの内容（初期値：空文字） |

**制約**:
- `id = 1`: 常に id は 1 のみ（1 件だけ管理）

**権限設定**:
- **全認証ユーザー**: 閲覧可能
- **クラブ管理者のみ**: 内容の更新可能

---

## 🔐 Supabase auth スキーマのテーブル

### **auth.users** - Supabase 認証ユーザー
**目的**: Supabase が自動管理する認証ユーザー情報

> **注意**: このテーブルは Supabase により自動管理されており、SQL でのアクセスは限定的です。

| カラム | 型 | 説明 |
|--------|-----|------|
| `id` | `uuid` | 主キー（ユーザーの一意識別子） |
| `email` | `text` | メールアドレス |
| `email_confirmed_at` | `timestamp` | メール確認日時（null = 未確認） |
| `encrypted_password` | `text` | ハッシュ化されたパスワード |
| `raw_app_meta_data` | `jsonb` | アプリケーション用メタデータ（任意） |
| `raw_user_meta_data` | `jsonb` | ユーザー用メタデータ（任意） |
| `is_super_admin` | `boolean` | Supabase スーパー管理者フラグ |
| `created_at` | `timestamp` | 作成日時 |
| `updated_at` | `timestamp` | 更新日時 |
| `last_sign_in_at` | `timestamp` | 最後のログイン日時 |

**関連テーブル**:
- `public.profiles` が `auth.users(id)` を参照（ユーザー削除時に自動削除）
- `public.equipment_history` が `auth.users(id)` を参照（変更者情報）

**権限設定**:
- Supabase が自動管理（SQL からの直接操作は不可）
- JavaScript SDK でのみ操作可能（サインアップ、パスワード変更等）

**関連 Supabase 関数**:
- `auth.uid()`: 現在ログインしているユーザーの `id` を取得
- `auth.jwt()`: JWT トークンの情報を取得（メールアドレスなど）

---

### **auth.sessions** - 認証セッション
**目的**: Supabase の認証セッション管理（自動管理）

> **注意**: このテーブルも Supabase により自動管理されており、SQL からの直接操作はできません。

**概要**:
- ユーザーがログインしたときに自動作成
- アクセストークン・リフレッシュトークンを管理
- セッション有効期限の管理

---

### **auth.refresh_tokens** - リフレッシュトークン
**目的**: セッションの更新用トークン管理（自動管理）

> **注意**: Supabase が自動管理するため、SQL からの操作はできません。

**概要**:
- アクセストークンの更新に使用
- セッション期限切れ後の再ログインを不要にする

---

## Supabase 固有の機能と関数

### `auth.jwt()` - JWT トークン取得
```sql
SELECT auth.jwt() ->> 'email' AS email
```

**説明**: 現在のリクエストに含まれる JWT トークンから情報を抽出

**使用例**（setup.sql より）:
```sql
SELECT EXISTS (
    SELECT 1 
    FROM public.club_admins 
    WHERE email = lower(auth.jwt() ->> 'email')
);
```

**抽出可能な情報**:
- `'email'`: ユーザーのメールアドレス
- `'sub'`: ユーザー ID（`auth.uid()` と同じ）
- `'aud'`: オーディエンス（Supabase プロジェクト ID）
- `'iat'`/`'exp'`: トークン発行・有効期限時刻

---

### `auth.uid()` - 現在のユーザー ID 取得
```sql
SELECT auth.uid() AS current_user_id
```

**説明**: 現在のセッションのユーザー ID（uuid）を取得

**使用例**（setup.sql より）:
```sql
DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
CREATE POLICY profiles_insert_own ON public.profiles
    FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
```

**戻り値**:
- ログイン時: ユーザーの `uuid`
- ログアウト時: `NULL`

---

### `SECURITY DEFINER` - 関数権限昇格
```sql
CREATE FUNCTION public.is_club_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
    ...
$$;
```

**説明**: 関数の実行時に、定義者の権限で実行を行う

**メリット**:
- 一般ユーザーは `club_admins` テーブルへのアクセス権がなくても、
  `is_club_admin()` 関数を通じて管理者判定ができる
- RLS ポリシーでこの関数を使用することで、安全に権限チェックを実施

**セキュリティ設定**:
```sql
SET search_path = ''
```
検索パスを空にして、スキーマ修飾なしで不正にテーブルを参照されないようにする

---

## Supabase 認証フロー

```
┌─────────────┐
│   ユーザー   │
└──────┬──────┘
       │
       ├─ [1] メール・パスワードでサインアップ
       │
       ├─ [2] Supabase が auth.users に登録 & メール確認
       │
       ├─ [3] メール確認後、ログイン
       │
       ├─ [4] JWT トークン & セッション ID を発行
       │
       ├─ [5] クライアントがトークンを localStorage に保存
       │
       ├─ [6] API リクエストに Authorization ヘッダーでトークンを添付
       │
       ├─ [7] Supabase が JWT を検証
       │       └─ auth.uid() で現在のユーザー ID を取得
       │       └─ auth.jwt() で JWT 情報を取得
       │
       └─ [8] RLS ポリシーで行レベルのアクセス制御
```

---



## セキュリティ設定

### Row Level Security (RLS) 概要
すべてのテーブルで **RLS（行レベルセキュリティ）** が有効化されており、以下のルールが適用されます：

1. **デフォルト**: 匿名ユーザー（anon）・認証ユーザー（authenticated）ともに操作不可
   ```sql
   REVOKE ALL ON TABLE public.income, public.inventory, public.club_admins FROM anon, authenticated;
   ```

2. **ポリシー**: 明示的に許可したアクションのみ実行可能
   ```sql
   GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.income, public.inventory TO authenticated;
   ```

3. **RLS ポリシー**: テーブルごとに SELECT/INSERT/UPDATE/DELETE のルールを定義

### RLS ポリシーの種類

#### 1️⃣ **SELECT ポリシー** - 読み取り権限
```sql
DROP POLICY IF EXISTS income_select_authenticated ON public.income;
CREATE POLICY income_select_authenticated ON public.income
    FOR SELECT TO authenticated USING (true);
```
**意味**: 認証ユーザーなら全行を読み取り可能

#### 2️⃣ **INSERT ポリシー** - 書き込み権限
```sql
DROP POLICY IF EXISTS income_insert_admin ON public.income;
CREATE POLICY income_insert_admin ON public.income
    FOR INSERT TO authenticated WITH CHECK (public.is_club_admin());
```
**意味**: 認証ユーザーでも、`is_club_admin()` が true の場合のみ挿入可能

#### 3️⃣ **UPDATE ポリシー** - 更新権限
```sql
DROP POLICY IF EXISTS income_update_admin ON public.income;
CREATE POLICY income_update_admin ON public.income
    FOR UPDATE TO authenticated USING (public.is_club_admin()) WITH CHECK (public.is_club_admin());
```
**意味**: 
- `USING`: 更新対象の行が条件を満たす（現在の値で判定）
- `WITH CHECK`: 更新後の値が条件を満たす

#### 4️⃣ **DELETE ポリシー** - 削除権限
```sql
DROP POLICY IF EXISTS income_delete_admin ON public.income;
CREATE POLICY income_delete_admin ON public.income
    FOR DELETE TO authenticated USING (public.is_club_admin());
```
**意味**: 認証ユーザーでも、管理者のみ削除可能

#### 5️⃣ **ALL ポリシー** - 全操作
```sql
DROP POLICY IF EXISTS admins_all_policy ON public.club_admins;
CREATE POLICY admins_all_policy ON public.club_admins
    FOR ALL TO authenticated USING (public.is_club_admin()) WITH CHECK (public.is_club_admin());
```
**意味**: 管理者のみが club_admins テーブルへの全操作が可能（一般ユーザーは完全に隠蔽）

---

### 管理者判定関数 - `is_club_admin()`

```sql
CREATE OR REPLACE FUNCTION public.is_club_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER 
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 
        FROM public.club_admins 
        WHERE email = lower(auth.jwt() ->> 'email')
    );
$$;
```

**処理の流れ**:
1. JWT トークンからメールアドレスを抽出
2. 小文字に変換（club_admins テーブルでは小文字で統一）
3. club_admins テーブルで検索
4. 該当があれば `true`、なければ `false` を返す

**重要な設定**:
- `SECURITY DEFINER`: 関数定義者（通常はスーパー管理者）の権限で実行
  - 一般ユーザーは club_admins テーブルへのアクセス権がなくても、
    この関数を通じて管理者判定ができる
- `STABLE`: 同じ入力に対して常に同じ結果を返す（キャッシュ最適化）
- `SET search_path = ''`: セキュリティのため、明示的なスキーマ修飾を強制

**権限設定**:
```sql
REVOKE ALL ON FUNCTION public.is_club_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_club_admin() TO authenticated;
```
- 認証ユーザーのみが実行可能
- 匿名ユーザーは実行不可

---



## 権限マトリクス

| テーブル | 一般ユーザー | 管理者 |
|---------|-----------|------|
| **income** | 閲覧 | 閲覧・追加・更新・削除 |
| **inventory** | 閲覧 | 閲覧・追加・更新・削除 |
| **club_admins** | ✗ 見えない | 閲覧・追加・更新・削除 |
| **profiles** | 全員閲覧、自分のみ編集 | 自分のプロフィール編集 |
| **equipment_items** | 閲覧 | 閲覧 |
| **equipment_assignments** | 閲覧 | 閲覧 |
| **equipment_history** | 閲覧 | 閲覧 |
| **announcement** | 閲覧 | 閲覧・更新 |
| **games** | 閲覧・作成 | 閲覧・作成・他人の更新・削除 |
| **game_scores** | 閲覧・追加・更新・削除 | 同じ |
| **game_lineups** | 閲覧・追加・更新・削除 | 同じ |
| **game_lineup_changes** | 閲覧・追加 | 同じ |
| **pitcher_statistics** | 閲覧・追加・更新 | 同じ |
| **pitcher_career_stats** | 閲覧・更新 | 同じ |
| **batter_records** | 閲覧・追加・更新 | 同じ |
| **current_count** | 閲覧・更新 | 同じ |

---

## マイグレーション履歴

| ファイル | 説明 |
|---------|------|
| `20261105160000_create_club_tables.sql` | 初期テーブル（income, inventory, club_admins）とセキュリティ設定 |
| `20261110000000_create_user_profiles.sql` | ユーザープロフィール機能 |
| `20261111140000_create_equipment_management.sql` | 備品管理機能（equipment_items, equipment_assignments, equipment_history） |

---

## 主要な stored procedures/functions

### `save_equipment_assignments()`
**署名**: `save_equipment_assignments(p_equipment_id bigint, p_changed_on date, p_assignments jsonb)`

**目的**: 備品の管理者割り当てを一括保存し、変更履歴を記録

**処理フロー**:
1. ユーザーがログイン状態か確認
2. 廃棄されていない備品を取得（FOR UPDATE でロック）
3. 入力データの検証（日付、JSON 形式、管理者と個数の妥当性）
4. 管理者の重複チェック
5. 管理者が profiles テーブルに存在するか確認
6. 以前の割り当てと新しい割り当てを比較
7. 変更があれば `equipment_history` に記録
8. `equipment_assignments` テーブルを更新

**エラーハンドリング**: バリデーションに引っかかると EXCEPTION を発生させ、トランザクションはロールバック

---

## 設計のポイント

### 1. **グローバルなお知らせ管理**
- `announcement` テーブルは id が常に 1 に固定
- 複数のお知らせが必要な場合はテーブル設計の再検討が必要

### 2. **備品管理の履歴追跡**
- `equipment_history` で before_state/after_state を JSON で保存
- 誰が何をいつ変更したかを完全に追跡可能

### 3. **セキュリティ優先設計**
- RLS により行ごとのアクセス制御を厳密に実施
- 管理者リスト（club_admins）は一般ユーザーから完全に隠蔽
- すべての権限判定は `is_club_admin()` 関数で一元化

### 4. **在庫から備品マスタへの移行**
- 以前は `inventory` テーブルのみで管理
- 現在は `equipment_items`/`equipment_assignments` で構造化
- マイグレーション時に `inventory` データを新テーブルに自動移行

---

## 今後の拡張提案

1. **イベント/試合管理テーブル**
   - 試合予定、成績記録など

2. **給与/報酬管理**
   - 管理者への手当、賞金分配など

3. **メッセージングシステム**
   - 個別通知、グループチャットなど

4. **カレンダー/スケジュール**
   - 練習予定、備品点検日などの一元管理

---

## 試合記録管理テーブル（新機能）

### 9. **games** - 試合基本情報
**目的**: 試合の基本情報を記録（対戦相手、日付、スコア等）

| カラム | 型 | 説明 |
|--------|-----|------|
| `id` | `bigint` | 主キー（自動採番） |
| `game_date` | `date` | 試合日 |
| `home_team` | `varchar(100)` | ホームチーム名 |
| `away_team` | `varchar(100)` | アウェイチーム名 |
| `home_score` | `integer` | ホームチームの得点（0 以上） |
| `away_score` | `integer` | アウェイチームの得点（0 以上） |
| `status` | `varchar(20)` | 試合ステータス（`planning`, `in_progress`, `completed`, `cancelled`） |
| `play_started` | `boolean` | 記録開始済み、または開始状態を判定できない既存試合 |
| `created_at` | `timestamp with time zone` | 作成日時 |
| `created_by` | `uuid` | 作成者 ID（auth.users への外部キー） |
| `updated_at` | `timestamp with time zone` | 更新日時 |
| `updated_by` | `uuid` | 更新者 ID |

**権限設定**:
- **全認証ユーザー**: 閲覧・作成可能
- **作成者・管理者**: 更新・削除可能

---

### 10. **game_scores** - 各回の得点記録
**目的**: 試合の各イニングのスコア、ヒット数、エラー数を記録

| カラム | 型 | 説明 |
|--------|-----|------|
| `id` | `bigint` | 主キー |
| `game_id` | `bigint` | 試合 ID（games への外部キー） |
| `inning` | `integer` | イニング番号（1 以上） |
| `team` | `varchar(10)` | チーム（`home` または `away`） |
| `score` | `integer` | その回の得点（0 以上） |
| `hits` | `integer` | ヒット数（0 以上） |
| `errors` | `integer` | エラー数（0 以上） |

**制約**:
- `(game_id, inning, team)` ユニーク

---

### 11. **game_lineups** - オーダー表（打順情報）
**目的**: 試合のオーダー表（打順、選手名、ポジション）を管理

| カラム | 型 | 説明 |
|--------|-----|------|
| `id` | `bigint` | 主キー |
| `game_id` | `bigint` | 試合 ID |
| `team` | `varchar(10)` | チーム（`home` または `away`） |
| `batting_order` | `integer` | スタメンの打順（1〜9）、またはベンチの識別順（10 以降） |
| `player_name` | `varchar(100)` | 選手名（1 文字以上） |
| `position` | `varchar(50)` | ポジション（投手、捕手等） |
| `is_active` | `boolean` | アクティブ状態（true = プレー中、false = ベンチ） |
| `memo` | `text` | この試合のオーダーに付けるメモ |

**制約**:
- `(game_id, team, batting_order)` ユニーク

---

### 名前付きオーダーセット

`lineup_sets` は共有セットの一意な名前と作成者を保存し、`lineup_set_players` はスタメンとベンチの選手名・ポジションを保存する。認証済み部員が参照・作成できる。

`save_named_lineup_with_overwrite` は試合のオーダーと名前付きセットを同一トランザクションで保存する。認証済み部員は既存セットを上書きでき、`revision` によって競合を検出する。メモは試合のオーダーのみに保存する。`apply_lineup_set_with_bench` は対象チームのスタメンとベンチをセットに置き換え、同じ位置の選手が変わった場合はメモを消去し、セットにない選手を削除する。削除された選手の交代履歴は外部キーにより削除される。以前のスタメンのみのセットを適用すると、既存ベンチも削除される。

---

### 12. **game_lineup_changes** - 途中交代・ポジション変更履歴
**目的**: 途中交代やポジション変更の履歴を追跡

| カラム | 型 | 説明 |
|--------|-----|------|
| `id` | `bigint` | 主キー |
| `game_id` | `bigint` | 試合 ID |
| `lineup_id` | `bigint` | オーダー表 ID（game_lineups への外部キー） |
| `change_type` | `varchar(20)` | 変更タイプ（`substitute_in` = イン、`substitute_out` = アウト、`position_change` = ポジション変更） |
| `inning` | `integer` | 交代が発生した回（既存履歴は未記録の場合がある） |
| `inning_top` | `boolean` | 表裏（true = 表、false = 裏） |
| `previous_position` | `varchar(50)` | 変更前のポジション |
| `new_position` | `varchar(50)` | 変更後のポジション |
| `substitute_player_name` | `varchar(100)` | 代替選手名 |
| `changed_at` | `timestamp with time zone` | 変更日時 |
| `changed_by` | `uuid` | 変更者 ID |

---

### 13. **pitcher_statistics** - 投手成績（試合ごと）
**目的**: 試合ごとの投手成績（投球数、ボール、ストライク、防御率計算用）

| カラム | 型 | 説明 |
|--------|-----|------|
| `id` | `bigint` | 主キー |
| `game_id` | `bigint` | 試合 ID |
| `pitcher_name` | `varchar(100)` | 投手名 |
| `total_pitches` | `integer` | 投球数（自動計算） |
| `strikes` | `integer` | ストライク数 |
| `balls` | `integer` | ボール数 |
| `hits_allowed` | `integer` | 被安打数 |
| `runs_allowed` | `integer` | 失点 |
| `earned_runs` | `integer` | 自責点 |
| `innings_pitched` | `numeric` | 投球イニング数 |

**制約**:
- `(game_id, pitcher_name)` ユニーク

---

### 14. **pitcher_career_stats** - 投手通算成績
**目的**: 複数試合にまたがる投手の通算成績（防御率統計に使用）

| カラム | 型 | 説明 |
|--------|-----|------|
| `id` | `bigint` | 主キー |
| `pitcher_name` | `varchar(100)` | 投手名（ユニーク） |
| `total_games` | `integer` | 登板試合数 |
| `total_pitches` | `integer` | 通算投球数 |
| `total_strikes` | `integer` | 通算ストライク |
| `total_balls` | `integer` | 通算ボール |
| `total_hits_allowed` | `integer` | 通算被安打 |
| `total_runs_allowed` | `integer` | 通算失点 |
| `total_earned_runs` | `integer` | 通算自責点 |
| `total_innings_pitched` | `numeric` | 通算投球イニング |
| `updated_at` | `timestamp with time zone` | 更新日時 |

**防御率計算式**: `(自責点 / 投球イニング) × 9`

---

### 15. **batter_records** - 打者成績
**目的**: 試合ごとの打者成績（打数、安打、ホームラン等）

| カラム | 型 | 説明 |
|--------|-----|------|
| `id` | `bigint` | 主キー |
| `game_id` | `bigint` | 試合 ID |
| `player_name` | `varchar(100)` | 選手名 |
| `at_bats` | `integer` | 打数 |
| `hits` | `integer` | 安打数 |
| `singles` | `integer` | 単打 |
| `doubles` | `integer` | 二塁打 |
| `triples` | `integer` | 三塁打 |
| `home_runs` | `integer` | ホームラン |
| `rbis` | `integer` | 打点 |
| `strikeouts` | `integer` | 三振数 |
| `errors` | `integer` | エラー数 |

**制約**:
- `(game_id, player_name)` ユニーク

### 15-1. **batter_inning_records** - イニング別打席結果
**目的**: 試合ごとに、打者の打席結果をイニング単位で記録・表示

| カラム | 型 | 説明 |
|--------|-----|------|
| `id` | `bigint` | 主キー（打席結果の記録順） |
| `game_id` | `bigint` | 試合 ID |
| `team` | `text` | チーム区分（`home` / `away`） |
| `player_name` | `varchar(100)` | 打者名 |
| `inning` | `integer` | 打席時のイニング |
| `result` | `text` | 打席結果（打球方向を含む場合あり） |

打席結果の登録時に `batter_records.plate_appearances` への追記をトリガーとして保存します。機能追加前の打席記録にはイニング情報がないため、遡及登録されません。

---

### 16. **current_count** - 現在のカウント状況
**目的**: リアルタイムで現在の試合進行状況（ボール・ストライク・アウト数）を管理

| カラム | 型 | 説明 |
|--------|-----|------|
| `id` | `smallint` | 主キー（常に 1） |
| `game_id` | `bigint` | 試合 ID |
| `inning` | `integer` | イニング番号 |
| `is_top_inning` | `boolean` | 表/裏（true = 表） |
| `batter_name` | `varchar(100)` | バッター名 |
| `pitcher_name` | `varchar(100)` | ピッチャー名 |
| `balls` | `integer` | 現在のボール数（0-3） |
| `strikes` | `integer` | 現在のストライク数（0-2） |
| `outs` | `integer` | 現在のアウト数（0-2） |
| `updated_at` | `timestamp with time zone` | 更新日時 |

**用途**: UI でリアルタイム表示するためのキャッシュ

---

### 17. **runner_actions** - 走者の進塁記録
**目的**: 盗塁、ワイルドピッチ、パスボール、犠打による走者の進塁と成否を記録

| カラム | 型 | 説明 |
|--------|-----|------|
| `id` | `bigint` | 主キー |
| `game_id` | `bigint` | 試合 ID |
| `inning` | `integer` | 記録時のイニング |
| `is_top_inning` | `boolean` | 表/裏 |
| `team` | `varchar(10)` | 攻撃チーム |
| `runner_name` | `varchar(100)` | 走者名 |
| `from_base` | `varchar(10)` | 進塁前の塁 |
| `to_base` | `varchar(10)` | 進塁先の塁（犠打記録で使用） |
| `action_type` | `varchar(20)` | 盗塁、WP、パスボール、犠打 |
| `success` | `boolean` | 成功/失敗 |
| `created_at` | `timestamp with time zone` | 記録日時 |

---

## 🗂️ スキーマ構成図

```
Supabase Project
│
├─ auth スキーマ（Supabase が自動管理）
│  ├─ users              ← ユーザー認証情報
│  ├─ sessions           ← アクティブなセッション
│  └─ refresh_tokens     ← トークン更新用
│
└─ public スキーマ（このアプリが管理）
   ├─ 🎯 コアテーブル
   │  ├─ income                  ← 収入管理
   │  ├─ inventory               ← 在庫管理（レガシー）
   │  └─ announcement            ← お知らせ
   │
   ├─ 🔒 セキュリティ関連
   │  ├─ club_admins             ← 管理者マスタ
   │  └─ profiles                ← ユーザープロフィール（auth.users と連携）
   │
   ├─ 🏗️ 備品管理（新規）
   │  ├─ equipment_items         ← 備品マスタ
   │  ├─ equipment_assignments   ← 管理者割り当て
   │  └─ equipment_history       ← 変更履歴（auth.users と連携）
   │
   └─ 🔧 Functions & Procedures
      ├─ is_club_admin()                  ← 管理者判定（SECURITY DEFINER）
      └─ save_equipment_assignments()     ← 備品割り当て保存（SECURITY DEFINER）
```

---

## 🔄 データフロー例

### 例 1: 新規ユーザーサインアップ

```
[ユーザー]
    ↓
[フロントエンド: Auth.jsx]
    ↓
[Supabase JavaScript SDK]
    ├─ signUp({ email, password })
    ↓
[auth.users に新規登録]
    ├─ email_confirmed_at = NULL（未確認）
    ↓
[確認メール送信]
    ↓
[ユーザーがメール内のリンククリック]
    ├─ email_confirmed_at が設定される
    ↓
[profiles テーブルに自動登録？]
    └─ （アプリケーション側で profiles.insert() を呼び出す必要がある）
```

### 例 2: 管理者による収入記録

```
[管理者ユーザー]
    ↓
[フロントエンド]
    ├─ { date, name, amount, people } を入力
    ↓
[Supabase Client]
    └─ supabase.from('income').insert(data)
    ↓
[Supabase Server]
    ├─ JWT を検証 → auth.uid() を取得
    ├─ auth.jwt() ->> 'email' を取得
    ├─ RLS ポリシー income_insert_admin をチェック
    │  └─ is_club_admin() を実行
    │     └─ club_admins テーブルでメールを検索
    │        └─ 管理者ならば TRUE → INSERT 許可
    ├─ income テーブルに行を挿入
    ↓
[フロントエンド]
    └─ 画面を更新
```

### 例 3: 備品割り当てを更新

```
[管理者ユーザー]
    ↓
[フロントエンド: 備品管理画面]
    ├─ 管理者と個数を入力
    │  例: [ { manager: "田中太郎", quantity: 2 } ]
    ↓
[Supabase Client]
    └─ supabase.rpc('save_equipment_assignments', {
         p_equipment_id: 123,
         p_changed_on: '2026-11-25',
         p_assignments: [{ manager: "田中太郎", quantity: 2 }]
       })
    ↓
[save_equipment_assignments() 関数が実行]
    ├─ SECURITY DEFINER で実行されるため、管理者権限で実行
    ├─ auth.uid() で現在のユーザーを確認
    ├─ 入力データを検証
    │  ├─ p_assignments が有効な JSON 配列か
    │  ├─ manager が profiles テーブルに存在するか
    │  └─ quantity が 1 以上の整数か
    ├─ equipment_items をロック（FOR UPDATE）
    ├─ 以前の割り当てと比較
    ├─ equipment_assignments を更新
    ├─ equipment_history に変更を記録
    │  ├─ before_state: [ { manager: "佐藤花子", quantity: 1 } ]
    │  ├─ after_state: [ { manager: "田中太郎", quantity: 2 } ]
    │  ├─ changed_by: auth.uid()
    │  └─ changed_by_nickname: profiles テーブルから取得
    ↓
[フロントエンド]
    └─ 更新完了、履歴を表示
```

---

## 📊 テーブル関連図

```
auth.users (Supabase 自動管理)
    ↓ (references)
    ├─→ profiles (1対1)
    │   ├─ id (uuid, FK)
    │   └─ nickname
    │
    └─→ equipment_history (1対多)
        ├─ changed_by (uuid, FK)
        ├─ changed_by_nickname (denormalized copy)
        └─ ...


equipment_items (備品マスタ)
    ↓ (references)
    ├─→ equipment_assignments (1対多)
    │   ├─ equipment_id (FK)
    │   ├─ manager (varchar)
    │   └─ quantity
    │
    └─→ equipment_history (1対多)
        ├─ equipment_id (FK)
        ├─ before_state (jsonb)
        ├─ after_state (jsonb)
        └─ ...


inventory (レガシー在庫テーブル)
    ├─ マイグレーション時に equipment_items へデータ転送
    └─ 現在も参考用に保持


club_admins (管理者マスタ)
    └─ email
        └─ auth.users.email と照合
            └─ is_club_admin() 関数が参照
```

---

## 🛡️ セキュリティの層

| 層 | 実装 | 説明 |
|----|------|------|
| **1. 認証層** | JWT トークン | Supabase が JWT で本人確認 |
| **2. 行レベルセキュリティ** | RLS ポリシー | 各テーブルでクエリが実行可能かチェック |
| **3. 関数権限昇格** | SECURITY DEFINER | 一般ユーザーが直接アクセスできないテーブルへの操作を安全に実現 |
| **4. データ検証** | PL/pgSQL 関数 | save_equipment_assignments() で複雑なビジネスロジックを検証 |
| **5. 監査ログ** | equipment_history | 誰がいつ何を変更したかを記録 |

---

## 🚀 開発時の注意点

### ✅ DO（推奨）

1. **認証が必要な操作は RLS で保護**
   ```sql
   CREATE POLICY ... FOR INSERT ... WITH CHECK (auth.uid() IS NOT NULL);
   ```

2. **複雑な権限判定は関数化する**
   ```sql
   CREATE OR REPLACE FUNCTION public.is_club_admin() SECURITY DEFINER ...
   ```

3. **audit_log テーブルで操作を記録**
   ```sql
   INSERT INTO equipment_history (...) VALUES (...)
   ```

4. **外部キー制約を活用**
   ```sql
   REFERENCES auth.users(id) ON DELETE CASCADE
   ```

### ❌ DON'T（非推奨）

1. ❌ **RLS なしでテーブルを公開**
   - 一般ユーザーが権限なくアクセス可能になる

2. ❌ **SQL に admin メールアドレスをハードコード**
   ```sql
   -- 悪い例
   WHERE email = 'admin@example.com'
   -- 良い例（現在の実装）
   WHERE email = lower(auth.jwt() ->> 'email')
   ```

3. ❌ **クライアント側だけで権限チェック**
   - サーバー側（RLS/関数）での検証が必須

4. ❌ **パスワードやシークレットをメタデータに保存**
   ```sql
   -- 悪い例
   raw_user_meta_data: { password: "secret123" }
   -- Supabase が暗号化して保存するため、追加シークレットは不要
   ```

---

## 📝 よくある質問

### Q1: `auth.users` テーブルに直接行を挿入できますか？

**A**: いいえ。`auth.users` は Supabase が自動管理するため、SQL からの直接操作はできません。
サインアップは JavaScript SDK で行います：

```javascript
const { data, error } = await supabase.auth.signUp({
  email: 'user@example.com',
  password: 'password123'
});
```

---

### Q2: `auth.uid()` が NULL を返すのはなぜ？

**A**: ユーザーがログインしていないか、JWT トークンが無効な場合です。
RLS ポリシーでチェック：

```sql
IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'ログインが必要です。';
END IF;
```

---

### Q3: `is_club_admin()` と `auth.uid()` の違いは？

**A**:
- `auth.uid()`: 現在のユーザー ID（uuid）を取得
- `is_club_admin()`: 現在のユーザーが管理者かどうかを判定（boolean）

---

### Q4: `club_admins` テーブルが一般ユーザーに見えない理由は？

**A**: 以下の設定により完全に隠蔽：

```sql
REVOKE ALL ON TABLE public.club_admins FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.club_admins TO authenticated;

CREATE POLICY admins_all_policy ON public.club_admins
    FOR ALL TO authenticated USING (public.is_club_admin()) WITH CHECK (public.is_club_admin());
```

- 一般ユーザーは `club_admins` への SELECT 権限がない
- RLS ポリシーで管理者のみの操作に限定

---

### Q5: 新しい管理者を追加するには？

**A**: `club_admins` テーブルに行を挿入（管理者のみ可能）：

```sql
INSERT INTO public.club_admins (email) 
VALUES ('newemail@example.com')
ON CONFLICT (email) DO NOTHING;
```

または Supabase ダッシュボード → SQL Editor でも可能

---

## 🚀 実装済み機能

### 試合記録機能
試合記録ページは以下の機能を提供します：

**スコアボードページ**:
- 各チームの各イニングの得点表示
- ヒット数・エラー数の集計
- 現在のカウント表示（ボール・ストライク・アウト）
- プレイ入力（ゴロ、飛、ヒット n塁打、ホームラン等）
- 打者成績の自動集計（打数、安打、ホームラン等）

**オーダー表ページ**:
- 打順の設定・管理
- ポジション設定
- 途中交代の記録
- ベンチ管理（ポジション変更の履歴追跡）

**試合管理**:
- 試合リストの表示（日付、対戦相手、スコア）
- 試合の新規作成
- 試合の削除
- 試合ステータス管理（計画中、進行中、完了、キャンセル）

**UI/UX**:
- 支出管理リスト左側にハンバーガーメニュー（☰）ボタン追加
- タブで「スコアボード」「オーダー表」に切り替え可能

---

## 🔄 今後の拡張提案

### 短期（1-2 ヶ月）

1. **スコアボード拡張**
   - 走塁情報（盗塁、牽制アウト等）
   - 投手交代の記録
   - 失点の詳細記録

2. **投手統計の自動計算**
   - 防御率計算の完全自動化
   - 通算成績（pitcher_career_stats）への自動集計

3. **試合データの統計レポート**
   - 試合ごとのサマリーレポート
   - 選手別統計（複試合の通算成績）
   - チーム成績の集計

### 中期（3-6 ヶ月）

1. **イベント/試合管理テーブル**
   - 試合予定、成績記録システムの統合
   - カレンダービュー

2. **給与/報酬管理**
   - 管理者への手当、賞金分配
   - 試合出場者の成績に基づく集計

3. **メッセージングシステム**
   - 個別通知、グループチャット
   - 試合情報の自動配信

### 長期（6+ ヶ月）

1. **分析・予測機能**
   - ピッチャーと打者の対戦成績分析
   - チーム成績の傾向分析

2. **モバイル対応**
   - iOS/Android アプリ化
   - オフライン記録機能

3. **外部連携**
   - 試合データの Web サイト自動配信
   - SNS 投稿自動化

---

**最終更新**: 2026-11-25

