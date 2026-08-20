/// <reference types="@raycast/api">

/* 🚧 🚧 🚧
 * This file is auto-generated from the extension's manifest.
 * Do not modify manually. Instead, update the `package.json` file.
 * 🚧 🚧 🚧 */

/* eslint-disable @typescript-eslint/ban-types */

type ExtensionPreferences = {}

/** Preferences accessible in all the extension's commands */
declare type Preferences = ExtensionPreferences

declare namespace Preferences {
  /** Preferences accessible in the `pick-theme` command */
  export type PickTheme = ExtensionPreferences & {}
  /** Preferences accessible in the `manage-custom-themes` command */
  export type ManageCustomThemes = ExtensionPreferences & {}
  /** Preferences accessible in the `manage-integrations` command */
  export type ManageIntegrations = ExtensionPreferences & {}
}

declare namespace Arguments {
  /** Arguments passed to the `pick-theme` command */
  export type PickTheme = {}
  /** Arguments passed to the `manage-custom-themes` command */
  export type ManageCustomThemes = {}
  /** Arguments passed to the `manage-integrations` command */
  export type ManageIntegrations = {}
}

