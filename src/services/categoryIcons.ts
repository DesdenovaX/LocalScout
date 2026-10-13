import {
  Car,
  Cigarette,
  Coffee,
  Cookie,
  Dumbbell,
  Egg,
  Glasses,
  PanelsTopLeft,
  Pill,
  Printer,
  Scissors,
  Shirt,
  ShoppingCart,
  Store,
  Tv,
  Utensils,
  Wrench,
} from "lucide-react-native";

export function getCategoryIcon(label: string) {
  const norm = label.toLowerCase().trim();
  if (hasAny(norm, ["pharmacy", "medicine", "health", "صيدلية", "دواء", "علاج"])) return Pill;
  if (hasAny(norm, ["print", "printing", "copy", "مطبعة", "طباعة", "تصوير مستندات"])) return Printer;
  if (hasAny(norm, ["glass", "mirror", "زجاج", "مرايات", "مرايا"])) return PanelsTopLeft;
  if (hasAny(norm, ["vape", "tobacco", "smoke", "سجائر", "دخان", "فيب"])) return Cigarette;
  if (hasAny(norm, ["egg", "بيض"])) return Egg;
  if (hasAny(norm, ["supermarket", "grocery", "market", "vegetable", "fruit", "بقالة", "سوبر", "خضروات", "خضار"])) {
    return ShoppingCart;
  }
  if (hasAny(norm, ["bakery", "bread", "pastry", "مخبز", "خبز", "عيش"])) return Cookie;
  if (hasAny(norm, ["cafe", "coffee", "tea", "كافيه", "قهوة", "شاي"])) return Coffee;
  if (hasAny(norm, ["gym", "fitness", "sports", "جيم", "لياقة", "رياضة"])) return Dumbbell;
  if (hasAny(norm, ["restaurant", "food", "مطعم", "طعام", "اكل", "أكل"])) return Utensils;
  if (hasAny(norm, ["barber", "salon", "beauty", "حلاق", "تجميل", "شعر"])) return Scissors;
  if (hasAny(norm, ["repair", "workshop", "plumbing", "electrician", "صيانة", "ورشة", "سباكة", "كهرباء"])) return Wrench;
  if (hasAny(norm, ["optics", "glasses", "نظارات"])) return Glasses;
  if (hasAny(norm, ["tailor", "clothing", "خياطة", "ملابس"])) return Shirt;
  if (hasAny(norm, ["electronics", "device", "إلكترونيات", "الكترونيات", "أجهزة", "اجهزة"])) return Tv;
  if (hasAny(norm, ["car", "tire", "سيارات", "بنشر", "كاوتش"])) return Car;
  return Store;
}

function hasAny(value: string, terms: string[]) {
  return terms.some((term) => value.includes(term.toLowerCase()));
}
