export const HOTKEY_ACTIONS = ["toggle", "clickThrough", "listen", "answer", "panic"] as const;

export type HotkeyAction = (typeof HOTKEY_ACTIONS)[number];

export const HOTKEY_DEFAULTS: Record<HotkeyAction, string> = {
  toggle: "Control+Shift+Space",
  clickThrough: "Control+Shift+M",
  listen: "Control+Shift+L",
  answer: "Control+Shift+Enter",
  panic: "Control+Shift+X",
};

export const HOTKEY_LABELS: Record<HotkeyAction, string> = {
  toggle: "Show / hide overlay",
  clickThrough: "Toggle click-through",
  listen: "Start / stop listening",
  answer: "Answer now",
  panic: "Panic hide and clear",
};

const MODIFIERS: Record<string, string> = {
  ctrl: "Control",
  control: "Control",
  shift: "Shift",
  alt: "Alt",
  option: "Alt",
  super: "Super",
  meta: "Super",
  win: "Super",
  command: "Super",
  cmd: "Super",
  commandorcontrol: "CommandOrControl",
  cmdorctrl: "CommandOrControl",
};

const MODIFIER_ORDER = ["CommandOrControl", "Control", "Alt", "Shift", "Super"];

const KEYS: Record<string, string> = {
  space: "Space",
  esc: "Escape",
  escape: "Escape",
  enter: "Return",
  return: "Return",
  tab: "Tab",
  backspace: "Backspace",
  delete: "Delete",
  del: "Delete",
  insert: "Insert",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pagedown: "PageDown",
  up: "Up",
  down: "Down",
  left: "Left",
  right: "Right",
  plus: "Plus",
  minus: "Minus",
  comma: "Comma",
  period: "Period",
};

const FUNCTION_KEY = /^F([1-9]|1[0-9]|2[0-4])$/;

function normalizeKey(part: string): string | null {
  const lower = part.toLowerCase();
  if (KEYS[lower]) return KEYS[lower];
  if (/^[a-z]$/.test(lower)) return lower.toUpperCase();
  if (/^[0-9]$/.test(part)) return part;
  if (FUNCTION_KEY.test(part.toUpperCase())) return part.toUpperCase();
  return null;
}

/**
 * Turns user input ("ctrl + shift + l") into Electron's canonical form ("Control+Shift+L").
 * Returns null when the shortcut is unusable or would steal ordinary typing.
 */
export function normalizeAccelerator(input: string): string | null {
  if (typeof input !== "string") return null;
  const parts = input
    .split("+")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  const modifiers = new Set<string>();
  let key: string | null = null;

  for (const part of parts) {
    const modifier = MODIFIERS[part.toLowerCase()];
    if (modifier) {
      if (modifiers.has(modifier)) return null;
      modifiers.add(modifier);
      continue;
    }
    if (key) return null;
    key = normalizeKey(part);
    if (!key) return null;
  }

  if (!key) return null;
  if (modifiers.size === 0 && !FUNCTION_KEY.test(key)) return null;

  return [...MODIFIER_ORDER.filter((modifier) => modifiers.has(modifier)), key].join("+");
}
