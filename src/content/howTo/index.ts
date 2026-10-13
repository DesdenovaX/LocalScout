import data from "./guides.json";
import { guideImages } from "./images";

export type GuideText = { en: string; ar: string };
export type GuideStep = { text: GuideText; imageKey?: string; target?: string; link?: { url: string; label: GuideText } };
export type HowToGuide = { id: string; group: string; title: GuideText; intro: GuideText; steps: GuideStep[]; note: GuideText };
export type GuideShot = { name: string; language: string; theme: string; dimensions: number[];
  controls: { label: string; text: string; bounds: string }[]; example?: string };
export const howToGuides: HowToGuide[] = data.guides;
export const guideGroups: Record<string, GuideText> = data.groups;
export const guideUpdated = data.updated;
const shots: GuideShot[] = data.shots;
const targets: Record<string, GuideText> = data.targets;

export function getGuideShot(key: string | undefined, language: "en" | "ar", theme: "light" | "dark") {
  if (!key) return undefined;
  const names = [`${language}-${theme}-${key}`, `${language}-dark-${key}`, `en-dark-${key}`, `ar-dark-${key}`, `reference-${key}`];
  const shot = names.map(name => shots.find(shot => shot.name === name)).find(Boolean);
  return shot && guideImages[shot.name] ? { ...shot, source: guideImages[shot.name] } : undefined;
}

export function getGuideHighlight(shot: GuideShot, target?: string) {
  if (!target) return undefined;
  const label = targets[target]?.[shot.language === "ar" ? "ar" : "en"] || target;
  const control = shot.controls.find(control => control.label === label || control.text === label);
  const bounds = control?.bounds.match(/\d+/g)?.map(Number);
  if (!bounds || bounds.length !== 4) return undefined;
  const [left, top, right, bottom] = bounds;
  const [width, height] = shot.dimensions;
  if (right <= left || bottom <= top || right > width || bottom > height) return undefined;
  return { left: left / width, top: top / height, width: (right - left) / width, height: (bottom - top) / height };
}

export function normalizeGuideSearch(value: string) {
  return value.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/\s+/g, " ").trim();
}

const searchText = new Map(howToGuides.map(guide => [guide.id, normalizeGuideSearch([
  guide.title.en, guide.title.ar, guide.intro.en, guide.intro.ar,
  ...guide.steps.flatMap(step => [step.text.en, step.text.ar]),
].join(" "))]));

export function searchHowToGuides(query: string) {
  const terms = normalizeGuideSearch(query).split(" ").filter(Boolean);
  return howToGuides.filter(guide => terms.every(term => searchText.get(guide.id)?.includes(term)));
}

export function guideLinkKind(url: string): "guide" | "external" | "invalid" {
  if (url.startsWith("#")) return howToGuides.some(guide => guide.id === url.slice(1)) ? "guide" : "invalid";
  return /^https:\/\//i.test(url) ? "external" : "invalid";
}
