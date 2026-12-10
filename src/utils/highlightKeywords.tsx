import type { ReactNode } from 'react';

const DOMAIN_KEYWORDS = [
  'クーリング・オフ',
  'クーリングオフ',
  '告知義務',
  '通知義務',
  '保険業法',
  '消費者契約法',
  '金融サービス提供法',
  '個人情報保護法',
  '犯罪収益移転防止法',
  '自賠責保険',
  '地震保険',
  '失火責任法',
  '重過失',
  '大数の法則',
  '収支相当の原則',
  '給付・反対給付均等の原則',
  '利得禁止の原則',
  '損害保険契約者保護機構',
  'ソルベンシー・マージン比率',
  '保険者',
  '保険契約者',
  '被保険者',
  '共同不法行為',
  '対人賠償責任保険',
  '対物賠償責任保険',
  '人身傷害保険',
  '搭乗者傷害保険',
  '車両保険',
  'ノンフリート等級',
  '単式蒸留焼酎',
  '原料用アルコール',
  '黒麹菌',
  'クエン酸',
  '全麹仕込み',
  '常圧蒸留',
  '減圧蒸留',
  '並行複発酵',
  '仕次ぎ',
  '親酒',
  '子酒',
  '孫酒',
  '南蛮甕',
  'カラカラ',
  'ちぶぐゎー',
  '抱瓶',
  '嘉瓶',
  '花酒',
  '首里三箇',
  '焼酎職',
  'バニリン',
  'フーゼル油',
  'GI琉球',
  '古酒',
  'カリー',
  '豆腐よう',
  'ジュニパーベリー',
  'ブルーアガベ',
];

const KEYWORD_PATTERN = new RegExp(
  `(${[
    '「[^」]{2,24}」',
    '\\d[\\d,.]*(?:万円|億円|円|日間|日|年以上|年|か月間|か月|ヶ月|%|パーセント|度以下|度以上|度|点以上|点|分|時間|問)',
    ...DOMAIN_KEYWORDS.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
  ].join('|')})`,
  'g',
);

export function highlightKeywords(text: string): ReactNode[] {
  const parts = text.split(KEYWORD_PATTERN);
  let offset = 0;
  return parts.map((part, idx) => {
    const curOffset = offset;
    offset += part.length;
    if (!part) return null;
    if (idx % 2 === 1) {
      return (
        <strong
          key={`${curOffset}-${part}`}
          className="font-extrabold text-slate-950 underline decoration-amber-400 decoration-2 underline-offset-2"
        >
          {part}
        </strong>
      );
    }
    return part;
  });
}
