import assert from 'node:assert';
import { topMealRanking, topMealsByType, comboMealStats, topCombosByType, normalizeItemName, monthsInRange } from './stats.js';

// 組合餐點本身與品項都計次;同名跨天累加
assert.deepStrictEqual(topMealRanking([
    { name: '雞胸便當', items: [{ name: '雞胸肉' }, { name: '白飯' }] },
    { name: '雞胸便當', items: [{ name: '雞胸肉' }, { name: '地瓜' }] },
    { name: '蛋白飲' },
], 3), [
    { name: '雞胸便當', count: 2 },
    { name: '雞胸肉', count: 2 },
    { name: '地瓜', count: 1 },   // 同為 1 次時按名稱排序,'地瓜' < '白飯' < '蛋白飲'
]);

// 空名稱、缺 items、null 都不當機也不列入
assert.deepStrictEqual(topMealRanking([
    { name: '  ' },
    { name: '燕麥' },
    { name: '燕麥', items: null },
    null,
]), [{ name: '燕麥', count: 2 }]);

// 沒資料回空陣列
assert.deepStrictEqual(topMealRanking([]), []);
assert.deepStrictEqual(topMealRanking(undefined), []);

// 組合餐點單項組成相同（順序或 g 數不同）在排行中也視為同一組合餐
assert.deepStrictEqual(topMealRanking([
    {
        name: '雞胸肉 + 地瓜',
        items: [{ name: '雞胸肉', amount: 150, unit: 'g' }, { name: '地瓜', amount: 100, unit: 'g' }]
    },
    {
        name: '地瓜 + 雞胸肉',
        items: [{ name: '地瓜', amount: 120, unit: 'g' }, { name: '雞胸肉', amount: 180, unit: 'g' }]
    },
], 5), [
    { name: '地瓜', count: 2 },
    { name: '地瓜 + 雞胸肉', count: 2 },
    { name: '雞胸肉', count: 2 },
]);

// --- normalizeItemName ---
assert.strictEqual(normalizeItemName('雞胸肉 150g'), '雞胸肉');
assert.strictEqual(normalizeItemName('雞胸肉150.5G'), '雞胸肉');
assert.strictEqual(normalizeItemName('地瓜(100克)'), '地瓜');
assert.strictEqual(normalizeItemName('高麗菜（120公克）'), '高麗菜');
assert.strictEqual(normalizeItemName('無糖豆漿 300ml'), '無糖豆漿');
assert.strictEqual(normalizeItemName('7-11 雞胸肉'), '7-11 雞胸肉');
assert.strictEqual(normalizeItemName('150g'), '150g'); // 整串都是克數時保留原名

// --- topMealsByType ---

// 依餐別分別計算排行;同名餐點在不同餐別各自計次,組合餐含品項
assert.deepStrictEqual(topMealsByType([
    { type: 'breakfast', name: '燕麥牛奶', items: [{ name: '燕麥' }, { name: '鮮奶' }] },
    { type: 'breakfast', name: '燕麥牛奶', items: [{ name: '燕麥' }] },
    { type: 'breakfast', name: '水煮蛋' },
    { type: 'lunch', name: '雞胸便當', items: [{ name: '雞胸肉' }] },
    { type: 'lunch', name: '雞胸便當' },
    { type: 'dinner', name: '鮭魚沙拉' },
    { type: 'snack', name: '水煮蛋' },
    { type: 'snack', name: '蛋白飲' },
], undefined, 2), {
    breakfast: [
        { name: '燕麥', count: 2 },
        { name: '燕麥牛奶', count: 2 },
    ],
    lunch: [
        { name: '雞胸便當', count: 2 },
        { name: '雞胸肉', count: 1 },
    ],
    dinner: [
        { name: '鮭魚沙拉', count: 1 },
    ],
    snack: [
        { name: '水煮蛋', count: 1 },
        { name: '蛋白飲', count: 1 },
    ],
});

// 缺漏或未知餐別歸入預設 'lunch',null 項目不當機
assert.deepStrictEqual(topMealsByType([
    { name: '無餐別便當' },
    { type: 'unknown', name: '舊資料餐點' },
    null,
]), {
    breakfast: [],
    lunch: [
        { name: '無餐別便當', count: 1 },
        { name: '舊資料餐點', count: 1 },
    ],
    dinner: [],
    snack: [],
});

// 空資料各餐別皆回空陣列
assert.deepStrictEqual(topMealsByType(undefined), {
    breakfast: [],
    lunch: [],
    dinner: [],
    snack: [],
});

// --- comboMealStats ---

// 一般餐點與組合餐點混合：單項組成相同（順序、amount/unit、品項夾帶克數不同）合併為同一組合餐
assert.deepStrictEqual(comboMealStats([
    { type: 'breakfast', name: '水煮蛋', calories: 70, carbs: 1, protein: 6, fat: 5 },
    {
        type: 'lunch', name: '減脂便當', calories: 500, carbs: 50, protein: 40, fat: 15,
        items: [
            { name: '雞胸肉', amount: 150, unit: 'g' },
            { name: '地瓜', amount: 100, unit: 'g' },
            { name: '花椰菜', amount: 80, unit: 'g' }
        ]
    },
    {
        type: 'lunch', name: '減脂便當', calories: 600, carbs: 60, protein: 44, fat: 19,
        items: [
            { name: '雞胸肉', amount: 180, unit: 'g' },
            { name: '地瓜', amount: 120, unit: 'g' }
        ]
    },
    {
        type: 'dinner', name: '地瓜 + 雞胸肉', calories: 400, carbs: 40, protein: 36, fat: 10,
        items: [
            { name: '地瓜 100g', amount: 1, unit: '份' },
            { name: '雞胸肉(120克)', amount: 1, unit: '份' }
        ]
    },
    {
        type: 'unknown', name: '燕麥牛奶', calories: 300, carbs: 30, protein: 16, fat: 12,
        items: [{ name: '燕麥', amount: 50, unit: 'g' }, { name: '鮮奶', amount: 200, unit: 'ml' }, { name: ' ' }]
    },
    null,
], undefined, 4), {
    count: 4,
    totalMeals: 5,
    ratio: 80,
    avgCalories: 450,
    avgCarbs: 45,
    avgProtein: 34,
    avgFat: 14,
    avgItemCount: 2.5,
    byType: { breakfast: 0, lunch: 3, dinner: 1, snack: 0 },
    topCombos: [
        // 同為「地瓜 + 雞胸肉」的兩筆（即使順序與克數不同，一筆自訂名一筆自動名）合併計算，並沿用自訂名
        { name: '減脂便當', count: 2, avgCalories: 500, avgCarbs: 50, avgProtein: 40, avgFat: 15, items: ['地瓜', '雞胸肉'] },
        { name: '減脂便當', count: 1, avgCalories: 500, avgCarbs: 50, avgProtein: 40, avgFat: 15, items: ['地瓜', '花椰菜', '雞胸肉'] },
        { name: '燕麥牛奶', count: 1, avgCalories: 300, avgCarbs: 30, avgProtein: 16, avgFat: 12, items: ['燕麥', '鮮奶'] },
    ],
    topComboItems: [
        { name: '地瓜', count: 3 },
        { name: '雞胸肉', count: 3 },
        { name: '燕麥', count: 1 },   // 同為 1 次時按名稱排序,'燕麥' < '花椰菜' < '鮮奶'
        { name: '花椰菜', count: 1 },
    ],
    topPairs: [
        { name: '地瓜 + 雞胸肉', count: 3 },
    ],
});

// 自動命名的組合餐順序與克數不同 → 合併並以正規化名稱顯示（不殘留某次克數）
assert.deepStrictEqual(comboMealStats([
    {
        type: 'breakfast', name: '雞胸肉 150g + 酪梨 50g', calories: 350, carbs: 10, protein: 35, fat: 18,
        items: [{ name: '雞胸肉 150g' }, { name: '酪梨 50g' }]
    },
    {
        type: 'breakfast', name: '酪梨 80g + 雞胸肉 120g', calories: 390, carbs: 12, protein: 29, fat: 24,
        items: [{ name: '酪梨 80g' }, { name: '雞胸肉 120g' }]
    },
]).topCombos, [
    { name: '酪梨 + 雞胸肉', count: 2, avgCalories: 370, avgCarbs: 11, avgProtein: 32, avgFat: 21, items: ['酪梨', '雞胸肉'] },
]);

// 無組合餐點或空資料 → 全為 0 / 空陣列
assert.deepStrictEqual(comboMealStats([{ type: 'lunch', name: '白飯', calories: 200 }]), {
    count: 0,
    totalMeals: 1,
    ratio: 0,
    avgCalories: 0,
    avgCarbs: 0,
    avgProtein: 0,
    avgFat: 0,
    avgItemCount: 0,
    byType: { breakfast: 0, lunch: 0, dinner: 0, snack: 0 },
    topCombos: [],
    topComboItems: [],
    topPairs: [],
});

assert.deepStrictEqual(comboMealStats(undefined), {
    count: 0,
    totalMeals: 0,
    ratio: 0,
    avgCalories: 0,
    avgCarbs: 0,
    avgProtein: 0,
    avgFat: 0,
    avgItemCount: 0,
    byType: { breakfast: 0, lunch: 0, dinner: 0, snack: 0 },
    topCombos: [],
    topComboItems: [],
    topPairs: [],
});

// --- topCombosByType ---

// 依餐別分別計算組合餐點排行，同組成（順序與克數不同）在同餐別內合併、跨餐別獨立計算；
// 一般餐點忽略，缺漏或未知餐別歸入 'lunch'
const combosByType = topCombosByType([
    { type: 'breakfast', name: '水煮蛋', calories: 70 }, // 非組合餐忽略
    {
        type: 'breakfast', name: '燕麥 + 鮮奶', calories: 300, carbs: 40, protein: 12, fat: 8,
        items: [{ name: '燕麥 50g' }, { name: '鮮奶 200ml' }]
    },
    {
        type: 'breakfast', name: '鮮奶 + 燕麥', calories: 340, carbs: 44, protein: 14, fat: 10,
        items: [{ name: '鮮奶 250ml' }, { name: '燕麥 60g' }]
    },
    {
        type: 'lunch', name: '減脂便當', calories: 500, carbs: 50, protein: 40, fat: 12,
        items: [{ name: '雞胸肉' }, { name: '地瓜' }]
    },
    {
        type: 'unknown', name: '沙拉碗', calories: 400, carbs: 20, protein: 30, fat: 20,
        items: [{ name: '生菜' }, { name: '鮭魚' }]
    },
    {
        type: 'dinner', name: '減脂便當', calories: 480, carbs: 45, protein: 42, fat: 10,
        items: [{ name: '雞胸肉' }, { name: '地瓜' }]
    },
    null,
], undefined, 5);

assert.strictEqual(combosByType.breakfast.length, 1);
assert.strictEqual(combosByType.breakfast[0].count, 2);
assert.strictEqual(combosByType.breakfast[0].avgCalories, 320);
assert.strictEqual(combosByType.lunch.length, 2);
assert.strictEqual(combosByType.dinner.length, 1);
assert.strictEqual(combosByType.dinner[0].name, '減脂便當');
assert.deepStrictEqual(combosByType.snack, []);

assert.deepStrictEqual(topCombosByType(undefined), {
    breakfast: [],
    lunch: [],
    dinner: [],
    snack: [],
});

// --- monthsInRange ---

// 同月 → 一個月
assert.deepStrictEqual(monthsInRange('2026-03-05', '2026-03-28'), ['2026-03']);

// 跨月 → 含頭尾每一個月
assert.deepStrictEqual(monthsInRange('2026-01-28', '2026-04-02'),
    ['2026-01', '2026-02', '2026-03', '2026-04']);

// 跨年 → 月份正確進位、不會卡在 12 月
assert.deepStrictEqual(monthsInRange('2025-11-15', '2026-02-01'),
    ['2025-11', '2025-12', '2026-01', '2026-02']);

// 從 1/31 起算不會因 setMonth 溢位跳過 2 月
assert.deepStrictEqual(monthsInRange('2026-01-31', '2026-03-31'),
    ['2026-01', '2026-02', '2026-03']);

// 起訖同一天 → 一個月
assert.deepStrictEqual(monthsInRange('2026-06-10', '2026-06-10'), ['2026-06']);

// 顛倒或無效日期 → 空陣列(不當機)
assert.deepStrictEqual(monthsInRange('2026-05-01', '2026-04-01'), []);
assert.deepStrictEqual(monthsInRange('', '2026-04-01'), []);
assert.deepStrictEqual(monthsInRange('abc', 'def'), []);

console.log('stats tests passed');
