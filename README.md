# dm-training-data

OpenStreetMap の Overpass API から条件指定で事業所候補を取得し、会社名・住所を正規化して CSV にまとめる研修用ディレクトリです。最後の法人番号照合は、国税庁法人番号公表サイトの画面検索を少量検証用にブラウザ実行できます。

## 作業前に見るもの

1. `develop-work/AGENTS.md`
2. `develop-work/be-the-actress/README.md`
3. このREADME

## ディレクトリ

```text
dm-training-data/
├── data/
│   ├── raw/
│   ├── processed/
│   └── output/
├── scripts/
│   ├── fetch-overpass.ts
│   ├── normalize-company.ts
│   └── export-csv.ts
├── README.md
├── package.json
└── .gitignore
```

## セットアップ

```bash
npm install
npx playwright install chromium
```

## 使い方

1. OpenStreetMap データを取得する

```bash
npm run fetch -- --bbox 35.651,139.692,35.733,139.809 --tag office=company --tag shop=beauty
```

2. 会社名・住所などを正規化する

```bash
npm run normalize
```

3. CSV に出力する

```bash
npm run export -- --lookup none
```

国税庁法人番号公表サイトでブラウザ照合する場合:

```bash
npm run export -- --lookup browser --limit 10
```

画面を表示しながら確認したい場合:

```bash
npm run export -- --lookup browser --limit 10 --headed
```

## Codex / Claude Code カスタマイズ用プロンプト

このディレクトリをAIエージェントで改修する場合は、下のプロンプトをそのまま貼って使えます。作業対象は `develop-work/be-the-actress/dm-training-data/` に限定してください。

### 取得条件を変える

```text
develop-work/be-the-actress/dm-training-data/ を対象に、OpenStreetMapの取得条件をカスタマイズしてください。

やりたいこと:
- bboxを任意の地域に変更しやすくする
- --tag を複数指定できる現在の仕様は維持する
- READMEに具体例を追加する
- 実行確認として npm run fetch、npm run normalize、npm run export -- --lookup none を小さい範囲で実行する

既存の scripts/fetch-overpass.ts の設計を優先し、大きな作り直しは避けてください。
```

### CSV列を増やす

```text
develop-work/be-the-actress/dm-training-data/ を対象に、CSV出力列を追加してください。

追加したい列:
- OSMタグの業種分類
- OSMのbrand/operator
- Google検索など外部調査用の検索キーワード

scripts/normalize-company.ts で正規化データに項目を追加し、scripts/export-csv.ts でCSVに出してください。
READMEのCSV列一覧も更新し、tsc --noEmit と npm run export -- --lookup none で検証してください。
```

### 国税庁ブラウザ照合の精度を上げる

```text
develop-work/be-the-actress/dm-training-data/ を対象に、国税庁法人番号公表サイトのブラウザ照合精度を改善してください。

改善方針:
- 検索結果の先頭候補だけでなく、候補一覧から会社名と住所の近さでスコアリングする
- match_status を exact / likely / candidate / not_found のように分ける
- 大量アクセスにならないよう --limit と --delay-ms は維持する
- ブラウザ照合は研修・少量検証用途である注意書きをREADMEに残す

npm run export -- --lookup browser --limit 1 --delay-ms 500 と tsc --noEmit で検証してください。
```

### 公式Web-API利用に切り替える

```text
develop-work/be-the-actress/dm-training-data/ を対象に、国税庁法人番号システムWeb-APIを使った照合モードを追加してください。

要件:
- .env の HOUJIN_API_APP_ID を読む
- --lookup api を追加し、既存の --lookup none / browser は維持する
- API利用規約と出典表示に関する注意をREADMEに追記する
- APIキーや取得データをGit管理しない
- 短時間の大量アクセスを避けるため --limit と --delay-ms を維持する

実際のAPI呼び出しができない場合は、環境変数未設定時のエラー処理とモック可能な関数分割まで実装し、tsc --noEmit で検証してください。
```

## 入出力

- `data/raw/osm-*.json`: Overpass API の生データ
- `data/processed/companies.json`: CSV 出力前の正規化済みデータ
- `data/output/companies.csv`: 最終CSV

CSV列:

- `source_id`
- `osm_type`
- `osm_id`
- `name`
- `address`
- `postcode`
- `phone`
- `website`
- `lat`
- `lon`
- `corporate_number`
- `houjin_name`
- `houjin_address`
- `match_status`
- `match_source`

## 注意

国税庁法人番号公表サイトには法人番号システム Web-API があり、法人名で基本3情報を取得できます。Web-APIの利用にはアプリケーションIDが必要です。また、利用規約では短時間の大量アクセスなど、運用に支障を与える行為が禁止されています。ブラウザ照合は研修・少量検証用途に留め、実運用では公式Web-APIまたは基本3情報ダウンロードの利用を検討してください。

参考:

- https://www.houjin-bangou.nta.go.jp/webapi/
- https://www.houjin-bangou.nta.go.jp/webapi/riyokiyaku.html

このリポジトリの出力を外部サービスとして提供する場合は、国税庁法人番号システムWeb-API機能利用規約の出典表示・免責表示を確認してください。
