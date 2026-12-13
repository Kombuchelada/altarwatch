#!/usr/bin/env bash
# Prints the GitHub release notes for <version>: its CHANGELOG.md section and how to pull the
# image. Fails if CHANGELOG.md has no section for the version, so the release workflow stops
# before building anything.
#
#   scripts/release-notes.sh <version>
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
version="${1:?usage: scripts/release-notes.sh <version>}"

# The lines after "## [<version>]" up to the next heading of that level or the link
# references at the bottom, without leading blank lines.
section="$(awk -v heading="## [$version]" '
  index($0, heading) == 1 { found = 1; next }
  found && (/^## / || /^\[[^]]+\]: /) { exit }
  found { print }
' "$root/CHANGELOG.md" | sed -e '/./,$!d')"
if [[ -z "$section" ]]; then
  echo "CHANGELOG.md has no \"## [$version]\" section with notes" >&2
  exit 1
fi

printf '%s\n' "$section"
cat <<NOTES

## Run it

\`\`\`sh
docker pull ghcr.io/kombuchelada/altarwatch:$version
\`\`\`

The image is built for linux/amd64 and linux/arm64. \`latest\` points at this release. See the
[README](https://github.com/Kombuchelada/altarwatch#run-it) for Compose and Unraid, and
[docs/configuration.md](https://github.com/Kombuchelada/altarwatch/blob/v$version/docs/configuration.md)
for every setting.
NOTES
