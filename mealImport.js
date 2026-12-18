// 從網址參數解析外部匯入的餐點（供 Gemini 一鍵匯入連結使用）
//
// 支援兩種格式：
// 1. 扁平查詢參數（推薦，LLM 產生最不易出錯，且使用 k/p/f/c 標籤避免欄位順序混淆）：
//    - 單一餐點：?import=1&name=雞胸肉&k=220&c=0&p=46&f=3
//    - 組合餐點：?import=1&name=海鮮火鍋&item=海鮮總匯;k320;p56;f5.3;c8.5&item=純蔬菜盤;k105;p7;f1;c12
//    - 選填欄位：date=YYYY-MM-DD、time=HH:MM、type=breakfast|lunch|dinner|snack、amount、unit
//    - item 也支援「|」分隔與無標籤位置順序（名稱;熱量;淨碳水;蛋白;脂肪;份量;單位）
// 2. JSON 備援：?import={"name":"...","kcal":...,"items":[...]}

const VALID_TYPES = new Set(['breakfast', 'lunch', 'dinner', 'snack']);
const TYPE_ALIAS = {
    breakfast: 'breakfast', 早餐: 'breakfast', 早: 'breakfast',
    lunch: 'lunch', 午餐: 'lunch', 午: 'lunch',
    dinner: 'dinner', 晚餐: 'dinner', 晚: 'dinner',
    snack: 'snack', 點心: 'snack', 宵夜: 'snack', 下午茶: 'snack'
};

const IMPORT_PARAM_KEYS = [
    'import', 'name', 'n', 'date', 'd', 'time', 't', 'type', 'mealType',
    'amount', 'a', 'amt', 'unit', 'u',
    'k', 'kcal', 'cal', 'calories',
    'c', 'carb', 'carbs',
    'p', 'pro', 'protein',
    'f', 'fat',
    'item'
];

const round2 = (n) => Number(Number(n).toFixed(2));

// 解析數值：支援單位殘留（如 320kcal、5.3g）與區間值（如 290-350、290–350、290~350，取中間值）
export function parseImportNumber(raw) {
    if (typeof raw === 'number') {
        return Number.isFinite(raw) && raw > 0 ? round2(raw) : 0;
    }
    const str = String(raw ?? '').trim().replace(/,/g, '');
    if (!str) return 0;

    const rangeMatch = str.match(/(\d+(?:\.\d+)?)\s*[-–—~～]\s*(\d+(?:\.\d+)?)/);
    if (rangeMatch) {
        const a = Number(rangeMatch[1]);
        const b = Number(rangeMatch[2]);
        if (Number.isFinite(a) && Number.isFinite(b)) {
            return round2(Math.max(0, (a + b) / 2));
        }
    }

    const numMatch = str.match(/-?\d+(?:\.\d+)?/);
    if (!numMatch) return 0;
    const val = Number(numMatch[0]);
    return Number.isFinite(val) && val > 0 ? round2(val) : 0;
}

const normalizeDate = (raw) => {
    const s = String(raw ?? '').trim();
    const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!m) return null;
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    const dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

const normalizeTime = (raw) => {
    const s = String(raw ?? '').trim();
    const m = s.match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const h = Number(m[1]), mi = Number(m[2]);
    if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
    return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
};

const normalizeType = (raw) => {
    const key = String(raw ?? '').trim().toLowerCase();
    return TYPE_ALIAS[key] || (VALID_TYPES.has(key) ? key : null);
};

const normalizeUnit = (raw) => {
    const s = String(raw ?? '').trim().toLowerCase().replace(/\./g, '');
    if (s === 'g' || s === 'gram' || s === 'grams' || s === '克' || s === '公克') return 'g';
    if (s === 'ml' || s === 'cc' || s === '毫升') return 'ml';
    return '份';
};

// 解析份量與單位（支援分開給 a=400, u=g，或合併寫成 a=400g / 360-440g / 250ml / 2份）
// 單位會對齊介面 <select> 僅有的三個選項：'份'、'g'、'ml'
export function parseAmountAndUnit(rawAmount, rawUnit) {
    const amount = parseImportNumber(rawAmount) || 1;
    const explicitUnit = String(rawUnit ?? '').trim();
    if (explicitUnit) {
        return { amount, unit: normalizeUnit(explicitUnit) };
    }
    const str = String(rawAmount ?? '').trim();
    const suffixMatch = str.match(/(g|grams?|公克|克|ml|c\.?c\.?|毫升|份)\s*$/i);
    return { amount, unit: suffixMatch ? normalizeUnit(suffixMatch[1]) : '份' };
}

const makeItem = ({ name = '', amount = 1, unit = '', calories = 0, carbs = 0, protein = 0, fat = 0 }) => {
    const cleanName = String(name ?? '').trim();
    const parsed = parseAmountAndUnit(amount, unit);
    const item = {
        name: cleanName,
        amount: parsed.amount,
        unit: parsed.unit,
        calories: parseImportNumber(calories),
        carbs: parseImportNumber(carbs),
        protein: parseImportNumber(protein),
        fat: parseImportNumber(fat),
        qInput: '',
        _amt: parsed.amount
    };
    const hasData = item.name || item.calories > 0 || item.carbs > 0 || item.protein > 0 || item.fat > 0;
    return hasData ? item : null;
};

// 解析單一 item 字串（支援 ; 或 | 分隔，優先辨識 k/c/p/f/a/u 標籤，無標籤則依預設順序）
export function parseItemToken(raw) {
    if (!raw || typeof raw !== 'string') return null;
    const parts = raw.split(/[;|]/).map(s => s.trim()).filter(Boolean);
    if (parts.length === 0) return null;

    const name = parts[0];
    const rest = parts.slice(1);
    const tagged = {};
    let hasTag = false;

    for (const token of rest) {
        // 支援省略 a 前綴的份量＋單位寫法（如 400g、360-440g、250ml、2份）
        const bareQty = token.match(/^(\d+(?:\.\d+)?(?:\s*[-–—~～]\s*\d+(?:\.\d+)?)?)\s*(g|grams?|公克|克|ml|c\.?c\.?|毫升|份)$/i);
        if (bareQty) {
            tagged.amount = token;
            hasTag = true;
            continue;
        }
        const m = token.match(/^(kcal|calories|cal|k|carbs|carb|c|碳|protein|pro|p|蛋|fat|f|脂|amount|amt|a|unit|u)\s*[:=]?\s*(.+)$/i);
        if (!m) continue;
        const prefix = m[1].toLowerCase();
        const val = m[2].trim();
        if (prefix === 'u' || prefix === 'unit') {
            if (val) { tagged.unit = val; hasTag = true; }
            continue;
        }
        // 避免把純文字誤認成帶標籤數值（例如 unit 欄位寫成 "cup"）
        if (!/\d/.test(val)) continue;
        hasTag = true;
        if (prefix === 'k' || prefix === 'cal' || prefix === 'kcal' || prefix === 'calories') tagged.calories = val;
        else if (prefix === 'c' || prefix === 'carb' || prefix === 'carbs' || prefix === '碳') tagged.carbs = val;
        else if (prefix === 'p' || prefix === 'pro' || prefix === 'protein' || prefix === '蛋') tagged.protein = val;
        else if (prefix === 'f' || prefix === 'fat' || prefix === '脂') tagged.fat = val;
        else if (prefix === 'a' || prefix === 'amt' || prefix === 'amount') tagged.amount = val;
    }

    if (hasTag) {
        return makeItem({ name, ...tagged });
    }

    return makeItem({
        name,
        calories: rest[0],
        carbs: rest[1],
        protein: rest[2],
        fat: rest[3],
        amount: rest[4],
        unit: rest[5]
    });
}

const pickFirst = (params, keys) => {
    for (const k of keys) {
        const v = params.get(k);
        if (v !== null && v !== '') return v;
    }
    return null;
};

const finalizePayload = (raw) => {
    const items = (raw.items || []).filter(Boolean);
    const explicitName = String(raw.name ?? '').trim();
    const derivedName = items.length > 0 ? items.map(i => i.name).filter(Boolean).join(' + ') : '';
    const name = explicitName || derivedName;

    const sum = (key) => round2(items.reduce((acc, it) => acc + (Number(it[key]) || 0), 0));
    const calories = items.length > 0 ? sum('calories') : parseImportNumber(raw.calories);
    const carbs = items.length > 0 ? sum('carbs') : parseImportNumber(raw.carbs);
    const protein = items.length > 0 ? sum('protein') : parseImportNumber(raw.protein);
    const fat = items.length > 0 ? sum('fat') : parseImportNumber(raw.fat);
    const { amount, unit } = parseAmountAndUnit(raw.amount, raw.unit);

    if (!name && items.length === 0 && calories === 0 && carbs === 0 && protein === 0 && fat === 0) {
        return null;
    }

    return {
        date: normalizeDate(raw.date),
        time: normalizeTime(raw.time),
        type: normalizeType(raw.type),
        name,
        hasExplicitName: explicitName.length > 0,
        amount,
        unit,
        calories,
        carbs,
        protein,
        fat,
        items
    };
};

const parseJsonImport = (jsonStr) => {
    try {
        const obj = JSON.parse(jsonStr);
        if (!obj || typeof obj !== 'object') return null;
        const items = Array.isArray(obj.items)
            ? obj.items.map(it => typeof it === 'string'
                ? parseItemToken(it)
                : makeItem({
                    name: it?.name,
                    amount: it?.amount ?? it?.a,
                    unit: it?.unit ?? it?.u,
                    calories: it?.calories ?? it?.kcal ?? it?.k,
                    carbs: it?.carbs ?? it?.carb ?? it?.c,
                    protein: it?.protein ?? it?.pro ?? it?.p,
                    fat: it?.fat ?? it?.f
                }))
            : [];
        return finalizePayload({
            date: obj.date ?? obj.d,
            time: obj.time ?? obj.t,
            type: obj.type ?? obj.mealType,
            name: obj.name ?? obj.n,
            amount: obj.amount ?? obj.a,
            unit: obj.unit ?? obj.u,
            calories: obj.calories ?? obj.kcal ?? obj.k,
            carbs: obj.carbs ?? obj.carb ?? obj.c,
            protein: obj.protein ?? obj.pro ?? obj.p,
            fat: obj.fat ?? obj.f,
            items
        });
    } catch {
        return null;
    }
};

// 整理使用者手動貼上的內容：支援純 import=...、?import=...、完整網址、
// Markdown 連結 [文字](網址)、程式碼區塊／反引號包裹與純 JSON。
const normalizeRawImportInput = (raw) => {
    let s = String(raw ?? '').trim();
    if (!s) return '';
    s = s.replace(/^```[\w-]*\s*/, '').replace(/\s*```$/, '').trim();
    s = s.replace(/^[`<"']+/, '').replace(/[`>"']+$/, '').trim();
    const mdLink = s.match(/\]\(([^)]+)\)/);
    if (mdLink) s = mdLink[1].trim();
    if (s.startsWith('{')) return s;
    s = s.replace(/[\r\n]+/g, '');
    const qIdx = s.indexOf('?');
    if (qIdx !== -1 && (/^https?:\/\//i.test(s) || qIdx === 0 || s.slice(qIdx + 1).includes('import='))) {
        s = s.slice(qIdx + 1);
    }
    const hashIdx = s.indexOf('#');
    if (hashIdx !== -1) s = s.slice(0, hashIdx);
    return s;
};

export function parseMealImport(searchOrParams) {
    if (!searchOrParams) return null;
    let params;
    if (searchOrParams instanceof URLSearchParams) {
        params = searchOrParams;
    } else {
        const normalized = normalizeRawImportInput(searchOrParams);
        if (!normalized) return null;
        if (normalized.startsWith('{')) return parseJsonImport(normalized);
        params = new URLSearchParams(normalized);
    }

    const flag = params.get('import');
    if (flag === null) return null;
    const trimmedFlag = flag.trim();
    if (trimmedFlag === '0' || trimmedFlag.toLowerCase() === 'false') return null;

    if (trimmedFlag.startsWith('{')) {
        return parseJsonImport(trimmedFlag);
    }

    const items = params.getAll('item').map(parseItemToken).filter(Boolean);
    return finalizePayload({
        date: pickFirst(params, ['date', 'd']),
        time: pickFirst(params, ['time', 't']),
        type: pickFirst(params, ['type', 'mealType']),
        name: pickFirst(params, ['name', 'n']),
        amount: pickFirst(params, ['amount', 'a', 'amt']),
        unit: pickFirst(params, ['unit', 'u']),
        calories: pickFirst(params, ['k', 'kcal', 'cal', 'calories']),
        carbs: pickFirst(params, ['c', 'carb', 'carbs']),
        protein: pickFirst(params, ['p', 'pro', 'protein']),
        fat: pickFirst(params, ['f', 'fat']),
        items
    });
}

// 移除網址列中的匯入參數，避免重新整理時重複彈出新增餐點視窗
export function stripImportSearch(search) {
    const params = new URLSearchParams(String(search ?? '').replace(/^\?/, ''));
    IMPORT_PARAM_KEYS.forEach(k => params.delete(k));
    const next = params.toString();
    return next ? `?${next}` : '';
}
