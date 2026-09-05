import { FIXED_CATEGORIES } from "../constants/categories";
import { getCategoryAliases, getManagedCategories } from "./categories";
import { getCategorySearchTerms } from "./categoryLabels";

export type FuzzySuggestion = {
  value: string;
  score: number;
  isCategory: boolean;
};

const normalize = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[إأآا]/g, "ا")
    .replace(/[ى]/g, "ي")
    .replace(/[ة]/g, "ه")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ");

function levenshtein(a: string, b: string) {
  const matrix = Array.from({ length: a.length + 1 }, (_, row) => [row]);
  for (let col = 1; col <= b.length; col += 1) {
    matrix[0][col] = col;
  }
  for (let row = 1; row <= a.length; row += 1) {
    for (let col = 1; col <= b.length; col += 1) {
      const cost = a[row - 1] === b[col - 1] ? 0 : 1;
      matrix[row][col] = Math.min(matrix[row - 1][col] + 1, matrix[row][col - 1] + 1, matrix[row - 1][col - 1] + cost);
    }
  }
  return matrix[a.length][b.length];
}

function scoreCandidate(input: string, candidate: string) {
  const target = normalize(candidate);
  if (!input || !target) {
    return 0;
  }
  if (target === input) {
    return 100;
  }
  if (target.startsWith(input)) {
    return 88;
  }
  if (target.includes(input)) {
    return 78;
  }
  const distance = levenshtein(input, target);
  return Math.max(0, 70 - distance * 12);
}

const ITEM_TO_CATEGORY_MAP: { [category: string]: string[] } = {
  صيدلية: [
    "panadol",
    "panadol extra",
    "pandol",
    "paracetamol",
    "acetaminophen",
    "aspirin",
    "ibuprofen",
    "brufen",
    "advil",
    "cataflam",
    "voltaren",
    "amoxicillin",
    "augmentin",
    "azithromycin",
    "zithromax",
    "flagyl",
    "antinal",
    "zyrtec",
    "cetirizine",
    "claritine",
    "loratadine",
    "telfast",
    "nexium",
    "omeprazole",
    "insulin",
    "metformin",
    "glucophage",
    "congestal",
    "flurest",
    "strepsils",
    "ciprofar",
    "ciprobay",
    "aldomet",
    "medication",
    "medicine",
    "pill",
    "pills",
    "tablet",
    "tablets",
    "capsule",
    "capsules",
    "drug",
    "pharmacy",
    "vitamin",
    "vitamins",
    "cough syrup",
    "syrup",
    "ointment",
    "drops",
    "eye drops",
    "antibiotic",
    "painkiller",
    "pain reliever",
    "fever medicine",
    "cold medicine",
    "flu medicine",
    "bandaid",
    "bandage",
    "cosmetic",
    "بنادول",
    "بانادول",
    "باراسيتامول",
    "اسبرين",
    "أسبرين",
    "بروفين",
    "ايبوبروفين",
    "إيبوبروفين",
    "ادفيل",
    "كتافلام",
    "كاتافلام",
    "فولتارين",
    "اموكسيسيلين",
    "أموكسيسيلين",
    "اوجمنتين",
    "أوجمنتين",
    "زيثروماكس",
    "فلاجيل",
    "انتينال",
    "أنتينال",
    "زيرتك",
    "سيتريزين",
    "كلاريتين",
    "لوراتادين",
    "تلفاست",
    "نيكسيوم",
    "نكسيم",
    "اوميبرازول",
    "أوميبرازول",
    "انسولين",
    "إنسولين",
    "ميتفورمين",
    "جلوكوفاج",
    "دواء",
    "ادوية",
    "أدوية",
    "كونجستال",
    "فلورست",
    "ستربسلز",
    "سيبروفار",
    "سيبروباي",
    "الدوميت",
    "علاج",
    "صيدلية",
    "حبوب",
    "اقراص",
    "أقراص",
    "كبسول",
    "كبسولات",
    "شريط",
    "شراب",
    "شراب كحة",
    "كحه",
    "كحة",
    "مرهم",
    "قطرة",
    "قطره",
    "حقنة",
    "حقن",
    "فيتامين",
    "مسكن",
    "خافض حرارة",
    "مضاد حيوي",
    "مطهر",
    "ضمادة",
    "كمامة",
    "برد",
    "انفلونزا",
    "إنفلونزا",
  ],
  "محل خضروات": [
    "tomato",
    "cucumber",
    "potato",
    "onion",
    "garlic",
    "carrot",
    "lettuce",
    "apple",
    "banana",
    "orange",
    "fruit",
    "vegetable",
    "strawberry",
    "lemon",
    "lime",
    "pepper",
    "mint",
    "parsley",
    "grape",
    "watermelon",
    "peach",
    "mango",
    "vegetables",
    "fruits",
    "طماطم",
    "خيار",
    "بطاطس",
    "بصل",
    "ثوم",
    "جزر",
    "توم",
    "تفاح",
    "موز",
    "برتقال",
    "خضار",
    "خضروات",
    "فاكهة",
    "ليمون",
    "فراولة",
    "نعناع",
    "بقدونس",
    "كزبرة",
    "جرجير",
    "فلفل",
    "بطيخ",
    "خوخ",
    "مانجو",
    "عنب",
    "توت",
  ],
  "محل بقالة": [
    "milk",
    "cheese",
    "oil",
    "sugar",
    "rice",
    "water",
    "juice",
    "soda",
    "snacks",
    "chips",
    "eggs",
    "soap",
    "shampoo",
    "laundry",
    "tea",
    "coffee",
    "butter",
    "yogurt",
    "cream",
    "flour",
    "pasta",
    "spaghetti",
    "sauce",
    "tuna",
    "ghee",
    "honey",
    "jam",
    "detergent",
    "grocery",
    "supermarket",
    "جبنة",
    "حليب",
    "لبن",
    "زيت",
    "سكر",
    "رز",
    "أرز",
    "مياه",
    "عصير",
    "شيبسي",
    "بيض",
    "صابون",
    "شامبو",
    "بقالة",
    "سوبرماركت",
    "شاي",
    "قهوة",
    "زبدة",
    "زبادي",
    "قشطة",
    "دقيق",
    "مكرونة",
    "صلصة",
    "تونة",
    "سمن",
    "عسل",
    "مربى",
    "منظف",
    "اريال",
    "تايد",
  ],
  مخبز: [
    "bread",
    "croissant",
    "cake",
    "biscuit",
    "toast",
    "cookies",
    "pastry",
    "bagel",
    "donut",
    "bun",
    "bakery",
    "عيش",
    "خبز",
    "كرواسون",
    "كيك",
    "بسكويت",
    "مخبز",
    "توست",
    "باتيه",
    "فينو",
    "بلدي",
    "كعك",
    "دونتس",
  ],
  جزارة: [
    "meat",
    "beef",
    "veal",
    "lamb",
    "mutton",
    "steak",
    "minced meat",
    "ground beef",
    "sausage",
    "liver",
    "butcher",
    "butchery",
    "meat shop",
    "لحمة",
    "لحم",
    "لحوم",
    "لحمه",
    "كبدة",
    "سجق",
    "كفتة",
    "مفروم",
    "عجل",
    "ضاني",
    "بتلو",
    "جزار",
    "جزارة",
  ],
  "محل دواجن": [
    "chicken",
    "poultry",
    "turkey",
    "duck",
    "fresh chicken",
    "chicken breast",
    "chicken thigh",
    "broiler",
    "poultry shop",
    "فراخ",
    "دواجن",
    "دجاج",
    "بط",
    "رومي",
    "صدور فراخ",
    "وراك فراخ",
    "فراخ بلدي",
  ],
  "محل أسماك": [
    "fish",
    "seafood",
    "shrimp",
    "salmon",
    "tilapia",
    "mullet",
    "sardine",
    "tuna fish",
    "fish shop",
    "سمك",
    "أسماك",
    "اسماك",
    "سي فود",
    "جمبري",
    "سلمون",
    "بلطي",
    "بوري",
    "سردين",
  ],
  مطعم: [
    "pizza",
    "burger",
    "shawarma",
    "kebab",
    "meal",
    "food",
    "lunch",
    "dinner",
    "crepe",
    "cooked pasta",
    "sandwich",
    "بيتزا",
    "برجر",
    "شاورما",
    "كباب",
    "وجبة",
    "مطعم",
    "أكل",
    "كريب",
    "حواوشي",
    "ساندوتش",
  ],
  كافيه: [
    "coffee",
    "tea",
    "latte",
    "cappuccino",
    "espresso",
    "drink",
    "nescafe",
    "iced coffee",
    "milkshake",
    "cafe",
    "قهوة",
    "شاي",
    "كافيه",
    "نسكافيه",
    "لاتيه",
    "مشروب",
    "عصير فرش",
    "ميلك شيك",
    "اسبريسو",
  ],
  "صيانة موبايل": [
    "mobile",
    "phone",
    "screen repair",
    "charger",
    "cable",
    "headphone",
    "powerbank",
    "repair",
    "maintenance",
    "تليفون",
    "موبايلي",
    "موبايل",
    "شاشة",
    "شاحن",
    "كابل",
    "سماعة",
    "باوربانك",
    "صيانة",
    "تصليح",
  ],
  "حلاقة رجالي": ["haircut", "shave", "beard", "barber", "grooming", "حلاقة", "شعر", "دقن", "صالون رجالي", "حلاق"],
  "تجميل نسائي": [
    "nails",
    "makeup",
    "hair salon",
    "waxing",
    "threading",
    "manicure",
    "pedicure",
    "beauty salon",
    "ميك اب",
    "مكياج",
    "شعر",
    "صالون نسائي",
    "باديكير",
    "مانيكير",
    "كوافير",
  ],
  "محل إلكترونيات": [
    "tv",
    "computer",
    "laptop",
    "screen",
    "headphone",
    "mouse",
    "keyboard",
    "printer",
    "router",
    "electronics",
    "تلفزيون",
    "كمبيوتر",
    "لابتوب",
    "سماعة",
    "شاشة",
    "ماوس",
    "كيبورد",
    "طابعة",
    "راوتر",
    "إلكترونيات",
  ],
  "محل أدوات كهربائية": [
    "electricity cable",
    "electricity cables",
    "electrical cable",
    "electrical cables",
    "electric cable",
    "electric cables",
    "cable",
    "cables",
    "wire",
    "wires",
    "extension cord",
    "socket",
    "switch",
    "plug",
    "lamp",
    "bulb",
    "led",
    "electrical supplies",
    "electric shop",
    "كابل",
    "كابلات",
    "سلك",
    "اسلاك",
    "أسلاك",
    "مشترك",
    "فيشة",
    "فيش",
    "مفتاح",
    "مفاتيح",
    "بريزة",
    "برايز",
    "لمبة",
    "لمبات",
    "ادوات كهربائية",
    "أدوات كهربائية",
  ],
  "ورشة سيارات": [
    "car",
    "engine",
    "oil change",
    "brakes",
    "mechanic",
    "car repair",
    "سيارة",
    "موتور",
    "زيت سيارات",
    "فرامل",
    "ميكانيكي",
    "تصليح سيارات",
  ],
  بنشر: ["tire", "wheel", "puncture", "tire repair", "كاوتش", "عجل", "بنشر", "تصليح كاوتش"],
};

const PHARMACY_CATEGORY = "صيدلية";
const PHARMACY_GENERIC_PATTERNS = [
  /\b\p{L}*(?:cillin|cycline|mycin|floxacin|prazole|statin|sartan|pril|olol|azole|vir)\b/iu,
  /\b(?:tab|tabs|tablet|tablets|cap|caps|capsule|capsules|syrup|ointment|drops|injection)\b/iu,
  /\b(?:dose|mg|mcg)\b/iu,
  /(?:دواء|ادويه|ادوية|علاج|حبوب|اقراص|كبسول|شراب|مرهم|قطره|قطرة|حقن|حقنه|مسكن|مضاد حيوي|خافض حراره|فيتامين)/u,
];

function findCategoriesFromItemName(input: string): string[] {
  const matched: string[] = [];
  const normalizedInput = normalize(input);
  const compactInput = normalizedInput.replace(/\s+/g, "");
  const words = normalizedInput.split(/\s+/);

  for (const category of Object.keys(ITEM_TO_CATEGORY_MAP)) {
    const keywords = ITEM_TO_CATEGORY_MAP[category];
    const hasMatch = keywords.some((keyword) => {
      const normKeyword = normalize(keyword);
      const compactKeyword = normKeyword.replace(/\s+/g, "");
      if (!normKeyword) {
        return false;
      }
      if (
        normalizedInput === normKeyword ||
        normalizedInput.includes(normKeyword) ||
        normKeyword.includes(normalizedInput) ||
        compactInput === compactKeyword ||
        compactInput.includes(compactKeyword)
      ) {
        return true;
      }
      return words.some((word) => word.length >= 3 && (word === normKeyword || word.includes(normKeyword) || normKeyword.includes(word)));
    });
    if (hasMatch) {
      matched.push(category);
    }
  }
  if (!matched.includes(PHARMACY_CATEGORY) && PHARMACY_GENERIC_PATTERNS.some((pattern) => pattern.test(normalizedInput))) {
    matched.push(PHARMACY_CATEGORY);
  }
  return matched;
}

export function getFuzzySuggestions(input: string, limit = 5, categories = getManagedCategories()): FuzzySuggestion[] {
  const normalizedInput = normalize(input);
  if (!normalizedInput) {
    return [];
  }

  const matchedCategoriesFromItem = findCategoriesFromItemName(normalizedInput);

  const candidates = uniqueCategories([...categories, ...FIXED_CATEGORIES]);

  return candidates
    .map((category) => {
      const aliases = Array.from(new Set([...getCategoryAliases(category), ...getCategorySearchTerms(category)]));
      const hasItemMatch = matchedCategoriesFromItem.includes(category);
      const itemScore = hasItemMatch ? 95 : 0;

      const score = Math.max(
        itemScore,
        scoreCandidate(normalizedInput, category),
        ...aliases.map((alias) => scoreCandidate(normalizedInput, alias))
      );
      return { value: category, score, isCategory: true };
    })
    .filter((suggestion) => suggestion.score >= 35)
    .sort((a, b) => b.score - a.score || a.value.localeCompare(b.value, "ar"))
    .slice(0, limit);
}

export function matchesKeyword(input: string, keywords: string[]) {
  const normalized = normalize(input);
  return keywords
    .flatMap((keyword) => getCategorySearchTerms(keyword))
    .some((keyword) => {
      const candidate = normalize(keyword);
      return candidate.includes(normalized) || normalized.includes(candidate) || scoreCandidate(normalized, candidate) >= 55;
    });
}

function uniqueCategories(categories: string[]) {
  const seen = new Set<string>();
  return categories.filter((category) => {
    const key = normalize(category).replace(/\s+/g, "");
    if (!key || seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}
