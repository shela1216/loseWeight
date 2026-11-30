import assert from 'node:assert';
import {
    isShiftablePlan,
    fatToCarbShift,
    getFatShiftBounds,
    clampFatShift,
    applyCarbFatShift
} from './macroShift.js';

// 1. 高中低碳可微調，自由日不可
assert.strictEqual(isShiftablePlan('high'), true);
assert.strictEqual(isShiftablePlan('med'), true);
assert.strictEqual(isShiftablePlan('low'), true);
assert.strictEqual(isShiftablePlan('rest'), false);
assert.strictEqual(isShiftablePlan(undefined), false);

// 2. 等熱量換算：-15g 脂肪 = +34g 碳水；+10g 脂肪 = -23g 碳水；0 = 0
assert.strictEqual(fatToCarbShift(0), 0);
assert.strictEqual(fatToCarbShift(-15), 34);
assert.strictEqual(fatToCarbShift(-10), 23);
assert.strictEqual(fatToCarbShift(-5), 11);
assert.strictEqual(fatToCarbShift(5), -11);
assert.strictEqual(fatToCarbShift(10), -23);
assert.strictEqual(fatToCarbShift(15), -34);

// 3. 截圖情境：低碳基準 脂 55-60 / 碳 80-85 / 蛋白 115 / 熱量 1300-1350
const screenshotLow = {
    calories: { min: 1300, max: 1350 },
    protein: { min: 115, max: 115 },
    carbs: { min: 80, max: 85 },
    fat: { min: 55, max: 60 }
};

assert.deepStrictEqual(getFatShiftBounds(screenshotLow), { min: -25, max: 20 });

const trainLow = applyCarbFatShift(screenshotLow, -15);
assert.deepStrictEqual(trainLow.calories, { min: 1300, max: 1350 }); // 熱量不變
assert.deepStrictEqual(trainLow.protein, { min: 115, max: 115 });   // 蛋白不變
assert.deepStrictEqual(trainLow.fat, { min: 40, max: 45 });         // 油脂降到 40-45g
assert.deepStrictEqual(trainLow.carbs, { min: 114, max: 119 });     // 淨碳水拉到 114-119g
// 原物件未被修改
assert.deepStrictEqual(screenshotLow.fat, { min: 55, max: 60 });
assert.deepStrictEqual(screenshotLow.carbs, { min: 80, max: 85 });

// 4. 預設低碳(碳 60-80, 脂 60-70)：上限受碳水下限 20g 保護 → max = +15 (+15 脂 = -34 碳 → 26g >= 20g；+20 會變 15g < 20g)
const defaultLow = {
    calories: { min: 1400, max: 1600 },
    protein: { min: 140, max: 160 },
    carbs: { min: 60, max: 80 },
    fat: { min: 60, max: 70 }
};
assert.deepStrictEqual(getFatShiftBounds(defaultLow), { min: -25, max: 15 });
assert.strictEqual(clampFatShift(20, defaultLow), 15);
const shiftedDefaultLow = applyCarbFatShift(defaultLow, 20);
assert.deepStrictEqual(shiftedDefaultLow.fat, { min: 75, max: 85 });
assert.deepStrictEqual(shiftedDefaultLow.carbs, { min: 26, max: 46 });

// 5. 極端低脂高碳(脂 25-35)：最多減 5g 脂
const ultraLowFat = {
    calories: { min: 2000, max: 2200 },
    protein: { min: 150, max: 160 },
    carbs: { min: 280, max: 300 },
    fat: { min: 25, max: 35 }
};
assert.deepStrictEqual(getFatShiftBounds(ultraLowFat), { min: -5, max: 20 });
assert.strictEqual(clampFatShift(-15, ultraLowFat), -5);

// 6. shift = 0 或非數值時原樣回傳
assert.strictEqual(applyCarbFatShift(screenshotLow, 0), screenshotLow);
assert.strictEqual(applyCarbFatShift(screenshotLow, NaN), screenshotLow);

console.log('macroShift tests passed');
