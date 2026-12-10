import { expect, type Page, test } from '@playwright/test';

async function attachErrorCollectors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  return errors;
}

test.describe('聴いてるだけで受かる！音声学習プラットフォーム QA', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.locator('h1')).toContainText('損保一般試験 / 基礎単位');
  });

  test('QA-01: ハンバーガーメニューによる資格切替と損保5区分・泡盛4区分の全章表示（順次追加予定なし）', async ({
    page,
  }) => {
    const errors = await attachErrorCollectors(page);

    const unitTabs = page.locator('.unit-tab');
    await expect(unitTabs).toHaveCount(5);

    const expectedSonpo = [
      { label: '基礎単位', chapters: 7, parts: 28 },
      { label: '自動車保険', chapters: 4, parts: 16 },
      { label: '火災保険', chapters: 4, parts: 16 },
      { label: '傷害・疾病保険', chapters: 4, parts: 16 },
      { label: '重要用語チェック', chapters: 4, parts: 16 },
    ];

    for (const unit of expectedSonpo) {
      await page.locator('.unit-tab', { hasText: unit.label }).click();
      await expect(page.locator('h1')).toContainText(`損保一般試験 / ${unit.label}`);
      await expect(page.locator('body')).not.toContainText('準備中');
      await expect(page.locator('body')).not.toContainText('順次追加予定');

      const chapterHeaders = page.locator('.chapter-header');
      await expect(chapterHeaders).toHaveCount(unit.chapters);

      for (let i = 1; i < unit.chapters; i++) {
        await chapterHeaders.nth(i).click();
      }
      await expect(page.locator('.part-row')).toHaveCount(unit.parts);
    }

    // ハンバーガーメニューから泡盛マイスターへ切り替え
    await page.locator('.menu-btn').click();
    await page.locator('.category-option', { hasText: '泡盛マイスター' }).click();
    await expect(page.locator('h1')).toContainText('泡盛マイスター / 定義・製造法');
    await expect(unitTabs).toHaveCount(4);

    const expectedAwamori = [
      { label: '定義・製造法', chapters: 3, parts: 9 },
      { label: '古酒・酒器・蔵元', chapters: 3, parts: 9 },
      { label: '歴史・食文化・世界の酒', chapters: 3, parts: 9 },
      { label: '衛生・用語チェック', chapters: 2, parts: 6 },
    ];

    for (const unit of expectedAwamori) {
      await page.locator('.unit-tab', { hasText: unit.label }).click();
      await expect(page.locator('h1')).toContainText(`泡盛マイスター / ${unit.label}`);
      await expect(page.locator('body')).not.toContainText('準備中');
      await expect(page.locator('body')).not.toContainText('順次追加予定');

      const chapterHeaders = page.locator('.chapter-header');
      await expect(chapterHeaders).toHaveCount(unit.chapters);

      for (let i = 1; i < unit.chapters; i++) {
        await chapterHeaders.nth(i).click();
      }
      await expect(page.locator('.part-row')).toHaveCount(unit.parts);
    }

    expect(errors).toEqual([]);
  });

  test('QA-02: 全2資格・9区分の JSON と全125個の音声 MP3 が HTTP 200 で配信される', async ({
    page,
    request,
  }) => {
    const baseUrl = page.url();
    const coursesRes = await request.get(new URL('data/courses.json', baseUrl).toString());
    expect(coursesRes.status()).toBe(200);
    const manifest = await coursesRes.json();

    let totalAudioCount = 0;
    for (const cat of manifest.categories) {
      for (const course of cat.courses) {
        const courseUrl = new URL(course.dataPath, baseUrl).toString();
        const courseRes = await request.get(courseUrl);
        expect(courseRes.status(), `Failed to fetch ${course.dataPath}`).toBe(200);
        const detail = await courseRes.json();

        for (const chapter of detail.chapters) {
          for (const part of chapter.parts) {
            const audioUrl = new URL(part.audioPath, baseUrl).toString();
            const headRes = await request.head(audioUrl);
            expect(headRes.status(), `Audio missing: ${part.audioPath}`).toBe(200);
            totalAudioCount += 1;
          }
        }
      }
    }

    expect(totalAudioCount).toBe(125);
  });

  test('QA-03: デフォルト速度 1.15x・速度変更・Zustand persist リロード復元', async ({ page }) => {
    const errors = await attachErrorCollectors(page);
    const speedBtn = page.locator('.speed-btn');

    await expect(speedBtn).toHaveText('1.15x');
    await speedBtn.click();
    await page.locator('[role="menuitem"]', { hasText: '1.5x' }).click();
    await expect(speedBtn).toHaveText('1.5x');

    const stored = await page.evaluate(() => localStorage.getItem('listening-pass-storage'));
    expect(stored).toBeTruthy();
    if (!stored) throw new Error('listening-pass-storage is missing');
    expect(JSON.parse(stored).state.playbackRate).toBe(1.5);

    await page.reload();
    await expect(page.locator('.speed-btn')).toHaveText('1.5x');
    expect(errors).toEqual([]);
  });

  test('QA-04 & QA-05: 単元切替時の再生状態分離・複合キー進捗・同一パートID間の音源切替', async ({
    page,
  }) => {
    const errors = await attachErrorCollectors(page);

    // 基礎単位の 1-1 を完了チェック
    await page.locator('.part-check-btn').first().click();
    await expect(page.locator('.progress-row')).toContainText('1 / 28 パート完了');

    // 基礎単位がプレイヤーにセットされている状態で自動車保険タブへ切り替え
    await page.locator('.unit-tab', { hasText: '自動車保険' }).click();
    await expect(page.locator('h1')).toContainText('損保一般試験 / 自動車保険');

    // QA-04: プレイヤーと要点は基礎単位のまま維持され、自動車保険リストはアクティブにならない
    await expect(page.locator('.player-chapter-label')).toContainText('基礎単位');
    await page.locator('.keypoints-toggle-btn').click();
    await expect(page.locator('.keypoints-title')).toContainText('基礎単位');
    await expect(page.locator('.part-row.active')).toHaveCount(0);

    // QA-05: 自動車保険の進捗は 0/16 のまま（ch01_p01 の完了が波及しない）
    await expect(page.locator('.progress-row')).toContainText('0 / 16 パート完了');

    // 自動車保険の 1-1 (同じ part.id = ch01_p01) をクリックして再生コンテキストを切り替え
    await page.locator('.part-play-btn').first().click();
    await expect(page.locator('.player-chapter-label')).toContainText('自動車保険');
    await expect(page.locator('.keypoints-title')).toContainText('自動車保険');
    await expect(page.locator('.part-row.active')).toHaveCount(1);

    // リロード後も進捗が独立して復元される
    await page.reload();
    await expect(page.locator('.progress-row')).toContainText('0 / 16 パート完了');
    await page.locator('.unit-tab', { hasText: '基礎単位' }).click();
    await expect(page.locator('.progress-row')).toContainText('1 / 28 パート完了');

    expect(errors).toEqual([]);
  });

  test('QA-06: 単元末尾の次単元ナビゲーション（次へ・最初へ戻る）', async ({ page }) => {
    const errors = await attachErrorCollectors(page);

    const nextBtn = page.locator('.next-unit-btn');
    await expect(nextBtn).toContainText('自動車保険');
    await nextBtn.click();
    await expect(page.locator('h1')).toContainText('損保一般試験 / 自動車保険');

    // 最終区分（重要用語チェック）末尾で最初の単元へ戻るが表示される
    await page.locator('.unit-tab', { hasText: '重要用語チェック' }).click();
    await expect(page.locator('h1')).toContainText('損保一般試験 / 重要用語チェック');
    await expect(nextBtn).toContainText('基礎単位');
    await nextBtn.click();
    await expect(page.locator('h1')).toContainText('損保一般試験 / 基礎単位');

    expect(errors).toEqual([]);
  });

  test('QA-07: 連続再生トグル永続化と要点カード開閉', async ({ page }) => {
    const errors = await attachErrorCollectors(page);

    const autoNextBtn = page.locator('.autonext-btn');
    await expect(autoNextBtn).toContainText('連続再生: ON');
    await autoNextBtn.click();
    await expect(autoNextBtn).toContainText('連続再生: OFF');

    await page.reload();
    await expect(page.locator('.autonext-btn')).toContainText('連続再生: OFF');

    const keyPointsList = page.locator('.keypoints-list');
    await expect(keyPointsList).toBeHidden();
    await page.locator('.keypoints-toggle-btn').click();
    await expect(keyPointsList).toBeVisible();
    await page.locator('.keypoints-toggle-btn').click();
    await expect(keyPointsList).toBeHidden();

    expect(errors).toEqual([]);
  });

  test('QA-08: 試験対策バッジ非表示とハンバーガーメニューからの資格・カラーテーマ切替・永続化', async ({
    page,
  }) => {
    const errors = await attachErrorCollectors(page);

    await expect(page.locator('header')).not.toContainText('12/14 試験対策');
    await expect(page.locator('[data-theme]')).toHaveAttribute('data-theme', 'blue');

    await page.locator('.menu-btn').click();
    await page.locator('.theme-option', { hasText: 'ピンク' }).click();
    await expect(page.locator('[data-theme]')).toHaveAttribute('data-theme', 'pink');

    await page.locator('.menu-btn').click();
    await page.locator('.category-option', { hasText: '泡盛マイスター' }).click();
    await expect(page.locator('h1')).toContainText('泡盛マイスター');

    await page.reload();
    await expect(page.locator('[data-theme]')).toHaveAttribute('data-theme', 'pink');
    await expect(page.locator('h1')).toContainText('泡盛マイスター');

    await page.locator('.menu-btn').click();
    await page.locator('.theme-option', { hasText: 'グリーン' }).click();
    await expect(page.locator('[data-theme]')).toHaveAttribute('data-theme', 'green');

    expect(errors).toEqual([]);
  });

  test('QA-09: スマホ表示で全単元タブが横スクロールなしで見切れずに収まる', async ({ page }) => {
    const errors = await attachErrorCollectors(page);
    const viewport = page.viewportSize();
    expect(viewport).not.toBeNull();
    if (!viewport) return;

    const containerOverflow = await page.locator('.unit-tabs-container').evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(containerOverflow.scrollWidth).toBeLessThanOrEqual(containerOverflow.clientWidth);

    const tabs = page.locator('.unit-tab');
    const count = await tabs.count();
    expect(count).toBe(5);
    for (let i = 0; i < count; i++) {
      const box = await tabs.nth(i).boundingBox();
      expect(box).not.toBeNull();
      if (!box) continue;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    }

    expect(errors).toEqual([]);
  });

  test('QA-10: アプリロゴ表示と PWA マニフェスト・アイコン配信確認', async ({ page, request }) => {
    const errors = await attachErrorCollectors(page);

    const logo = page.locator('.app-logo');
    await expect(logo).toBeVisible();
    const naturalWidth = await logo.evaluate((el) => (el as HTMLImageElement).naturalWidth);
    expect(naturalWidth).toBeGreaterThan(0);

    const baseUrl = page.url();
    const pwaAssets = [
      'manifest.webmanifest',
      'sw.js',
      'logo.png',
      'logo-banner.png',
      'favicon.png',
      'apple-touch-icon.png',
      'pwa-192x192.png',
      'pwa-512x512.png',
    ];
    for (const asset of pwaAssets) {
      const res = await request.get(new URL(asset, baseUrl).toString());
      expect(res.status(), `Failed to fetch PWA asset: ${asset}`).toBe(200);
    }

    expect(errors).toEqual([]);
  });

  test('QA-11: HashRouter による資格別 URL 遷移と資格切替時のプレイヤー自動切り替え', async ({
    page,
  }) => {
    const errors = await attachErrorCollectors(page);

    // 初期アクセスで #/sonpo へリダイレクトされ、プレイヤーは基礎単位
    await expect(page).toHaveURL(/#\/sonpo$/);
    await expect(page.locator('.player-chapter-label')).toContainText('基礎単位');

    // メニューから泡盛マイスターへ切り替え → URL が #/awamori-meister になりプレイヤーも泡盛に切り替わる
    await page.locator('.menu-btn').click();
    await page.locator('.category-option', { hasText: '泡盛マイスター' }).click();
    await expect(page).toHaveURL(/#\/awamori-meister$/);
    await expect(page.locator('h1')).toContainText('泡盛マイスター / 定義・製造法');
    await expect(page.locator('.player-chapter-label')).toContainText('定義・製造法');

    // #/sonpo への直接アクセスで損保一般試験に戻る
    await page.goto('./#/sonpo');
    await expect(page.locator('h1')).toContainText('損保一般試験');
    await expect(page.locator('.player-chapter-label')).toContainText('基礎単位');

    // #/awamori-meister への直接アクセスで泡盛マイスターが開く
    await page.goto('./#/awamori-meister');
    await expect(page.locator('h1')).toContainText('泡盛マイスター');
    await expect(page.locator('.player-chapter-label')).toContainText('定義・製造法');

    expect(errors).toEqual([]);
  });

  test('QA-12: B案原稿ボトムシート・重要語句太字・音声同期ハイライト・手動スクロール5秒復帰', async ({
    page,
  }) => {
    const errors = await attachErrorCollectors(page);

    // 原稿ボタンをクリックしてボトムシートを開く
    await page.locator('.script-toggle-btn').click();
    const sheet = page.locator('.script-sheet');
    await expect(sheet).toBeVisible();

    // 重要語句が strong タグで太字強調されていること
    await expect(sheet.locator('strong').first()).toBeVisible();

    // 1文目がアクティブハイライトされていること
    const sentences = sheet.locator('.script-sentence');
    const count = await sentences.count();
    expect(count).toBeGreaterThan(3);
    await expect(sentences.first()).toHaveClass(/active/);

    // 途中の文をクリックするとその時刻へシークされ、クリックした文がアクティブになること
    const midIdx = Math.min(3, count - 1);
    await sentences.nth(midIdx).click();
    await expect(sentences.nth(midIdx)).toHaveClass(/active/);

    // 手動スクロール操作を行うと「手動中（5秒後に自動追従）」インジケータが出ること
    await sheet.locator('.script-scroll-area').dispatchEvent('wheel', { deltaY: 120 });
    await expect(sheet).toContainText('手動中');

    // 閉じるボタンで閉じられること
    await sheet.getByRole('button', { name: '原稿を閉じる' }).click();
    await expect(sheet).toBeHidden();

    expect(errors).toEqual([]);
  });
});
