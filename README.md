# Hala Plugin

Hala CLI and base plugin for Claude Code and Codex (epic HAL-1870).

| Where | What |
| --- | --- |
| `packages/cli` | The `hala` CLI: login, plugin sync, publishing skills |
| `plugins/hala` | The base plugin: the Halagames MCP server and 5 skills |

## Use

```sh
curl -fsSL https://library.halagames.com/install.sh | sh   # or: npm i -g @halagames/library-cli
hala login
hala setup claude   # and, or
hala setup codex
```

`hala --help` lists every command. Messages are in Vietnamese or English, after the locale of the machine.

| Exit code | Meaning |
| --- | --- |
| 0 | Done |
| 1 | Failed; what was there stays |
| 2 | Log in again: `hala login` |

Tokens are in the macOS Keychain, libsecret or the Windows Credential Manager, or else in `~/.hala/credentials` (mode 600).

## Without the CLI: Claude Desktop and Claude Code

The base plugin also installs from this repository, which is a plugin marketplace (`.claude-plugin/marketplace.json`). It carries only the base plugin; the skills of the Library's spaces come through `hala` alone, by clearance.

```sh
/plugin install hala@halagames   # after: /plugin marketplace add hala-games/hala-plugin
```

The marketplace is named `halagames`, apart from the `hala` marketplace that `hala setup claude` writes, so both can be there. The plugin has no `version` in this tree: a marketplace on this repository follows its commits, and a release build stamps the tag's version into its own copy. For Claude Desktop on a Team or Enterprise plan, an organization owner syncs this repository (it may stay internal) under Organization settings › Marketplaces. Connect the Halagames MCP server too (`https://mcp.halagames.com/mcp`) and tick Library and Allow writing on the consent page: the skills call its `library_*` tools.

## Release

1. Set the repository secret `LIBRARY_RELEASE_TOKEN` once: a hub service token with the scope `library:release`.
2. Push a tag `v<version>`. `.github/workflows/release.yml` builds the CLI for 4 platforms, gives the base plugin to everybody and keeps the files in a GitHub release. The versions in the repo do not matter: the tag sets them.
   The same `install.sh` goes to the Library and to the GitHub release; the Library serves the latest at https://library.halagames.com/install.sh.
3. The owner publishes the 5 `*.tgz` of that release to npm: the 4 of the platforms, then `library-cli`, which depends on them. `install.sh` downloads from there.

To try the build: `bun packages/cli/scripts/build.ts 0.0.2`, then look in `dist/`.
