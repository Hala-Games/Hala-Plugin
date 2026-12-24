#!/bin/sh
# Installs the `hala` CLI on macOS and Linux:
#   curl -fsSL https://library.halagames.com/install.sh | sh
# `scripts/build.ts` fills in the version and the checksums.
set -eu

version="@VERSION@"

main() {
  case "$(uname -s)-$(uname -m)" in
    Darwin-arm64) platform=darwin-arm64 sum=@SHA256_darwin-arm64@ ;;
    Darwin-x86_64) platform=darwin-x64 sum=@SHA256_darwin-x64@ ;;
    Linux-x86_64) platform=linux-x64 sum=@SHA256_linux-x64@ ;;
    *) echo "hala: no build for $(uname -s) $(uname -m)" >&2; exit 1 ;;
  esac

  target="${HOME}/.local/bin"
  work="$(mktemp -d)"
  trap 'rm -rf "$work"' EXIT

  name="library-cli-${platform}"
  curl -fsSL -o "$work/hala.tgz" "https://registry.npmjs.org/@halagames/${name}/-/${name}-${version}.tgz"
  if command -v sha256sum >/dev/null; then
    actual="$(sha256sum "$work/hala.tgz")"
  else
    actual="$(shasum -a 256 "$work/hala.tgz")"
  fi
  if [ "${actual%% *}" != "$sum" ]; then
    echo "hala: the download is damaged (sha256 does not match). Nothing was installed." >&2
    exit 1
  fi

  tar -xzf "$work/hala.tgz" -C "$work"
  mkdir -p "$target"
  chmod 755 "$work/package/bin/hala"
  mv -f "$work/package/bin/hala" "$target/hala"
  echo "Installed hala ${version} in ${target}"
  case ":${PATH}:" in
    *":${target}:"*) ;;
    *) echo "Add ${target} to your PATH, then run: hala login" ;;
  esac
}

# On the last line, so that a download cut short runs nothing.
main
