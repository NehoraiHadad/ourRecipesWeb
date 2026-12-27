import type { AiModelAssignment } from '../models';

export const tasks = ['suggest', 'refine', 'reformat', 'optimize_steps', 'menu_agent', 'transcribe', 'image', 'infographic'] as const;
export type Task = typeof tasks[number];
export type ModelPlan = { primary: AiModelAssignment; fallback?: AiModelAssignment };
export type Choice = { primary: string; fallback: string | null };
export type Settings = {
  version: number;
  overrides: Partial<Record<Task, Choice>>;
  prices: Record<string, number>; // USD per 1,000 attempts
};
export type Model = { id: string; label: string; provider: 'kie' | 'gemini'; available: boolean; builtin?: boolean; capabilities?: Capability[] };
export type TaskInfo = {
  id: Task;
  label: string;
  defaults: Choice;
  primaryOptions: string[];
  fallbackOptions: string[];
};
export type Metric = {
  task: Task;
  model: string;
  attempts: number;
  successes: number;
  averageMs: number;
  costUsd: number | null;
  trial: boolean;
};
export type Dashboard = Settings & {
  discovery?: Discovery;
  custom?: Verified[];
  availableProviders?: { kie: boolean; gemini: boolean; googleImage: boolean };
  models: Model[];
  tasks: TaskInfo[];
  metrics: Metric[]; // current UTC date plus 29 previous UTC dates
};
export type Trial = { model: string; durationMs: number; output?: string; error?: string };

export const capabilityNames = ['recipe', 'steps', 'menu', 'transcribe', 'image', 'infographic'] as const;
export type Capability = typeof capabilityNames[number];
export type Verified = { id: string; capability: Capability; verifiedAt: string };
export type Lifecycle = {
  status: 'scheduled' | 'retired' | 'deprecated' | 'redirected' | 'active';
  date?: string;
  replacement?: string;
  source: string;
};
export type Discovery = {
  partial?: boolean;
  ids: string[];
  lifecycle: Record<string, Lifecycle>;
  warnings: string[];
  checkedAt: string;
};
