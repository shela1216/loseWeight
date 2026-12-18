// 報告統計的純邏輯

// 列出日期區間跨到的每一個月(含頭尾),格式 'YYYY-MM'。
// 資料是分月按需載入的,匯出前要靠這份清單把沒載入的月份補齊。
export function monthsInRange(startStr, endStr) {
    const start = new Date(startStr);
    const end = new Date(endStr);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) return [];
    const out = [];
    const m = new Date(start.getFullYear(), start.getMonth(), 1);
    const last = new Date(end.getFullYear(), end.getMonth(), 1);
    while (m <= last) {
        out.push(`${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`);
        m.setMonth(m.getMonth() + 1);
    }
    return out;
}

// 去除品項名稱中夾帶的克數／容量標記（如 "雞胸肉 150g"、"地瓜(100克)"），
// 僅用於比對單項組成；若去除後為空則退回原名稱。
export function normalizeItemName(name) {
    const trimmed = String(name ?? '').trim();
    if (!trimmed) return '';
    const stripped = trimmed
        .replace(/\s*[（(]\s*\d+(?:\.\d+)?\s*(?:公克|公斤|毫升|克|kg|ml|cc|g)\s*[）)]/gi, '')
        .replace(/\s*\d+(?:\.\d+)?\s*(?:公克|公斤|毫升|克|kg|ml|cc|g)\s*$/i, '')
        .replace(/\s+/g, ' ')
        .trim();
    return stripped || trimmed;
}

// 取得組合餐點的正規化組成（去重、去克數、排序）與識別鍵。
// 相同單項組成即使順序或克數不同，都會產生相同的 key。
function comboSignature(meal) {
    if (!meal || !Array.isArray(meal.items) || meal.items.length === 0) return null;
    const rawItems = [];
    const normalizedItems = [];
    meal.items.forEach(it => {
        const raw = String((it && it.name) ?? '').trim();
        if (!raw) return;
        rawItems.push(raw);
        normalizedItems.push(normalizeItemName(raw));
    });
    const sortedUnique = [...new Set(normalizedItems)].sort((a, b) => a.localeCompare(b));
    const trimmedName = String(meal.name ?? '').trim();
    if (sortedUnique.length === 0) {
        return trimmedName
            ? { key: `name:${trimmedName}`, items: [], canonicalName: trimmedName, customName: trimmedName }
            : null;
    }
    const canonicalName = sortedUnique.join(' + ');
    const rawAutoName = rawItems.join(' + ');
    const normAutoName = normalizedItems.join(' + ');
    const isCustom = !!trimmedName
        && trimmedName !== rawAutoName
        && trimmedName !== normAutoName
        && trimmedName !== canonicalName;
    return {
        key: `items:${sortedUnique.join('\0')}`,
        items: sortedUnique,
        canonicalName,
        customName: isCustom ? trimmedName : null
    };
}

// 從同一組組合餐點累計的自訂名稱中選出顯示名稱：有自訂名時取最常出現者，否則用正規化組成名。
function resolveComboDisplayName(customNames, canonicalName) {
    if (!customNames || customNames.size === 0) return canonicalName;
    return [...customNames.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
}

// 餐點重複次數排行。組合餐點本身與其所含品項都各算一次,
// 組合餐點單項組成相同（忽略順序與克數）會合併計次；空名稱不列入。
export function topMealRanking(meals, limit = 5) {
    const count = new Map();
    const comboGroups = new Map();
    const bump = (name, delta = 1) => {
        const key = String(name ?? '').trim();
        if (!key) return;
        count.set(key, (count.get(key) || 0) + delta);
    };
    (meals || []).forEach(m => {
        if (!m) return;
        const sig = comboSignature(m);
        if (sig) {
            const g = comboGroups.get(sig.key) || {
                count: 0,
                canonicalName: sig.canonicalName,
                customNames: new Map()
            };
            g.count++;
            if (sig.customName) {
                g.customNames.set(sig.customName, (g.customNames.get(sig.customName) || 0) + 1);
            }
            comboGroups.set(sig.key, g);
            m.items.forEach(it => bump(normalizeItemName(it && it.name)));
        } else {
            bump(m.name);
        }
    });
    comboGroups.forEach(g => {
        bump(resolveComboDisplayName(g.customNames, g.canonicalName), g.count);
    });
    return [...count.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, limit)
        .map(([name, n]) => ({ name, count: n }));
}

// 依餐別分組的常吃餐點排行。沿用 topMealRanking 計次規則,
// 缺漏或未知餐別與 getMealMeta / mealTime 一致,歸入預設餐別 'lunch'。
export function topMealsByType(meals, types = ['breakfast', 'lunch', 'dinner', 'snack'], limit = 5) {
    const buckets = new Map((types || []).map(t => [t, []]));
    (meals || []).forEach(m => {
        if (!m) return;
        const key = buckets.has(m.type) ? m.type : (buckets.has('lunch') ? 'lunch' : null);
        if (key !== null) buckets.get(key).push(m);
    });
    const out = {};
    buckets.forEach((list, key) => {
        out[key] = topMealRanking(list, limit);
    });
    return out;
}

// 組合餐點統計：僅篩選 items 非空的餐點，統計筆數佔比、平均熱量與營養素、
// 平均品項數、各餐別分佈、常吃組合餐點 TOP N、常用單品 TOP N 與重複共現的雙品項搭配。
export function comboMealStats(meals, types = ['breakfast', 'lunch', 'dinner', 'snack'], limit = 5) {
    const validMeals = (meals || []).filter(Boolean);
    const combos = validMeals.filter(m => Array.isArray(m.items) && m.items.length > 0);
    const typeKeys = types || [];
    const byType = Object.fromEntries(typeKeys.map(t => [t, 0]));
    const hasLunch = Object.prototype.hasOwnProperty.call(byType, 'lunch');

    if (combos.length === 0) {
        return {
            count: 0,
            totalMeals: validMeals.length,
            ratio: 0,
            avgCalories: 0,
            avgCarbs: 0,
            avgProtein: 0,
            avgFat: 0,
            avgItemCount: 0,
            byType,
            topCombos: [],
            topComboItems: [],
            topPairs: []
        };
    }

    let sumCal = 0, sumCarbs = 0, sumProtein = 0, sumFat = 0, sumItems = 0;
    const comboMap = new Map();
    const itemMap = new Map();
    const pairMap = new Map();

    combos.forEach(m => {
        const cal = Number(m.calories) || 0;
        const carbs = Number(m.carbs) || 0;
        const protein = Number(m.protein) || 0;
        const fat = Number(m.fat) || 0;
        sumCal += cal;
        sumCarbs += carbs;
        sumProtein += protein;
        sumFat += fat;
        sumItems += m.items.length;

        const typeKey = Object.prototype.hasOwnProperty.call(byType, m.type)
            ? m.type
            : (hasLunch ? 'lunch' : null);
        if (typeKey !== null) byType[typeKey]++;

        const itemNames = [];
        m.items.forEach(it => {
            const name = normalizeItemName(it && it.name);
            if (!name) return;
            itemNames.push(name);
            itemMap.set(name, (itemMap.get(name) || 0) + 1);
        });

        const sig = comboSignature(m);
        if (sig) {
            const acc = comboMap.get(sig.key) || {
                canonicalName: sig.canonicalName,
                customNames: new Map(),
                count: 0, cal: 0, carbs: 0, protein: 0, fat: 0,
                items: sig.items
            };
            acc.count++;
            acc.cal += cal;
            acc.carbs += carbs;
            acc.protein += protein;
            acc.fat += fat;
            if (sig.customName) {
                acc.customNames.set(sig.customName, (acc.customNames.get(sig.customName) || 0) + 1);
            }
            comboMap.set(sig.key, acc);
        }

        const sortedUnique = [...new Set(itemNames)].sort((a, b) => a.localeCompare(b));
        for (let i = 0; i < sortedUnique.length; i++) {
            for (let j = i + 1; j < sortedUnique.length; j++) {
                const pairKey = `${sortedUnique[i]} + ${sortedUnique[j]}`;
                pairMap.set(pairKey, (pairMap.get(pairKey) || 0) + 1);
            }
        }
    });

    const n = combos.length;
    const topCombos = [...comboMap.values()]
        .map(a => ({
            name: resolveComboDisplayName(a.customNames, a.canonicalName),
            count: a.count,
            avgCalories: Math.round(a.cal / a.count),
            avgCarbs: Math.round(a.carbs / a.count),
            avgProtein: Math.round(a.protein / a.count),
            avgFat: Math.round(a.fat / a.count),
            items: a.items
        }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name) || a.items.join('+').localeCompare(b.items.join('+')))
        .slice(0, limit);

    const topComboItems = [...itemMap.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, limit)
        .map(([name, count]) => ({ name, count }));

    const topPairs = [...pairMap.entries()]
        .filter(([, count]) => count >= 2)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, limit)
        .map(([name, count]) => ({ name, count }));

    return {
        count: n,
        totalMeals: validMeals.length,
        ratio: Math.round((n / validMeals.length) * 100),
        avgCalories: Math.round(sumCal / n),
        avgCarbs: Math.round(sumCarbs / n),
        avgProtein: Math.round(sumProtein / n),
        avgFat: Math.round(sumFat / n),
        avgItemCount: Math.round((sumItems / n) * 10) / 10,
        byType,
        topCombos,
        topComboItems,
        topPairs
    };
}

// 依餐別分組的常吃組合餐點排行。沿用 comboMealStats 的合併與平均計算規則，
// 缺漏或未知餐別與 topMealsByType / getMealMeta 一致，歸入預設餐別 'lunch'。
export function topCombosByType(meals, types = ['breakfast', 'lunch', 'dinner', 'snack'], limit = 5) {
    const typeKeys = types || [];
    const buckets = new Map(typeKeys.map(t => [t, []]));
    (meals || []).forEach(m => {
        if (!m || !Array.isArray(m.items) || m.items.length === 0) return;
        const key = buckets.has(m.type) ? m.type : (buckets.has('lunch') ? 'lunch' : null);
        if (key !== null) buckets.get(key).push(m);
    });
    const out = {};
    buckets.forEach((list, key) => {
        out[key] = comboMealStats(list, typeKeys, limit).topCombos;
    });
    return out;
}
