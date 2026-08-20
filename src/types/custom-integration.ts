export interface IntegrationCommand {
  executable: string;
  args: string[];
}

export interface IntegrationFile {
  path: string;
  mode: "replace" | "managed-block";
  blockId?: string;
  contentTemplate: string;
}

export interface CustomIntegrationManifest {
  schemaVersion: 1;
  id: string;
  name: string;
  appName: string;
  detection: {
    bundleIds?: string[];
    executables?: string[];
  };
  files: IntegrationFile[];
  applyCommands?: IntegrationCommand[];
  verifyCommands?: IntegrationCommand[];
  reloadCommands?: IntegrationCommand[];
  notes?: string;
}
