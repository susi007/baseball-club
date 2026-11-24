# Baseball Club React App

野球クラブの収入・備品を管理するReactアプリです。データの保存とログインにはSupabaseを使用します。

## 主な変更内容

- ヘッダーとサマリーの間にお知らせを1件表示します。管理者のみ編集でき、空欄で保存すると非表示になります。
- 収入に名目を登録・表示できるようにしました。
- 支出一覧に「立替」または「清算済み」を表示し、管理者は循環矢印付きのボタンでステータスを切り替えられます。
- 支出一覧はステータス（すべて・立替・清算済み）で絞り込めます。
- 支出合計と残高には「清算済み」の支出のみを計上します。
- 練習球・公認球は支出登録時に1単位あたりの球数を入力し、購入数を実球数として計上します。備品管理では単位数や換算式ではなく、管理者ごとの実球数のみを管理します。
- ボール数の初期値は1球/単位です。新たな購入分は支出登録で追加し、球数を減らす場合は廃棄機能を使います。
- 球カテゴリの支出登録時は確認ウィンドウで1単位あたりの球数を入力します。同じ備品名には共通の球数/単位が適用されます。
- 備品は廃棄時に管理者と個数（ボールは球数）を指定でき、選択した管理者の割当から差し引かれます。残数がある間は備品一覧に表示されます。
- 備品の管理者・個数の変更では、割当数の合計を変更前の合計と一致させてください。備品数を減らす場合は廃棄機能を使います。
- 備品をすべて廃棄すると、その備品の変更履歴も消去されます。同じ名前で再登録した場合は新しい履歴として管理します。
- 収入・支出一覧は登録日が新しい順、備品管理一覧は変更日が新しい順に表示します。
- 収入と支出の登録・編集・削除は管理者のみ可能です。備品の管理者・個数の変更はログインユーザーが行え、変更履歴を確認できます。
- 新しいメンバーは管理者がログアウトボタンの下の「メンバーを招待」ボタンからフォームを開いて招待します。招待時に「一般メンバー」または「管理者」を選択できます。一般ユーザーの新規登録は無効です。
- 収入・支出・備品の管理情報はSupabase Databaseに保存します。同じ備品名はまとめて管理し、購入者別の初期個数を管理者別に振り分けられます。備品は廃棄確認後に一覧から非表示になり、変更履歴は廃棄時に消去されます。
- 公開URL:  https://baseball-club.vercel.app/
- GitHubの`main`ブランチへの変更はVercelからデプロイされます。

## 初回設定

1. **新規のSupabaseプロジェクト**では、SQL Editorで`supabase/setup.sql`を一度だけ実行します。このファイルは下記のmigrationを依存順にまとめたものです。
2. **既存プロジェクト**では`setup.sql`を実行せず、`supabase/migrations/`から未適用のSQLだけを、ファイル名の日時順に適用します。適用済みのmigrationは再実行しないでください。これらのファイルは適用履歴として保持します。
   廃棄済み備品の過去履歴を消去する更新は、`supabase/migrations/20261112131000_clear_equipment_history_on_disposal.sql`です。
   ボール以外の備品も管理者別に数量を指定して廃棄する更新は、`supabase/migrations/20261112140000_dispose_equipment_by_manager_quantity.sql`です。
   管理者への割当合計を維持する更新は、`supabase/migrations/20261117000000_preserve_equipment_assignment_totals.sql`です。
   お知らせ機能を追加する更新は、`supabase/migrations/20261117010000_create_announcement.sql`です。
3. `supabase/migrations/admin_acount_operation.sql`は管理者の追加・削除・確認用の例であり、初期セットアップには含めません。必要な操作だけをSQL Editorで実行してください。
4. このフォルダで`.env.example`を`.env.local`にコピーし、SupabaseプロジェクトのURLとPublishable Keyを設定します。
   ```dotenv
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
   ```

5. Supabase Authenticationで、アプリの公開URLをSite URLおよびRedirect URLsに設定し、一般ユーザーの新規登録を無効にします（Authentication > Settings の **Allow new users to sign up** をオフ）。招待されたアカウントはメール内の招待リンクから登録を完了します。
6. Supabase Dashboardの **Authentication > Email Templates** で、**Magic Link** テンプレートの本文を確認コードを含む内容に変更します。既定のリンク用 `{{ .ConfirmationURL }}` は使わず、`{{ .Token }}` を表示してください。たとえば本文を次のようにします。

   ```html
   <h2>ログイン確認コード</h2>
   <p>確認コード: {{ .Token }}</p>
   ```

   メールプロバイダーの **Confirm email** が有効な場合は、**Confirm signup** テンプレートの本文も `supabase/templates/confirm_signup.html` の内容に変更してください。このテンプレートにはURLを含めず、確認コードだけを表示します。Supabase Dashboardのテンプレート設定はVercelへのデプロイでは反映されないため、Dashboardでも設定してください。設定後、ログイン画面でメールに届いた6桁のコードを入力します。
7. Supabase Dashboardの **Authentication > Email Templates > Invite user** で招待メールの本文を設定し、招待URL（`{{ .ConfirmationURL }}`）が含まれることを確認します。
8. Edge Functionの招待後の遷移先を設定してデプロイします。`INVITE_REDIRECT_URL`にはアプリの公開URLを指定し、そのURLをAuthenticationのRedirect URLsにも登録します。
   ```sh
   supabase link --project-ref <project-ref>
   supabase secrets set INVITE_REDIRECT_URL=https://baseball-club.vercel.app
   supabase functions deploy invite-member
   ```
   Edge Functionに必要なSupabase URLとService Role KeyはSupabaseが提供します。Service Role Keyをアプリの環境変数やフロントエンドコードに設定しないでください。
9. 初期管理者はSupabase Dashboardの **Authentication > Users > Invite user** から招待します。`setup.sql`に登録済みの初期管理者メールアドレスと一致することを確認してください。初期管理者がログインした後は、ログアウトボタンの下の「メンバーを招待」から招待できます。初期管理者の変更・確認例は`supabase/migrations/admin_acount_operation.sql`を参照してください。過去に作成された未承認アカウントがある場合は、Dashboardで確認し、参加を許可しないユーザーを無効化または削除してください。新規登録を無効にしても、既存アカウントは自動では無効になりません。

## ローカルでの起動

Node.jsとnpmをインストールし、`.env.local`を設定した後、このフォルダで実行します。

```sh
npm install
npm run dev
```

本番ビルドの確認には次を実行します。

```sh
npm run lint
npm run build
```

## Vercelへのデプロイ

VercelプロジェクトはGitHubリポジトリ`susi007/baseball-club`の`main`ブランチに接続し、Root Directoryを`WebApp/React/baseball-app`に設定します。Build Commandは`npm run build`、Output Directoryは`dist`です。Vercelの環境変数に`VITE_SUPABASE_URL`と`VITE_SUPABASE_PUBLISHABLE_KEY`をProductionおよびPreview向けに設定してください。

## データ移行について

Migrationはテーブルと権限設定を作成します。従来のローカルPostgreSQLに保存されているデータは自動移行されないため、必要な場合は別途エクスポート・インポートしてください。
