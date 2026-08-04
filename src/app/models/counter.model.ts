export type WorkspaceMode = 'counter' | 'checkbox';

export interface Category {
  id: string;
  name: string;
  count: number;       // used in counter mode
  checked?: boolean;   // used in checkbox mode
  /** Rubrikrad — grupperar punkterna under sig fram till nästa rubrik. Kan inte bockas av. */
  isSection?: boolean;
  /**
   * En kort etikett på punkten. Fri text med flit: den kan vara en person som
   * varken har appen eller ett konto ("Andreas"), men lika gärna en butik, en
   * dag eller ett rum. Därför ingen uid-referens och ingen fast betydelse —
   * vad den *betyder* i en given lista bestämmer `Workspace.labelName`.
   */
  label?: string;
}

/** Punkterna i en lista utan rubrikrader. Allt som räknas ska räknas på denna. */
export function listItems(categories: Category[]): Category[] {
  return categories.filter(c => !c.isSection);
}

/** Punkter och avbockade i gruppen som börjar på den här rubriken. */
export function sectionProgress(
  categories: Category[],
  section: Category,
): { checked: number; total: number } {
  let checked = 0;
  let total = 0;
  let inside = false;
  for (const c of categories) {
    if (c.isSection) {
      if (inside) break;
      inside = c.id === section.id;
      continue;
    }
    if (!inside) continue;
    total++;
    if (c.checked) checked++;
  }
  return { checked, total };
}

/** Standardnamnet på etikettbegreppet när en lista inte döpt sitt eget. */
export const DEFAULT_LABEL_NAME = 'Etikett';

/** Vad etiketterna kallas i den här listan. Titelform, t.ex. "Ansvarig". */
export function labelNameOf(workspace: Pick<Workspace, 'labelName'>): string {
  return workspace.labelName?.trim() || DEFAULT_LABEL_NAME;
}

/**
 * Samma namn för bruk mitt i en mening: "Utan ansvarig", "Per butik".
 * Alla rubriker använder singularform med flit — att böja ett användarvalt
 * ord i plural går inte att göra rätt på svenska.
 */
export function labelNameLower(workspace: Pick<Workspace, 'labelName'>): string {
  return labelNameOf(workspace).toLocaleLowerCase('sv');
}

/**
 * Avatarfärger. Delas av workspace-avatarer och etikettbrickor så att en
 * etikett och en lista ser ut att komma ur samma palett.
 */
const PALETTE = [
  '#1976d2', '#00897b', '#43a047', '#fb8c00',
  '#e53935', '#8e24aa', '#00acc1', '#f4511e',
  '#5e35b1', '#6d4c41',
];

/**
 * Stabil färg ur en sträng. Samma summa-hash som workspace-avatarerna alltid
 * använt — byt den inte, då byter varje befintlig lista färg. Används numera
 * bara för workspace-avatarer, som visas en i taget; etiketter behöver
 * däremot vara skilda från varandra och färgas per lista, se nedan.
 */
export function paletteColor(seed: string): string {
  const hash = [...seed].reduce((acc, c) => acc + c.charCodeAt(0), 0);
  return PALETTE[hash % PALETTE.length];
}

/**
 * Samma färger som `PALETTE`, men ordnade så att varje prefix är maximalt
 * spritt (farthest-point). En lista med två etiketter får därför de två mest
 * olika färgerna, en med tre de tre mest olika, och så vidare.
 *
 * Uträknat, inte handplockat: minsta parvisa avstånd är dE 140 vid två
 * etiketter, 109 vid tre och 61 vid fem. Att hasha namnet gav i stället
 * ~18 för "Andreas" mot "Mea", och lät dessutom olika namn kollidera på
 * exakt samma färg. Ändra inte ordningen utan att räkna om den.
 */
const LABEL_PALETTE = [
  '#43a047', '#8e24aa', '#f4511e', '#6d4c41', '#00acc1',
  '#1976d2', '#fb8c00', '#00897b', '#e53935', '#5e35b1',
];

/**
 * Etiketterna i listan i den ordning de först förekommer. Ordningen bestämmer
 * färg, och första förekomst väljs med flit: en ny etikett hamnar sist och
 * flyttar därför inte färgen på de som redan finns.
 */
export function labelOrder(categories: Category[]): string[] {
  const byKey = new Map<string, string>();
  for (const c of listItems(categories)) {
    const name = c.label?.trim();
    if (name && !byKey.has(normalizeLabel(name))) byKey.set(normalizeLabel(name), name);
  }
  return [...byKey.values()];
}

/** Färg för plats `index` i listans etikettordning. */
export function labelColorAt(index: number): string {
  return LABEL_PALETTE[index % LABEL_PALETTE.length];
}

/**
 * Färg för en etikett utifrån dess plats i listan — garanterat skilda inom
 * samma lista upp till tio etiketter, därefter börjar paletten om.
 */
export function labelColorIn(categories: Category[], name: string): string {
  const key = normalizeLabel(name);
  const i = labelOrder(categories).findIndex(n => normalizeLabel(n) === key);
  return labelColorAt(i < 0 ? 0 : i);
}

/** Jämförelsenyckel. Skiftläge och blanksteg ska inte skapa två skilda etiketter. */
export function normalizeLabel(name: string): string {
  return name.trim().toLowerCase();
}

export interface LabelProgress {
  /** Stavningen som skrevs in först — visas som den är. */
  name: string;
  checked: number;
  total: number;
}

/** Varje etikett i listan med sin egen delsumma, plus antalet punkter utan etikett. */
export function labelSummary(
  categories: Category[],
): { labels: LabelProgress[]; unlabelled: number } {
  const byKey = new Map<string, LabelProgress>();
  let unlabelled = 0;

  for (const c of listItems(categories)) {
    const name = c.label?.trim();
    if (!name) {
      if (!c.checked) unlabelled++;
      continue;
    }
    const key = normalizeLabel(name);
    const entry = byKey.get(key) ?? { name, checked: 0, total: 0 };
    entry.total++;
    if (c.checked) entry.checked++;
    byKey.set(key, entry);
  }

  return {
    labels: [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name, 'sv')),
    unlabelled,
  };
}

/** Etiketter som redan används i listan — underlag för autokomplettering. */
export function existingLabels(categories: Category[]): string[] {
  const byKey = new Map<string, string>();
  for (const c of listItems(categories)) {
    const name = c.label?.trim();
    if (name && !byKey.has(normalizeLabel(name))) {
      byKey.set(normalizeLabel(name), name);
    }
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, 'sv'));
}

export interface Workspace {
  id: string;
  title: string;
  ownerId: string;
  mode: WorkspaceMode; // defaults to 'counter' for existing workspaces
  /** UIDs of everyone who can access this workspace. */
  members: string[];
  /** Maps uid → email for display purposes. */
  memberEmails: { [uid: string]: string };
  categories: Category[];
  /** UIDs of members promoted to admin (co-owner). Can manage settings but not delete workspace. */
  admins?: string[];
  /** Show comment dialog after each change. History is always saved regardless. */
  enableComments?: boolean;
  /** Show the per-category history accordion. History is always saved regardless. */
  enableHistory?: boolean;
  /** Optional description / notes visible on the workspace card and view page. */
  notes?: string;
  /** Soft-deleted by owner; hidden from main list but restorable. */
  archived?: boolean;
  /** Allow anyone with the link to view this workspace without signing in. */
  isPublic?: boolean;
  /** Email of the last person who made a change (set on every logChange call). */
  lastActivityBy?: string;
  /** Timestamp of the last change (set on every logChange call). */
  lastActivityAt?: any;
  /** Token granting anyone with the link full membership. */
  inviteToken?: string;
  /**
   * Vad `Category.label` kallas i den här listan — "Ansvarig", "Butik", "Dag".
   * Tomt betyder standardordet. Titelform och singular; se `labelNameOf`.
   */
  labelName?: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string | null;
  photoURL: string | null;
}

export type ChangeType = 'increment' | 'decrement' | 'toggle_on' | 'toggle_off';

export interface ChangeEvent {
  id: string;
  workspaceId: string;
  categoryId: string;
  categoryName: string;
  changeType: ChangeType;
  previousValue: number | boolean;
  newValue: number | boolean;
  userId: string;
  userEmail: string;
  timestamp: any; // Firestore Timestamp
  comment?: string;
}
