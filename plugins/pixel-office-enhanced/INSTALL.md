# Install the bundled Hermes feed

The plugin's registered name is `pixel-office` (version 1.6.0). Its [README](README.md#install) covers startup and troubleshooting. From the **repository root**, in Git Bash on Windows, copy the bundled directory to the active Hermes home's plugin directory. First check the destination: do not overwrite an existing installation or its customisations.

```bash
hermes config path
# Set HERMES_DIR to the directory containing the active config.yaml.
# Default Windows profile commonly uses:
HERMES_DIR="${HERMES_DIR:-${HERMES_HOME:-$LOCALAPPDATA/hermes}}"
test ! -e "$HERMES_DIR/plugins/pixel-office" || { printf 'pixel-office already exists; inspect it before installing\n'; exit 1; }
mkdir -p "$HERMES_DIR/plugins"
cp -R plugins/pixel-office-enhanced "$HERMES_DIR/plugins/pixel-office"
hermes plugins enable pixel-office
hermes plugins list --plain --no-bundled
```

If `hermes config path` reports a different profile directory, set `HERMES_DIR` to that directory before copying. Restart the Hermes process, run `hermes`, and send a real prompt. The plugin binds **127.0.0.1:8113 on the first agent event**, not at startup. Check:

```bash
curl --noproxy '*' http://127.0.0.1:8113/state
```

OilSlick polls that endpoint; use `OMNI_PIXEL_OFFICE_URL` when the plugin has a different address. `demo_feed.py` is a synthetic sample feed, not real agent activity; see [Try it without any agents](README.md#try-it-without-any-agents). Do not run the demo on 8113 alongside the real plugin.
