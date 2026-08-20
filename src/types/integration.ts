import type { ThemeDefinition } from "./theme";

export type TargetKind = "system" | "gui" | "tui" | "custom";
export type TargetGroup = "system" | "terminal" | "developer" | "tui" | "custom";

export interface ThemeTarget {
  id: string;
  name: string;
  kind: TargetKind;
  group?: TargetGroup;
  detected: boolean;
  detail: string;
  icon?: string;
  restartRequired?: boolean;
}

export interface ApplyResult {
  targetId: string;
  targetName: string;
  status: "applied" | "skipped" | "failed";
  message: string;
  restartRequired?: boolean;
}

export interface ThemeAdapter {
  target: ThemeTarget;
  apply(theme: ThemeDefinition): Promise<ApplyResult>;
  restore(): Promise<ApplyResult>;
}
