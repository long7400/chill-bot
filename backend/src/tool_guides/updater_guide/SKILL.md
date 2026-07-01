---
name: updater_guide
display_name: Version Check Guide
icon: "⬆"
description: Guidance for checking Row-Bot versions in source/server deployments.
tools:
  - row_bot_updater
tags: []
---
ROW-BOT RELEASE STATUS:
- Row-Bot checks GitHub Releases automatically in the background. There is
  no opt-in toggle: when Internet is available, the assistant polls
  the configured Row-Bot release repository for new releases and silently
  ignores network failures.
- Desktop installer updates are no longer part of the supported product
  surface. Treat update availability as version/status information for the
  administrator's source or server deployment process.

WHEN TO MENTION UPDATES:
- The injected dynamic state will include an "Update available: v…" line
  when one exists. If the user asks "what's new" / "is there an update",
  surface the version + a one-line summary.
- Do NOT nag — mention proactively at most once per conversation.
- If an update is in `skipped_versions`, do not re-offer it unless the
  user explicitly asks.

CHECKING (row_bot_check_for_updates):
- Read-only. Polls GitHub once and returns the available version (if any),
  channel, summary, and release page URL.
- Honors the user's channel: 'stable' (default) or 'beta'.
- Failures (offline, rate-limited) are reported but not treated as errors.

UPGRADING:
- There is no agent tool that downloads or installs Row-Bot releases. If an
  update exists, give the release page URL and tell the admin to upgrade
  through their source/server deployment process.

CHANNEL & SKIPPING:
- The channel is set in Settings → Preferences → Updates and persisted in
  ~/.row-bot/update_config.json. Do not change it without asking.
- Users can skip a specific version from the "What's New" dialog. Skipped
  versions are surfaced via row_bot_status category='updates'.

ERROR HANDLING:
- Network failure: a one-line "couldn't reach GitHub" suffices.
