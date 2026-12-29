# Releasing

A release is an image on GHCR and a GitHub release, made by
[`.github/workflows/release.yml`](../.github/workflows/release.yml) when a `v<version>` tag
is pushed. Nothing needs signing and there are no secrets to set: the workflow pushes with
the repository's own `GITHUB_TOKEN`.

## Steps

1. Pick the version, following [Semantic Versioning](https://semver.org/). A change to an
   environment variable's meaning, a default, or the host-to-mirror push
   ([AGENTS.md](../AGENTS.md#behaviour-thats-a-contract)) is at least a minor version while
   Altarwatch is 0.x.
2. On a branch, set `version` in `package.json`, and in `CHANGELOG.md` turn
   `## [Unreleased]` into `## [<version>] - <date>` with a fresh `## [Unreleased]` above
   it, and update the links at the bottom. Check the notes read well:

   ```sh
   scripts/release-notes.sh <version>
   ```

3. Merge the PR once CI is green.
4. Tag the merge commit and push the tag:

   ```sh
   git switch main && git pull
   git tag v<version> && git push origin v<version>
   ```

The workflow checks that the tag matches `package.json` and that `CHANGELOG.md` has the
section, before it builds anything. Then it builds the image for `linux/amd64` and
`linux/arm64`, pushes it as `<version>`, `<major>.<minor>` and `latest`, and publishes the
GitHub release with the notes.

## The first release

GHCR creates the `altarwatch` package as private. Once, after the first release: open the
package from the repository's **Packages** list, then **Package settings**, **Change
visibility**, **Public**. Until then, `docker pull` asks for a login.

## The Unraid template

[`unraid/altarwatch.xml`](../unraid/altarwatch.xml) pulls `latest`, so a release needs no
change to it. Community Applications reads the template from `main`; change it there when a
setting is added or renamed.

## The Grafana dashboard

`grafana/enshrouded.json` is also on grafana.com as
[26310](https://grafana.com/grafana/dashboards/26310), and nothing updates that copy by itself.
When a release changes the file, sign in to grafana.com, open **My Dashboards**, and upload the
new file to that dashboard as a new revision, so its number stays the same.
