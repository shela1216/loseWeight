import assert from 'node:assert';
import { topMealRanking, topMealsByType, comboMealStats, monthsInRange } from './stats.js';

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

// 一般餐點與組合餐點混合：正確過濾組合餐並計算筆數、佔比、平均、餐別分佈、排行與常見搭配
assert.deepStrictEqual(comboMealStats([
    { type: 'breakfast', name: '水煮蛋', calories: 70, carbs: 1, protein: 6, fat: 5 },
    {
        type: 'lunch', name: '減脂便當', calories: 500, carbs: 50, protein: 40, fat: 15,
        items: [{ name: '雞胸肉' }, { name: '地瓜' }, { name: '花椰菜' }]
    },
    {
        type: 'lunch', name: '減脂便當', calories: 600, carbs: 60, protein: 44, fat: 19,
        items: [{ name: '雞胸肉' }, { name: '地瓜' }]
    },
    {
        type: 'dinner', name: '雞胸肉 + 地瓜', calories: 400, carbs: 40, protein: 36, fat: 10,
        items: [{ name: '雞胸肉' }, { name: '地瓜' }]
    },
    {
        type: 'unknown', name: '燕麥牛奶', calories: 300, carbs: 30, protein: 16, fat: 12,
        items: [{ name: '燕麥' }, { name: '鮮奶' }, { name: ' ' }]
    },
    null,
], undefined, 3), {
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
        { name: '減脂便當', count: 2, avgCalories: 550, avgCarbs: 55, avgProtein: 42, avgFat: 17, items: ['雞胸肉', '地瓜'] },
        { name: '燕麥牛奶', count: 1, avgCalories: 300, avgCarbs: 30, avgProtein: 16, avgFat: 12, items: ['燕麥', '鮮奶'] },
        { name: '雞胸肉 + 地瓜', count: 1, avgCalories: 400, avgCarbs: 40, avgProtein: 36, avgFat: 10, items: ['雞胸肉', '地瓜'] },
    ],
    topComboItems: [
        { name: '地瓜', count: 3 },
        { name: '雞胸肉', count: 3 },
        { name: '燕麥', count: 1 },   // 同為 1 次時按名稱排序,'燕麥' < '花椰菜' < '鮮奶'
    ],
    topPairs: [
        { name: '地瓜 + 雞胸肉', count: 3 },
    ],
});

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
