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
export type Model = { id: string; label: string; provider: 'kie' | 'gemini'; available: boolean };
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
  models: Model[];
  tasks: TaskInfo[];
  metrics: Metric[]; // current UTC date plus 29 previous UTC dates
};
export type Trial = { model: string; durationMs: number; output?: string; error?: string };
