// 純函式:等熱量碳水/脂肪互換計算(總熱量與蛋白質不變)
// 1g 脂肪 = 9 kcal、1g 淨碳水 = 4 kcal，每減少 1g 脂肪可換回 2.25g 淨碳水

export const ADJUSTABLE_PLAN_TYPES = new Set(['high', 'med', 'low']);
export const MIN_FAT_FLOOR = 20;
export const MIN_CARBS_FLOOR = 20;
export const SHIFT_STEP = 5;
export const MAX_FAT_REDUCE = 25; // 最多減少 25g 脂肪 (+56g 碳水)
export const MAX_FAT_ADD = 20;    // 最多增加 20g 脂肪 (-45g 碳水)

export function isShiftablePlan(planType) {
    return ADJUSTABLE_PLAN_TYPES.has(planType);
}

// 依脂肪偏移量(g)換算等熱量的淨碳水偏移量(g)
// fatShift < 0 代表減脂補碳；fatShift > 0 代表增脂減碳
export function fatToCarbShift(fatShift) {
    const f = Number(fatShift) || 0;
    if (f === 0) return 0;
    // 用絕對值四捨五入再還原符號，避免 JS Math.round(-22.5) === -22 造成正負不對稱
    const magnitude = Math.round((Math.abs(f) * 9) / 4);
    return f < 0 ? magnitude : -magnitude;
}

function getMinVal(goal) {
    if (typeof goal === 'object' && goal !== null) return Number(goal.min) || 0;
    return Number(goal) || 0;
}

// 計算該基準計畫安全的脂肪偏移範圍 [min, max]（對齊 SHIFT_STEP 的倍數）
// 保證套用後 fat.min >= MIN_FAT_FLOOR 且 carbs.min >= MIN_CARBS_FLOOR
export function getFatShiftBounds(basePlan) {
    if (!basePlan) return { min: 0, max: 0 };

    const fatMin = getMinVal(basePlan.fat);
    const carbsMin = getMinVal(basePlan.carbs);

    const maxReduceRaw = Math.max(0, fatMin - MIN_FAT_FLOOR);
    const maxReduce = Math.min(MAX_FAT_REDUCE, Math.floor(maxReduceRaw / SHIFT_STEP) * SHIFT_STEP);

    const maxAddRaw = Math.max(0, ((carbsMin - MIN_CARBS_FLOOR) * 4) / 9);
    let maxAdd = Math.min(MAX_FAT_ADD, Math.floor(maxAddRaw / SHIFT_STEP) * SHIFT_STEP);
    // 防止四捨五入讓 carbsMin + fatToCarbShift(maxAdd) 比下限少 1g
    while (maxAdd > 0 && carbsMin + fatToCarbShift(maxAdd) < MIN_CARBS_FLOOR) {
        maxAdd = Math.max(0, maxAdd - SHIFT_STEP);
    }

    return {
        min: maxReduce === 0 ? 0 : -maxReduce,
        max: maxAdd
    };
}

export function clampFatShift(fatShift, basePlan) {
    const n = Number(fatShift);
    if (!Number.isFinite(n) || n === 0) return 0;
    const { min, max } = getFatShiftBounds(basePlan);
    const clamped = Math.min(max, Math.max(min, n));
    return clamped === 0 ? 0 : clamped;
}

function shiftGoal(goal, delta) {
    if (typeof goal === 'object' && goal !== null) {
        return {
            min: Math.max(0, goal.min + delta),
            max: Math.max(0, goal.max + delta)
        };
    }
    return Math.max(0, (Number(goal) || 0) + delta);
}

// 回傳套用等熱量碳脂微調後的新計畫物件（不修改原 basePlan）
export function applyCarbFatShift(basePlan, fatShift) {
    if (!basePlan) return basePlan;
    const effectiveFat = clampFatShift(fatShift, basePlan);
    if (effectiveFat === 0) return basePlan;
    const carbShift = fatToCarbShift(effectiveFat);
    return {
        ...basePlan,
        fat: shiftGoal(basePlan.fat, effectiveFat),
        carbs: shiftGoal(basePlan.carbs, carbShift)
    };
}
