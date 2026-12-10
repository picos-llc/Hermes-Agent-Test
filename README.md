# 聴くだけ合格！音声学習プラットフォーム (`Hermes-Agent-Test`)

資格試験の学習内容を「ながら聴き」でインプットできる、スマホ最適化の静的 Web オーディオプレイヤーです。
GitHub Pages 上でそのまま動作し、複数の資格・単元を JSON と音声ファイルの追加だけで拡張できる 2層ナビゲーション設計になっています。

- **公開 URL**: https://picos-llc.github.io/Hermes-Agent-Test/

---

## 主な機能

- **2層ナビゲーション（資格 × 単元）**: `public/data/courses.json` の `categories` → `courses` を追加するだけで資格・単元を増設可能
- **再生速度コントロール**: デフォルト `1.15x`（`0.8x / 1.0x / 1.15x / 1.25x / 1.5x / 1.75x / 2.0x` をワンタップ切替、`localStorage` に保存）
- **シームレス連続再生**: パート終了時に自動で次パート（解説 → 章末クイズ → 次の章 → 次の単元）へ遷移（ON/OFF 可）
- **バックグラウンド閲覧対応**: 音声を再生しながら別単元タブを閲覧しても再生状態や表示が混同しない分離設計
- **ながら聴き支援**: 15秒戻し / 15秒送り、Media Session API によるロック画面・イヤホン操作対応、単元末尾の「次の単元へ進む」リンク
- **資格別 URL ルーティング（HashRouter）**: `#/sonpo`・`#/awamori-meister` のように資格ごとに固有 URL を持ち、直接シェアやブラウザの戻る/進むに対応（資格切替時はプレイヤーも自動で新資格の先頭へ切り替え）
- **ハンバーガーメニュー（資格切替＆テーマ設定）**: ヘッダー右上のメニューから対象資格（損保一般試験 / 泡盛マイスター）とカラーテーマ（ブルー・グリーン・ピンク）を切り替え可能（`localStorage` に保存）
- **PWA（ホーム画面追加・オフライン対応）**: `vite-plugin-pwa` によりホーム画面アイコン・`manifest.webmanifest`・Service Worker（静的アセットと MP3 音声のキャッシュ）に対応
- **進捗管理・要点確認・原稿同期（Whisper）**: 単元×パートごとの聴了チェック＆進捗率を `localStorage` に保存。下部固定プレイヤーから「要点」パネルと「原稿」ボトムシート（重要語句の太字強調、Whisper でインデックス化した文単位の現在位置ハイライト＆中央自動スクロール、手動スクロール時は 5 秒間ユーザー優先）を開閉可能

---

## 収録コンテンツ

### 第1弾：損害保険募集人一般試験（全5区分・23章・92パート）

1. **基礎単位**（全7章・28パート）：保険の仕組み、用語、保険業法、禁止行為、告知義務・クーリングオフ、関連法令、自賠責・地震保険
2. **自動車保険単位**（全4章・16パート）：自賠責との違い、対人/対物賠償、人身傷害・搭乗者傷害、車両保険（一般/エコノミー）、ノンフリート等級、特約
3. **火災保険単位**（全4章・16パート）：建物/家財・明記物件、火災・風水雪災・失火責任法、水災要件、地震保険の詳細・割引
4. **傷害疾病保険単位**（全4章・16パート）：傷害の3要件（急激・偶然・外来）、熱中症、普通/家族/交通事故傷害、国内旅行 vs 海外旅行、医療・がん90日待機・所得補償
5. **重要用語チェック**（全4章・16パート）：保険者・無効/取消・解除/失効・告知/通知義務・代位・ソルベンシー・マージン比率・契約者保護機構の一問一答＆聞き流し

### 第2弾：沖縄県知事認証 泡盛マイスター（全4区分・11章・33パート）

1. **定義・製造法**（全3章・9パート）：単式蒸留焼酎の定義、タイ米と黒麹菌、全麹仕込み・常圧蒸留、古酒（クース）の表示基準
2. **古酒・酒器・蔵元**（全3章・9パート）：古酒の熟成と仕次ぎ、南蛮甕、カラカラ・抱瓶・嘉瓶などの伝統酒器、県内酒造所エリアと花酒
3. **歴史・食文化・世界の酒**（全3章・9パート）：シャムからの伝来と首里三箇、戦後復興、沖縄料理と水割り/お湯割り作法、世界の醸造酒・蒸留酒
4. **衛生・用語チェック**（全2章・6パート）：酒税法・表示ルール・適正飲酒（純アルコール量計算）と筆記試験頻出キーワードの一問一答＆聞き流し

---

## 技術スタック

- **フロントエンド**: Vite + React + TypeScript + Zustand (`persist`) + Tailwind CSS (`@tailwindcss/vite`) + `lucide-react` + `vite-plugin-pwa`
- **品質管理**: Biome（lint / format）+ Playwright E2E + Git hooks（`pre-commit` / `pre-push`）
- **音声生成**: `edge-tts`（`ja-JP-NanamiNeural`）+ `ffprobe`（再生時間自動計測）
- **ホスティング**: GitHub Pages（`main` ブランチの `/docs` ディレクトリを配信）

---

## ディレクトリ構成

```text
.
├── .githooks/
│   ├── pre-commit              # commit 前にステージ済みファイルを Biome check
│   └── pre-push                # push 前に Biome check & ビルド & E2E テストを実行
├── design/
│   ├── architecture.md         # 全体設計書
│   └── qa-plan.md              # QA テスト計画書
├── docs/                       # Vite 本番ビルド出力（GitHub Pages 配信元）
├── public/
│   ├── audio/                  # 単元ごとの MP3 音声ファイル群
│   ├── data/
│   │   ├── courses.json        # 2層コース一覧マニフェスト
│   │   ├── sonpo-kiso/
│   │   ├── sonpo-auto/
│   │   ├── sonpo-fire/
│   │   ├── sonpo-injury/
│   │   ├── sonpo-glossary/
│   │   ├── awamori-making/
│   │   ├── awamori-kusu/
│   │   ├── awamori-culture/
│   │   └── awamori-glossary/
│   ├── apple-touch-icon.png    # iOS ホーム画面アイコン (180x180)
│   ├── favicon.png             # ファビコン (64x64)
│   ├── logo-banner.png         # ヘッダー用バナー透過ロゴ
│   ├── logo.png                # アプリアイコン用透過マーク (256x256)
│   ├── pwa-192x192.png         # PWA アイコン (192x192)
│   └── pwa-512x512.png         # PWA アイコン (512x512 / maskable)
├── scripts/
│   └── generate_tts.py         # Edge TTS 一括音声生成スクリプト
├── src/
│   ├── store/
│   │   └── usePlayerStore.ts   # Zustand 状態管理・Audio 制御・localStorage 永続化
│   ├── App.tsx                 # プレイヤー UI・テーマ切替・2層ナビゲーション
│   ├── index.css               # Tailwind CSS エントリ
│   ├── main.tsx
│   ├── types.ts
│   └── vite-env.d.ts
├── tests/
│   └── e2e.spec.ts             # Playwright E2E テスト（QA-01〜QA-10）
├── biome.json                  # Biome lint / format 設定
├── index.html
├── package.json
├── playwright.config.ts        # Playwright 設定（モバイル 390x844）
├── tsconfig.json
└── vite.config.ts              # base, outDir: 'docs', VitePWA 設定
```

---

## 開発・音声生成コマンド

```bash
# 依存パッケージのインストール
npm install

# ローカル開発サーバー起動
npm run dev

# 型チェック & 本番ビルド（docs/ へ出力）
npm run build

# プレビュー確認
npm run preview

# Biome による lint & format チェック / 自動修正
npm run check
npm run check:fix

# Playwright E2E テスト実行（QA 計画書: design/qa-plan.md）
npm run test:e2e
```

### Git hooks (`pre-commit` / `pre-push`)

`npm install` 時（`prepare` スクリプト）に `git config core.hooksPath .githooks` が設定されます。

- **`pre-commit`**: ステージング済みファイルに対して `biome check --staged` を自動実行します。
- **`pre-push`**: `npm run check && npm run build && npm run test:e2e` を自動実行し、通らない場合は push を中断します。

### 音声の一括生成（Edge TTS）

```bash
uvx --from edge-tts python3 scripts/generate_tts.py --course sonpo-kiso
```

---

## 開発運用ルール

- 開発が一段落したら、実装内容に合わせて `README.md` を更新する
- Issue / Pull Request を作成した際は、URL を Discord スレッドへ共有する
