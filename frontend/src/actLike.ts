// "Act Like" presets: each turns a category into a behavior template. Choosing
// one seeds a set of custom fields and selects how entries render/behave.

import type { Category, FieldDef, FieldType } from './api'

export type ViewMode =
  | 'plain'
  | 'todo'
  | 'tracker'
  | 'journal'
  | 'collection'
  | 'ledger'
  | 'habit'
  | 'reflection'
  | 'board'

interface FieldTemplate {
  label: string
  type: FieldType
  options?: string[]
  required?: boolean
}

export interface ActLikePreset {
  key: string
  label: string
  icon: string
  view: ViewMode
  description: string
  fields: FieldTemplate[]
}

export const ACT_LIKE_PRESETS: ActLikePreset[] = [
  {
    key: 'plain',
    label: 'Plain (table)',
    icon: '📋',
    view: 'plain',
    description: 'A simple table of entries. You define all fields.',
    fields: [],
  },
  {
    key: 'todo',
    label: 'Todo',
    icon: '✅',
    view: 'todo',
    description: 'A checklist. Tick items done; completed items move down.',
    fields: [
      { label: 'Task', type: 'text', required: true },
      { label: 'Done', type: 'checkbox' },
      { label: 'Due', type: 'date' },
      { label: 'Priority', type: 'select', options: ['low', 'medium', 'high'] },
    ],
  },
  {
    key: 'goals',
    label: 'Goals / Plans',
    icon: '🎯',
    view: 'todo',
    description: 'Track goals with a done tick and target date.',
    fields: [
      { label: 'Goal', type: 'text', required: true },
      { label: 'Done', type: 'checkbox' },
      { label: 'Target', type: 'date' },
      { label: 'Horizon', type: 'select', options: ['short', 'long'] },
      { label: 'Notes', type: 'textarea' },
    ],
  },
  {
    key: 'tracker',
    label: 'Tracker',
    icon: '📈',
    view: 'tracker',
    description: 'Track a number over time with a trend chart and stats.',
    fields: [
      { label: 'Value', type: 'number', required: true },
      { label: 'Date', type: 'date', required: true },
      { label: 'Note', type: 'text' },
    ],
  },
  {
    key: 'gym',
    label: 'Gym progress',
    icon: '🏋️',
    view: 'tracker',
    description: 'Log lifts over time; charts your weight/number progress.',
    fields: [
      { label: 'Weight', type: 'number', required: true },
      { label: 'Date', type: 'date', required: true },
      { label: 'Exercise', type: 'text' },
      { label: 'Reps', type: 'number' },
      { label: 'Sets', type: 'number' },
    ],
  },
  {
    key: 'money',
    label: 'Money tracking',
    icon: '💸',
    view: 'ledger',
    description: 'Income & expenses with totals and a monthly chart.',
    fields: [
      { label: 'Title', type: 'text', required: true },
      { label: 'Amount', type: 'number', required: true },
      { label: 'Type', type: 'select', options: ['expense', 'income'] },
      { label: 'Date', type: 'date', required: true },
      { label: 'Note', type: 'text' },
    ],
  },
  {
    key: 'habit',
    label: 'Habit',
    icon: '🔁',
    view: 'habit',
    description: 'Daily check-ins with a current streak and completion count.',
    fields: [
      { label: 'Date', type: 'date', required: true },
      { label: 'Done', type: 'checkbox' },
      { label: 'Note', type: 'text' },
    ],
  },
  {
    key: 'books',
    label: 'Books',
    icon: '📚',
    view: 'collection',
    description: 'A reading list with status and rating.',
    fields: [
      { label: 'Title', type: 'text', required: true },
      { label: 'Author', type: 'text' },
      { label: 'Status', type: 'select', options: ['to-read', 'reading', 'read'] },
      { label: 'Rating', type: 'rating' },
      { label: 'Notes', type: 'textarea' },
    ],
  },
  {
    key: 'movies',
    label: 'Movies / Watchlist',
    icon: '🎬',
    view: 'collection',
    description: 'A watchlist with status and rating.',
    fields: [
      { label: 'Title', type: 'text', required: true },
      { label: 'Status', type: 'select', options: ['to-watch', 'watching', 'watched'] },
      { label: 'Rating', type: 'rating' },
      { label: 'Notes', type: 'textarea' },
    ],
  },
  {
    key: 'music',
    label: 'Music / Songs',
    icon: '🎵',
    view: 'collection',
    description: 'Songs or albums to listen to, with status and rating.',
    fields: [
      { label: 'Title', type: 'text', required: true },
      { label: 'Artist', type: 'text' },
      { label: 'Status', type: 'select', options: ['to-listen', 'listened'] },
      { label: 'Rating', type: 'rating' },
      { label: 'Notes', type: 'textarea' },
    ],
  },
  {
    key: 'journal',
    label: 'Journal',
    icon: '📔',
    view: 'journal',
    description: 'A timeline of dated, free-text entries.',
    fields: [
      { label: 'Title', type: 'text' },
      { label: 'Entry', type: 'textarea' },
      { label: 'Date', type: 'date' },
    ],
  },
  {
    key: 'daily',
    label: 'Daily input',
    icon: '🌤️',
    view: 'journal',
    description: 'A daily log with mood and free text.',
    fields: [
      { label: 'Date', type: 'date' },
      { label: 'Mood', type: 'select', options: ['great', 'good', 'ok', 'bad', 'awful'] },
      { label: 'Entry', type: 'textarea' },
    ],
  },
  {
    key: 'rightwrong',
    label: 'Right & Wrong',
    icon: '⚖️',
    view: 'journal',
    description: 'Log things you did right or wrong, with reflection.',
    fields: [
      { label: 'What happened', type: 'textarea', required: true },
      { label: 'Kind', type: 'select', options: ['right', 'wrong'] },
      { label: 'Reflection', type: 'textarea' },
      { label: 'Date', type: 'date' },
    ],
  },
  {
    key: 'improve',
    label: 'Reflect & improve',
    icon: '🌱',
    view: 'reflection',
    description:
      'Log what you did, how to improve, and whether you improved next time.',
    fields: [
      { label: 'Date', type: 'date' },
      { label: 'What I did', type: 'textarea', required: true },
      { label: 'How to improve', type: 'textarea' },
      { label: 'Improved?', type: 'select', options: ['not yet', 'partly', 'yes'] },
    ],
  },
  {
    key: 'kanban',
    label: 'Board / Kanban (Jira-like)',
    icon: '🗂️',
    view: 'board',
    description:
      'A board of cards in columns by status — drag cards between columns to change status.',
    fields: [
      { label: 'Title', type: 'text', required: true },
      { label: 'Status', type: 'select', options: ['To Do', 'In Progress', 'Done'] },
      { label: 'Priority', type: 'select', options: ['Low', 'Medium', 'High'] },
      { label: 'Assignee', type: 'text' },
      { label: 'Description', type: 'textarea' },
      { label: 'Due', type: 'date' },
    ],
  },
]

export function getPreset(key: string | null | undefined): ActLikePreset | undefined {
  return ACT_LIKE_PRESETS.find((p) => p.key === key)
}

export function viewOf(cat: Pick<Category, 'act_like'>): ViewMode {
  return getPreset(cat.act_like)?.view ?? 'plain'
}

// --- field detection: keep behaviors robust if the user renames fields ---
export function firstOfType(fields: FieldDef[], type: FieldType): FieldDef | undefined {
  return fields.find((f) => f.type === type)
}
export function titleFieldOf(fields: FieldDef[]): FieldDef | undefined {
  return firstOfType(fields, 'text') ?? firstOfType(fields, 'textarea')
}
