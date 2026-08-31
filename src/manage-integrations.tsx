import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Detail,
  environment,
  Icon,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { rm } from "node:fs/promises";
import path from "node:path";
import { useCallback, useEffect, useState } from "react";
import { buildAdapters } from "./adapters";
import {
  findCandidateIntegrations,
  installCandidate,
  installedIntegrationPath,
  loadInstalledIntegrations,
} from "./lib/custom-integrations";
import { hasSnapshot } from "./lib/snapshots";
import type { CustomIntegrationManifest } from "./types/custom-integration";
import type { ThemeAdapter } from "./types/integration";
import {
  CHROME_EXTENSIONS_URL,
  CHROME_THEME_SETUP_INSTRUCTIONS,
  chromeThemeDirectory,
} from "./lib/chrome-theme";
import { runFile } from "./lib/process";
import { pathExists } from "./lib/fs";

interface Candidate {
  path: string;
  manifest?: CustomIntegrationManifest;
  error?: string;
}

export default function ManageIntegrations() {
  const [installed, setInstalled] = useState<CustomIntegrationManifest[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [adapters, setAdapters] = useState<ThemeAdapter[]>([]);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    setLoading(true);
    const [nextInstalled, nextCandidates, nextAdapters] = await Promise.all([
      loadInstalledIntegrations(),
      findCandidateIntegrations(),
      buildAdapters(),
    ]);
    setInstalled(nextInstalled);
    setCandidates(nextCandidates);
    setAdapters(nextAdapters);
    setLoading(false);
  }, []);
  useEffect(() => void reload(), [reload]);

  return (
    <List
      isLoading={loading}
      navigationTitle="Theme Integrations"
      searchBarPlaceholder="Search integrations…"
    >
      {candidates.length ? (
        <List.Section title="Codex Candidates" subtitle="Untrusted until reviewed">
          {candidates.map((candidate) => (
            <List.Item
              key={candidate.path}
              icon={candidate.error ? Icon.ExclamationMark : Icon.Wand}
              title={candidate.manifest?.name ?? "Invalid Codex Candidate"}
              subtitle={candidate.error ?? candidate.manifest?.appName}
              accessories={[{ tag: candidate.error ? "Blocked" : "Review" }]}
              actions={
                <ActionPanel>
                  {candidate.manifest ? (
                    <Action.Push
                      title="Review Candidate"
                      target={<CandidateReview candidate={candidate} onInstalled={reload} />}
                    />
                  ) : null}
                  <Action.ShowInFinder title="Show Candidate File" path={candidate.path} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : null}
      <List.Section title="Built-in and Installed">
        {adapters
          .filter((adapter) => adapter.target.detected)
          .map((adapter) => (
            <IntegrationItem
              key={adapter.target.id}
              adapter={adapter}
              custom={installed.find((item) => `custom-${item.id}` === adapter.target.id)}
              onChanged={reload}
            />
          ))}
      </List.Section>
    </List>
  );
}

function IntegrationItem({
  adapter,
  custom,
  onChanged,
}: {
  adapter: ThemeAdapter;
  custom?: CustomIntegrationManifest;
  onChanged: () => Promise<void>;
}) {
  const [restorable, setRestorable] = useState(false);
  const isChrome = adapter.target.id === "chrome";
  const chromeDirectory = chromeThemeDirectory(environment.supportPath);
  const chromeManifest = path.join(chromeDirectory, "manifest.json");
  const chromeInstructions = `${CHROME_THEME_SETUP_INSTRUCTIONS}\n\nTheme folder:\n${chromeDirectory}`;
  useEffect(
    () =>
      void Promise.all([hasSnapshot(adapter.target.id), isChrome ? pathExists(chromeManifest) : false]).then(
        ([snapshot, generatedChromeTheme]) => setRestorable(snapshot || generatedChromeTheme),
      ),
    [adapter.target.id, chromeManifest, isChrome],
  );
  return (
    <List.Item
      icon={adapter.target.kind === "custom" ? Icon.Wand : Icon.AppWindow}
      title={adapter.target.name}
      subtitle={adapter.target.detail}
      accessories={[{ tag: adapter.target.kind === "custom" ? "Custom" : adapter.target.kind.toUpperCase() }]}
      actions={
        <ActionPanel>
          {restorable ? (
            <Action
              title="Restore Original"
              icon={Icon.ArrowCounterClockwise}
              onAction={async () => {
                const confirmed = await confirmAlert({
                  title: `Restore ${adapter.target.name}?`,
                  message: "Files and settings captured before the first theme change will be restored.",
                });
                if (!confirmed) return;
                const result = await adapter.restore();
                await showToast({
                  style: result.status === "failed" ? Toast.Style.Failure : Toast.Style.Success,
                  title: result.actionRequired ? `${adapter.target.name}: action required` : result.message,
                  message: result.actionRequired ? result.message : undefined,
                });
              }}
            />
          ) : null}
          {isChrome ? (
            <Action title="Open Chrome Extensions" icon={Icon.Globe} onAction={openChromeExtensions} />
          ) : null}
          {isChrome && restorable ? (
            <Action.ShowInFinder title="Show Folder for Load Unpacked" path={chromeManifest} />
          ) : null}
          {isChrome ? (
            <Action.CopyToClipboard title="Copy Theme Folder Path" content={chromeDirectory} />
          ) : null}
          {isChrome ? (
            <Action.CopyToClipboard title="Copy Setup Instructions" content={chromeInstructions} />
          ) : null}
          {custom ? (
            <Action.CopyToClipboard title="Copy Integration JSON" content={JSON.stringify(custom, null, 2)} />
          ) : null}
          {custom ? (
            <Action
              title="Remove Custom Integration"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={async () => {
                const confirmed = await confirmAlert({
                  title: `Remove ${custom.name}?`,
                  message:
                    "The integration recipe will be removed. Existing app configuration is not changed.",
                  primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
                });
                if (!confirmed) return;
                await rm(installedIntegrationPath(custom.id), { force: true });
                await onChanged();
              }}
            />
          ) : null}
        </ActionPanel>
      }
    />
  );
}

async function openChromeExtensions(): Promise<void> {
  try {
    await runFile("/usr/bin/open", ["-a", "Google Chrome", CHROME_EXTENSIONS_URL]);
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open Chrome Extensions",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

function CandidateReview({
  candidate,
  onInstalled,
}: {
  candidate: Candidate;
  onInstalled: () => Promise<void>;
}) {
  const manifest = candidate.manifest!;
  const markdown = `# ${manifest.name}

Codex created this **untrusted integration candidate** for ${manifest.appName}. Review every path and command before installing it.

## Detection

${[...(manifest.detection.bundleIds ?? []).map((item) => `- Bundle ID: \`${item}\``), ...(manifest.detection.executables ?? []).map((item) => `- Executable: \`${item}\``)].join("\n")}

## Files

${manifest.files.map((file) => `- **${file.mode}** \`${file.path}\`${file.blockId ? ` (block: \`${file.blockId}\`)` : ""}`).join("\n") || "No file changes"}

## Commands

${[...(manifest.applyCommands ?? []), ...(manifest.verifyCommands ?? []), ...(manifest.reloadCommands ?? [])].map((command) => `- \`${[command.executable, ...command.args].join(" ")}\``).join("\n") || "No commands"}

## Notes

${manifest.notes ?? "No notes supplied."}
`;
  return (
    <Detail
      navigationTitle="Review Codex Integration"
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action
            title="Install Reviewed Integration"
            icon={Icon.CheckCircle}
            onAction={async () => {
              const confirmed = await confirmAlert({
                title: `Trust and install ${manifest.name}?`,
                message:
                  "Future theme changes may write the listed files and run the listed commands without asking again.",
                primaryAction: { title: "Install" },
              });
              if (!confirmed) return;
              await installCandidate(manifest);
              await onInstalled();
              await showToast({
                style: Toast.Style.Success,
                title: "Integration installed",
                message: manifest.name,
              });
            }}
          />
          <Action.ShowInFinder title="Show Candidate File" path={candidate.path} />
          <Action.CopyToClipboard title="Copy Candidate JSON" content={JSON.stringify(manifest, null, 2)} />
        </ActionPanel>
      }
    />
  );
}
