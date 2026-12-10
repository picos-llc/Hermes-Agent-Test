# 聴いてるだけで受かる！音声学習プラットフォーム (`Hermes-Agent-Test`)

資格試験の学習内容を「ながら聴き」でインプットできる、スマホ最適化の静的 Web オーディオプレイヤーです。
GitHub Pages 上でそのまま動作し、複数の資格コースを JSON と音声ファイルの追加だけで拡張できる設計になっています。

- **公開 URL**: https://picos-llc.github.io/Hermes-Agent-Test/

---

## 主な機能

- **マルチ資格対応**: `public/data/courses.json` とコース別 `course.json` を追加するだけで資格コースを増設可能
- **再生速度コントロール**: デフォルト `1.15x`（`0.8x / 1.0x / 1.15x / 1.25x / 1.5x / 1.75x / 2.0x` をワンタップ切替、`localStorage` に保存）
- **シームレス連続再生**: パート終了時に自動で次パート（解説 → 章末クイズ → 次の章）へ遷移（ON/OFF 可）
- **ながら聴き支援**: 15秒戻し / 15秒送り、Media Session API によるロック画面・イヤホン操作対応
- **進捗管理・要点確認**: パートごとの聴了チェック＆コース進捗率を `localStorage` に保存、再生中パートの要点まとめ・確認問題のポイントを表示

---

## 収録コンテンツ

### 第1弾：損害保険募集人一般試験（基礎単位）
- **試験概要**: CBT方式 / 50問・40分 / 100点満点中70点以上で合格
- **構成**: 全7章・28パート（各章＝解説3パート＋音声確認問題3問、合計約70分 / 音声容量約23MB）
  1. 第1章：損害保険の役割と基本のしくみ
  2. 第2章：保険契約の登場人物と重要用語
  3. 第3章：保険業法と募集ルール①（基本・説明義務）
  4. 第4章：保険業法と募集ルール②（比較推奨・禁止行為）
  5. 第5章：契約の申込みから成立まで（引受けと告知）
  6. 第6章：契約後の管理・事故対応と募集人の心構え
  7. 第7章：関連法令と損害保険の周辺知識

---

## 技術スタック

- **フロントエンド**: Vite + React + TypeScript + `lucide-react`
- **音声生成**: `edge-tts`（`ja-JP-NanamiNeural`）+ `ffprobe`（再生時間自動計測）
- **ホスティング**: GitHub Pages（`main` ブランチの `/docs` ディレクトリを配信）

---

## ディレクトリ構成

```text
.
├── design/
│   └── architecture.md         # 全体設計書
├── docs/                       # Vite 本番ビルド出力（GitHub Pages 配信元）
├── public/
│   ├── data/
│   │   ├── courses.json        # コース一覧マニフェスト
│   │   └── sonpo-kiso/
│   │       └── course.json     # 章・パート・要点・台本データ
│   └── audio/
│       └── sonpo-kiso/         # MP3 音声ファイル群
├── scripts/
│   └── generate_tts.py         # Edge TTS 一括音声生成スクリプト
├── src/
│   ├── App.tsx                 # プレイヤー UI・再生制御・進捗管理
│   ├── index.css               # モバイルファーストスタイル
│   ├── main.tsx
│   └── types.ts
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts              # base: '/Hermes-Agent-Test/', outDir: 'docs'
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
```

### 音声の一括生成（Edge TTS）
`public/data/<course_id>/course.json` に `script` と `audioPath` を記述した状態で以下を実行すると、未生成の MP3 を作成し `durationSec` を自動更新します。

```bash
uvx --from edge-tts python3 scripts/generate_tts.py --course sonpo-kiso
```

### 新しい資格コースを追加するには
1. `public/data/<new_course_id>/course.json` を作成
2. `scripts/generate_tts.py --course <new_course_id>` で音声を生成
3. `public/data/courses.json` の `courses` 配列にエントリを追加
4. `npm run build` で `docs/` を更新してコミット・プッシュ

---

## 開発運用ルール
- 開発が一段落したら、実装内容に合わせて `README.md` を更新する
- Issue / Pull Request を作成した際は、URL を Discord スレッドへ共有する
