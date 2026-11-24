# Baseball Club

野球クラブの収入・支出・備品を管理するWebアプリです。ローカルPostgreSQLを使うJavaScript版と、Supabaseを使うReact版があります。

- 公開中のReact版: <https://baseball-club.vercel.app/>
- React版はSupabase Authでログインし、収入・支出・備品データをSupabase Databaseに保存します。
- JavaScript版はローカルのPostgreSQLにデータを保存します。Supabaseは編集者の認証に使用します。React版とは別のデータベースです。

## フォルダー構成

| パス | 内容 |
| --- | --- |
| `WebApp/JavaScript/baseball` | HTML・CSS・JavaScriptとExpressで作ったローカル版 |
| `WebApp/React/baseball-app` | React・Vite・Supabaseを使うアプリ |
| `design-system-example-components-react-main/design-system-example-components-react-main` | デジタル庁デザインシステムのReactコンポーネントサンプル |

## JavaScript版（ローカルPostgreSQL）

### 準備

Node.js、npm、PostgreSQL、pgAdminを用意します。

1. pgAdminで`baseballApp`データベースを作成します。
2. `WebApp/JavaScript/baseball/SQL/SQL.sql`をそのデータベースで実行し、テーブルを作成します。
3. `WebApp/JavaScript/baseball/.env.example`を同じフォルダーに`.env`としてコピーし、値を設定します。

   ```dotenv
   DB_PASSWORD=your-postgres-password
   SUPABASE_URL=https://your-project.supabase.co
   SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
   ```

   `DB_PASSWORD`にはローカルPostgreSQLのパスワードを設定します。SupabaseのURLとPublishable Keyは、編集操作の認証に使います。秘密鍵やService Role Keyは設定しないでください。

### 起動

```powershell
cd WebApp\JavaScript\baseball
npm install
node server.js
```

サーバー起動後、`WebApp/JavaScript/baseball/index.html`をブラウザーで開きます。APIサーバーは`http://localhost:3000`で起動します。PostgreSQLの接続先は`server.js`で設定されています（データベース名`baseballApp`、ユーザー`postgres`、ポート`54327`）。

## React版（Supabase）

### 主な機能

- お知らせを1件表示でき、管理者が編集します。空欄で保存すると非表示になります。
- 収入に名目を記録できます。収入・支出一覧は登録日の新しい順、備品管理一覧は変更日の新しい順に表示します。
- 支出一覧は「すべて・立替・清算済み」で絞り込めます。支出合計と残高には清算済みの支出だけが計上されます。
- 備品は同じ名前のものをまとめて管理し、管理者ごとの割当と変更履歴を確認できます。管理者・個数を変更するときは割当数の合計を維持してください。数を減らす場合は廃棄機能を使います。
- 練習球・公認球は単位あたりの球数を購入時に指定し、実球数で管理します。同じ備品名には共通の球数/単位が適用されます。球数を減らす場合は廃棄機能を使います。
- 備品は廃棄時に管理者と個数（ボールは球数）を指定します。残数がある間は一覧に残り、すべて廃棄すると変更履歴も消去されます。同じ名前で再登録した場合は新しい履歴として扱います。
- 収入・支出の登録、編集、削除は管理者のみ可能です。備品の管理者・個数の変更はログインユーザーが行えます。
- 新しいメンバーは管理者が「メンバーを招待」から招待し、「一般メンバー」または「管理者」の権限を指定します。一般ユーザーの新規登録は無効にします。

### データ保存と権限

収入・支出・備品の管理データはSupabase Databaseに保存されます。管理者判定はSupabaseの`is_club_admin()`関数とRLSポリシーで行います。

### 初回設定

Supabase CLIを使う操作には、あらかじめCLIをインストールしてください。

1. **新しいSupabaseプロジェクト**では、SQL Editorで`WebApp/React/baseball-app/supabase/setup.sql`を一度だけ実行します。これはmigration一式を依存順にまとめた初期設定用SQLです。
2. **既存プロジェクト**では`setup.sql`を実行せず、`WebApp/React/baseball-app/supabase/migrations/`から未適用のSQLだけをファイル名の日時順に適用します。適用済みmigrationは再実行しないでください。
3. `WebApp/React/baseball-app/.env.example`を`.env.local`にコピーし、SupabaseプロジェクトのURLとPublishable Keyを設定します。

   ```dotenv
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
   ```

4. Supabase AuthenticationのSite URLとRedirect URLsにアプリのURLを設定し、一般ユーザーの新規登録を無効にします。新しいメンバーは管理者からの招待で登録します。
5. Authenticationのメールテンプレートを設定します。
   - **Magic Link**: `{{ .ConfirmationURL }}`ではなく`{{ .Token }}`を表示し、ログイン画面で6桁の確認コードを入力できるようにします。
   - メールプロバイダーのConfirm emailが有効な場合、**Confirm signup**も`WebApp/React/baseball-app/supabase/templates/confirm_signup.html`の内容に合わせます。
   - **Invite user**: 招待リンク`{{ .ConfirmationURL }}`を含めます。
6. 招待機能を使う場合はEdge Functionのリダイレクト先を設定してデプロイします。指定したURLはAuthenticationのRedirect URLsにも追加してください。

   ```powershell
   cd WebApp\React\baseball-app
   supabase link --project-ref your-project-ref
   supabase secrets set INVITE_REDIRECT_URL=https://baseball-club.vercel.app
   supabase functions deploy invite-member
   ```

   SupabaseのService Role KeyはEdge Function内でのみ使用し、アプリの環境変数やフロントエンドコードに設定しないでください。
7. 初期管理者は`setup.sql`に設定されています。管理者の追加・削除・確認方法は`WebApp/React/baseball-app/supabase/migrations/admin_acount_operation.sql`を参照してください。このSQLは例を含むため、必要な操作だけを実行してください。

Supabase Dashboardで設定したメールテンプレートやAuthenticationの設定は、アプリのデプロイでは変更されません。初期設定時にDashboard側も確認してください。

### ローカル起動・確認

```powershell
cd WebApp\React\baseball-app
npm install
npm run dev
```

品質確認と本番ビルドには次を実行します。

```powershell
npm run lint
npm run build
```

### Vercelへのデプロイ

VercelプロジェクトをGitHubリポジトリ`susi007/baseball-club`の`main`ブランチに接続し、次のように設定します。

- Root Directory: `WebApp/React/baseball-app`
- Build Command: `npm run build`
- Output Directory: `dist`
- ProductionおよびPreview環境変数: `VITE_SUPABASE_URL`、`VITE_SUPABASE_PUBLISHABLE_KEY`

`main`ブランチへの変更はVercelからデプロイされます。

### 利用上の注意

- 収入は「人数 × 1人あたりの金額」で計算されます。臨時収入など人数が1人の場合は、人数を`1`にします。
- 必須項目をすべて入力して登録してください。
- 備品名・カテゴリは正確に入力し、所有者は名字で記録します。実物のない利用料などは、所有者欄に支払った人を記録します。
- 原則として月ごとの集金を立て替えず、未払いの人は次回集金します。立替や未払いが発生した場合は集金人数に含めず、別枠の収入として記録し、後から確認できるようにします。
- 備品を減らす場合は、割当数を直接変更するのではなく廃棄機能を使います。備品をすべて廃棄すると変更履歴も消去されます。

従来のJavaScript版のPostgreSQLデータはReact版へ自動移行されません。必要な場合は別途エクスポート・インポートしてください。

## デジタル庁デザインシステムのコンポーネントサンプル

`design-system-example-components-react-main/design-system-example-components-react-main`は、デジタル庁デザインシステムのReactコンポーネントサンプルです。野球クラブアプリ本体とは別のコードです。

- 上流リポジトリ: <https://github.com/digital-go-jp/design-system-example-components-react>
- Storybook: <https://design.digital.go.jp/dads/react/>
- React 19、TypeScript、Tailwind CSS v3を使用し、デザイントークン用に`@digital-go-jp/tailwind-theme-plugin`を使います。
- ローカルでStorybookを起動する場合は対象フォルダーで`npm install`後、`npm run storybook`を実行します（`http://localhost:6006`）。
- React 18で利用する際の変更点は、対象フォルダーの`docs/using-with-react-v18.md`を参照してください。
- サンプルコードのライセンスはMITです。
