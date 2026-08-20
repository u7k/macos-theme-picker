import { Action, ActionPanel, Grid, Icon, showToast, Toast } from "@raycast/api";
import { useEffect, useState } from "react";
import { ApplyThemeForm } from "./components/ApplyThemeForm";
import { loadThemes } from "./lib/theme-catalog";
import type { ThemeDefinition } from "./types/theme";

export default function PickTheme() {
  const [themes, setThemes] = useState<ThemeDefinition[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void loadThemes()
      .then(setThemes)
      .catch((error) =>
        showToast({ style: Toast.Style.Failure, title: "Could not load themes", message: String(error) }),
      )
      .finally(() => setLoading(false));
  }, []);

  return (
    <Grid
      isLoading={loading}
      columns={3}
      aspectRatio="16/9"
      fit={Grid.Fit.Contain}
      searchBarPlaceholder="Search built-in and custom themes…"
      navigationTitle="Theme Picker"
      filtering
    >
      <Grid.Section title="Themes" subtitle={`${themes.length} available`}>
        {themes.map((theme) => (
          <Grid.Item
            key={theme.id}
            content={theme.previewPath}
            title={theme.name}
            subtitle={`${theme.mode === "dark" ? "Dark" : "Light"}${theme.source === "custom" ? " · Custom" : ""}`}
            keywords={[theme.mode, theme.source]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Choose Applications"
                  icon={Icon.Brush}
                  target={<ApplyThemeForm theme={theme} />}
                />
                <Action.CopyToClipboard
                  title="Copy Palette as JSON"
                  content={JSON.stringify(theme.palette, null, 2)}
                />
                <Action.ShowInFinder title="Show Theme Files" path={theme.directory} />
              </ActionPanel>
            }
          />
        ))}
      </Grid.Section>
    </Grid>
  );
}
