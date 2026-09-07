import {
  Action,
  ActionPanel,
  Form,
  Icon,
  List,
  LocalStorage,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import { buildAdapters } from "../adapters";
import type { ApplyResult, TargetGroup, ThemeAdapter } from "../types/integration";
import type { ThemeDefinition } from "../types/theme";
import { createCodexHandoff } from "../lib/codex-handoff";
import { runFile } from "../lib/process";

const SELECTION_KEY = "selected-targets-v3";
const LEGACY_SELECTION_KEY = "selected-targets-v2";
const GROUPS: Array<{ id: TargetGroup; title: string; description: string }> = [
  { id: "system", title: "System", description: "macOS appearance and desktop" },
  { id: "browser", title: "Browsers", description: "Browser frame, tabs, toolbar, and new tab page" },
  { id: "terminal", title: "Terminal Emulators", description: "Detected terminals and active sessions" },
  { id: "developer", title: "Developer Apps", description: "Developer app and editor themes" },
  { id: "tui", title: "Terminal Tools", description: "Command-line interfaces" },
  { id: "custom", title: "Custom Integrations", description: "Locally added adapters" },
];

export function ApplyThemeForm({ theme }: { theme: ThemeDefinition }) {
  const [adapters, setAdapters] = useState<ThemeAdapter[]>([]);
  const [selections, setSelections] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [useCodex, setUseCodex] = useState(false);
  const [results, setResults] = useState<ApplyResult[] | null>(null);
  const { pop } = useNavigation();

  useEffect(() => {
    void (async () => {
      const loaded = await buildAdapters();
      const saved = await LocalStorage.getItem<string>(SELECTION_KEY);
      const legacy = saved ? undefined : await LocalStorage.getItem<string>(LEGACY_SELECTION_KEY);
      const selections = parseSelections(saved ?? legacy);
      if (!saved && legacy) selections.wallpaper = false;
      const nextSelections = Object.fromEntries(
        loaded.map((adapter) => [
          adapter.target.id,
          selections[adapter.target.id] ?? (adapter.target.detected && adapter.target.id !== "wallpaper"),
        ]),
      );
      setAdapters(loaded);
      setSelections(nextSelections);
      if (!saved && legacy) await LocalStorage.setItem(SELECTION_KEY, JSON.stringify(nextSelections));
      setLoading(false);
    })();
  }, []);

  const detected = useMemo(() => adapters.filter((adapter) => adapter.target.detected), [adapters]);
  const unavailable = useMemo(() => adapters.filter((adapter) => !adapter.target.detected), [adapters]);
  const selectedCount = detected.filter((adapter) => selections[adapter.target.id]).length;

  if (results) return <ApplyResults theme={theme} results={results} onDone={pop} />;

  async function submit(values: Record<string, unknown>) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Applying ${theme.name}` });
    await LocalStorage.setItem(SELECTION_KEY, JSON.stringify(selections));
    const applyResults: ApplyResult[] = [];
    for (const adapter of detected) {
      if (!selections[adapter.target.id]) continue;
      const adapterResult = await adapter.apply(theme);
      applyResults.push(adapterResult);
    }
    if (values.customizeAnotherApp) {
      const appName = String(values.applicationName ?? "").trim();
      if (appName) await createCodexHandoff(theme, appName);
      else
        applyResults.push({
          targetId: "codex",
          targetName: "Codex",
          status: "failed",
          message: "Application name is required",
        });
    }
    if (!applyResults.length) {
      toast.style = Toast.Style.Failure;
      toast.title = "Select at least one integration";
      toast.message = "Choose an installed target or customize another app with Codex.";
      return;
    }
    const failures = applyResults.filter((item) => item.status === "failed").length;
    toast.style = failures ? Toast.Style.Failure : Toast.Style.Success;
    toast.title = failures
      ? `${failures} integration${failures === 1 ? "" : "s"} failed`
      : `${theme.name} applied`;
    toast.message = failures ? "Open the results for recovery guidance." : undefined;
    setResults(applyResults);
  }

  return (
    <Form
      isLoading={loading}
      navigationTitle={`Apply ${theme.name}`}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.SubmitForm
              title={`Apply to ${selectedCount} Target${selectedCount === 1 ? "" : "s"}`}
              icon={Icon.Brush}
              onSubmit={submit}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Selection">
            <Action
              title="Select All Installed"
              icon={Icon.CheckCircle}
              shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
              onAction={() =>
                setSelections(
                  Object.fromEntries(adapters.map((adapter) => [adapter.target.id, adapter.target.detected])),
                )
              }
            />
            <Action
              title="Deselect All"
              icon={Icon.Circle}
              shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
              onAction={() =>
                setSelections(Object.fromEntries(adapters.map((adapter) => [adapter.target.id, false])))
              }
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    >
      <Form.Description
        title={theme.name}
        text={`${theme.mode === "dark" ? "Dark" : "Light"} ${theme.source === "builtin" ? "built-in" : "custom"} theme · ${selectedCount} of ${detected.length} installed targets selected`}
      />
      {GROUPS.map((group) => {
        const groupAdapters = detected.filter(
          (adapter) => (adapter.target.group ?? adapter.target.kind) === group.id,
        );
        if (!groupAdapters.length) return null;
        return (
          <GroupFields
            key={group.id}
            title={group.title}
            description={group.description}
            adapters={groupAdapters}
            selections={selections}
            onChange={(targetId, value) => setSelections((current) => ({ ...current, [targetId]: value }))}
          />
        );
      })}
      {unavailable.length ? (
        <>
          <Form.Separator />
          <Form.Description
            title="Also Supported"
            text={`Not detected: ${unavailable.map((adapter) => adapter.target.name).join(" · ")}`}
          />
        </>
      ) : null}
      <Form.Separator />
      <Form.Description
        title="More Apps"
        text="Use Codex for an application without a built-in integration."
      />
      <Form.Checkbox
        id="customizeAnotherApp"
        title="Customize with Codex"
        label="Check support, propose changes, and apply with approval"
        value={useCodex}
        onChange={setUseCodex}
      />
      {useCodex ? (
        <>
          <Form.TextField
            id="applicationName"
            title="Application Name"
            placeholder="e.g. Zed, Nova, iTerm2"
          />
          <Form.Description
            title="How it works"
            text="Codex first checks whether the app supports customization. With your approval, it uses a config file or CLI when possible, and Computer Use only when needed. The prompt is copied and ChatGPT/Codex opens for review."
          />
        </>
      ) : null}
    </Form>
  );
}

function GroupFields({
  title,
  description,
  adapters,
  selections,
  onChange,
}: {
  title: string;
  description: string;
  adapters: ThemeAdapter[];
  selections: Record<string, boolean>;
  onChange: (targetId: string, value: boolean) => void;
}) {
  return (
    <>
      <Form.Separator />
      <Form.Description title={title} text={`${description} · ${adapters.length} installed`} />
      {adapters.map((adapter) => (
        <Form.Checkbox
          key={adapter.target.id}
          id={adapter.target.id}
          title={adapter.target.name}
          label={`${adapter.target.detail}${adapter.target.restartRequired ? " · Restart required" : ""}`}
          value={!!selections[adapter.target.id]}
          onChange={(value) => onChange(adapter.target.id, value)}
        />
      ))}
    </>
  );
}

function ApplyResults({
  theme,
  results,
  onDone,
}: {
  theme: ThemeDefinition;
  results: ApplyResult[];
  onDone: () => void;
}) {
  return (
    <List navigationTitle={`${theme.name} Results`}>
      {results.map((result) => (
        <List.Item
          key={result.targetId}
          icon={
            result.status === "failed"
              ? Icon.ExclamationMark
              : result.status === "skipped"
                ? Icon.MinusCircle
                : Icon.CheckCircle
          }
          title={result.targetName}
          subtitle={result.message}
          accessories={
            result.actionRequired
              ? [{ text: "Action required" }]
              : result.restartRequired
                ? [{ text: "Restart required" }]
                : undefined
          }
          actions={
            <ActionPanel>
              {result.followUp?.revealPath ? (
                <Action.ShowInFinder
                  title={result.targetId === "chrome" ? "Show Folder for Load Unpacked" : "Show Theme File"}
                  path={result.followUp.revealPath}
                />
              ) : null}
              {result.followUp?.openUrl ? (
                <Action
                  title={result.targetId === "chrome" ? "Open Chrome Extensions" : "Open Follow-Up"}
                  icon={Icon.Globe}
                  onAction={() => openFollowUp(result)}
                />
              ) : null}
              {result.followUp?.copyPath ? (
                <Action.CopyToClipboard title="Copy Theme Folder Path" content={result.followUp.copyPath} />
              ) : null}
              {result.followUp?.instructions ? (
                <Action.CopyToClipboard
                  title="Copy Setup Instructions"
                  content={result.followUp.instructions}
                />
              ) : null}
              <Action title="Done" icon={Icon.Check} onAction={onDone} />
              {result.status === "failed" ? (
                <Action.CopyToClipboard title="Copy Error Details" content={result.message} />
              ) : null}
              {result.status === "failed" && isPermissionFailure(result.message) ? (
                <Action.Open
                  title="Open Privacy & Security Settings"
                  target="x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension"
                />
              ) : null}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

async function openFollowUp(result: ApplyResult): Promise<void> {
  const followUp = result.followUp;
  if (!followUp?.openUrl) return;
  try {
    const args = followUp.application ? ["-a", followUp.application, followUp.openUrl] : [followUp.openUrl];
    await runFile("/usr/bin/open", args);
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open the follow-up page",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

function isPermissionFailure(message: string): boolean {
  return /permission|not authorized|not permitted|operation not permitted|-1743/i.test(message);
}

function parseSelections(value: string | undefined): Record<string, boolean> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"),
    );
  } catch {
    return {};
  }
}
