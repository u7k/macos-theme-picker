import type { ThemeDefinition } from "./theme";

export type TargetKind = "system" | "gui" | "tui" | "custom";
export type TargetGroup = "system" | "browser" | "terminal" | "developer" | "tui" | "custom";

export interface ApplyFollowUp {
  openUrl?: string;
  application?: string;
  revealPath?: string;
  copyPath?: string;
  instructions?: string;
}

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
  actionRequired?: boolean;
  followUp?: ApplyFollowUp;
}

export interface ThemeAdapter {
  target: ThemeTarget;
  apply(theme: ThemeDefinition): Promise<ApplyResult>;
  restore(): Promise<ApplyResult>;
}
