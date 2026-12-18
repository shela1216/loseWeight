import assert from 'node:assert';
import { parseImportNumber, parseAmountAndUnit, parseItemToken, parseMealImport, stripImportSearch } from './mealImport.js';

// --- parseImportNumber ---
assert.strictEqual(parseImportNumber('320'), 320);
assert.strictEqual(parseImportNumber('5.25g'), 5.25);
assert.strictEqual(parseImportNumber('320 kcal'), 320);
assert.strictEqual(parseImportNumber('290–350'), 320);     // en-dash 區間取中值
assert.strictEqual(parseImportNumber('4.0-6.5'), 5.25);    // hyphen 區間取中值
assert.strictEqual(parseImportNumber('10~14'), 12);        // tilde 區間取中值
assert.strictEqual(parseImportNumber('-50'), 0);           // 負數歸零
assert.strictEqual(parseImportNumber('abc'), 0);

// --- parseItemToken ---
// 帶標籤（順序可任意，不會因熱量/蛋白/脂肪/碳水順序顛倒出錯）
assert.deepStrictEqual(
    parseItemToken('海鮮總匯＋柴香檸檬湯底;k320;p56;f5.25;c8.5'),
    { name: '海鮮總匯＋柴香檸檬湯底', amount: 1, unit: '份', calories: 320, carbs: 8.5, protein: 56, fat: 5.25, qInput: '', _amt: 1 }
);

// 帶冒號與份量單位、使用 | 分隔
assert.deepStrictEqual(
    parseItemToken('雞胸肉|kcal:220|p:46|f:3|c:0|a:150|u:g'),
    { name: '雞胸肉', amount: 150, unit: 'g', calories: 220, carbs: 0, protein: 46, fat: 3, qInput: '', _amt: 150 }
);

// 無標籤位置順序（名稱;熱量;淨碳水;蛋白;脂肪;份量;單位；非 g/ml 單位一律正規化為 份）
assert.deepStrictEqual(
    parseItemToken('白飯;280;62;5;0.5;1;碗'),
    { name: '白飯', amount: 1, unit: '份', calories: 280, carbs: 62, protein: 5, fat: 0.5, qInput: '', _amt: 1 }
);

// --- parseAmountAndUnit 與 item 份量簡寫 ---
assert.deepStrictEqual(parseAmountAndUnit('400g', ''), { amount: 400, unit: 'g' });
assert.deepStrictEqual(parseAmountAndUnit('360-440克', ''), { amount: 400, unit: 'g' });
assert.deepStrictEqual(parseAmountAndUnit('250', '毫升'), { amount: 250, unit: 'ml' });
assert.deepStrictEqual(parseAmountAndUnit('250cc', ''), { amount: 250, unit: 'ml' });
assert.deepStrictEqual(parseAmountAndUnit('2', '盤'), { amount: 2, unit: '份' });
assert.strictEqual(parseItemToken('純蔬菜盤;a400g;k105;p7;f1;c12').amount, 400);
assert.strictEqual(parseItemToken('純蔬菜盤;a400g;k105;p7;f1;c12').unit, 'g');
assert.strictEqual(parseItemToken('純蔬菜盤;360-440g;k105;p7;f1;c12').amount, 400);
assert.strictEqual(parseItemToken('純蔬菜盤;360-440g;k105;p7;f1;c12').unit, 'g');
assert.strictEqual(parseItemToken('無糖豆漿;250ml;k80;p8;f4;c2').unit, 'ml');

// --- parseMealImport ---
// 沒有 import 參數 → null
assert.strictEqual(parseMealImport(''), null);
assert.strictEqual(parseMealImport('?foo=bar'), null);
assert.strictEqual(parseMealImport('?import=0&name=雞胸肉&k=200'), null);

// 單一餐點（含日期、時間、餐別）
assert.deepStrictEqual(
    parseMealImport('?import=1&name=雞胸肉&k=220&c=0&p=46&f=3&a=200&u=g&date=2026-12-18&time=9:30&type=早餐'),
    {
        date: '2026-12-18',
        time: '09:30',
        type: 'breakfast',
        name: '雞胸肉',
        hasExplicitName: true,
        amount: 200,
        unit: 'g',
        calories: 220,
        carbs: 0,
        protein: 46,
        fat: 3,
        items: []
    }
);

// 組合餐點（自動加總各項營養素，未提供 name 時自動串接品項名）
const combo = parseMealImport('?import=1&item=海鮮總匯;k290-350;p51-61;f4.0-6.5;c7.0-10.0&item=純蔬菜盤兩盤;k90-120;p6-8;f0.5-1.5;c10-14');
assert.strictEqual(combo.name, '海鮮總匯 + 純蔬菜盤兩盤');
assert.strictEqual(combo.hasExplicitName, false);
assert.strictEqual(combo.calories, 425);
assert.strictEqual(combo.protein, 63);
assert.strictEqual(combo.fat, 6.25);
assert.strictEqual(combo.carbs, 20.5);
assert.strictEqual(combo.items.length, 2);

// JSON 備援格式
const jsonPayload = encodeURIComponent(JSON.stringify({
    name: '燕麥優格',
    type: 'snack',
    kcal: 310,
    carbs: 42,
    protein: 18,
    fat: 7
}));
assert.strictEqual(parseMealImport(`?import=${jsonPayload}`).name, '燕麥優格');
assert.strictEqual(parseMealImport(`?import=${jsonPayload}`).calories, 310);

// 無效 JSON 或無有效資料 → null
assert.strictEqual(parseMealImport('?import={broken'), null);
assert.strictEqual(parseMealImport('?import=1'), null);

// 貼上純參數、完整網址、Markdown 連結、程式碼區塊與純 JSON 皆可辨識
assert.strictEqual(
    parseMealImport('import=1&type=dinner&time=19:30&name=海鮮火鍋&a=1&u=份&k=425&p=63&f=6.25&c=20.5').name,
    '海鮮火鍋'
);
assert.strictEqual(
    parseMealImport('https://loseweight.tutubot.net/?import=1&name=雞胸肉&k=220#top').calories,
    220
);
assert.strictEqual(
    parseMealImport('[匯入](https://loseweight.tutubot.net/?import=1&name=地瓜&a=150&u=g&k=180)').unit,
    'g'
);
assert.strictEqual(
    parseMealImport('```\nimport=1&name=水煮蛋&k=70\n```').name,
    '水煮蛋'
);
assert.strictEqual(
    parseMealImport('{"name":"牛奶","amount":250,"unit":"ml","kcal":160,"protein":8,"fat":9,"carbs":12}').unit,
    'ml'
);

// --- stripImportSearch ---
assert.strictEqual(stripImportSearch('?import=1&name=飯&k=200&keep=yes'), '?keep=yes');
assert.strictEqual(stripImportSearch('?import=1&item=a;k100&item=b;k200'), '');

console.log('mealImport tests passed');
