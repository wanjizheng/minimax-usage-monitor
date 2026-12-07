# MiniMax Plan Quota

Shows your **MiniMax M Plan / Token Plan** quota (5-hour and 7-day windows) and pay-as-you-go balance in the VS Code status bar. Click the status bar entry to open the usage dashboard.

![Usage dashboard](media/screenshot-dashboard.png)

> The trend chart in the screenshot uses demo data. Your own chart fills in as the extension refreshes.

This extension is built for the **MiniMax international platform** (`api.minimax.io` / `platform.minimax.io`). The quota windows and balance it shows belong to your international account. If you use the China platform instead, set `minimaxUsage.region` to `cn`.

This is a third-party extension and is not affiliated with MiniMax.

## Features

- **Live status bar entry**: `5h 98% · 7d 92%` in the bottom-right corner. Hover it to see the remaining share of each window, the reset countdown, and how long the allowance is projected to last at the current burn rate. The entry turns yellow or red when the remaining quota drops below your thresholds.
- **Usage dashboard**:
  - One card per quota window: remaining percentage, meter, reset countdown and pace ("Comfortable", "On track", "Close to the limit", "Runs out in ~N").
  - Local history chart (5-hour and 7-day series) with a crosshair tooltip, keyboard navigation and a table view.
  - Pay-as-you-go balance and account details.
- **Easy API key setup**:
  - `MiniMax: Set API Key` stores the key in VS Code Secret Storage.
  - `MiniMax: Use API Key from Environment Variable` picks a MiniMax key from your environment.
  - Or set `"minimaxUsage.apiKey": "${env:MINIMAX_API_KEY}"` in `settings.json`.
- **Low-quota alerts**: a notification when a window drops below the warning or critical threshold (once per window, can be turned off).
- **Per-model groups**: when the API returns several groups (`general`, `video`, …) each gets its own cards.
- **Proxy support** and an **English / Chinese UI** that follows the VS Code language.

## Getting started

1. Install the extension.
2. Run `MiniMax: Set API Key` from the Command Palette (`Ctrl+Shift+P`) and paste your key.
3. The usage appears in the status bar; click it to open the dashboard.

### Which API key

| Key | Prefix | Used for |
| --- | --- | --- |
| M Plan subscription key | `sk-cp-…` | Subscription quota (5-hour and 7-day windows) |
| Pay-as-you-go API key | `sk-api-…` | Account balance |

The two kinds are **not interchangeable**. Get the M Plan key from [Plan Details](https://platform.minimax.io/user-center/payment/token-plan) and a pay-as-you-go key from [API Keys](https://platform.minimax.io/user-center/basic-information/interface-key).

Key lookup order: the `minimaxUsage.apiKey` setting, then Secret Storage, then the environment variable named by `minimaxUsage.apiKeyEnvVar` (default `MINIMAX_API_KEY`).

## Data sources

| Data | Endpoint |
| --- | --- |
| 5-hour and 7-day quota windows | `GET https://api.minimax.io/v1/token_plan/remains` |
| Pay-as-you-go balance | `GET https://api.minimax.io/account/query_balance` |

Both take `Authorization: Bearer <key>`. The China platform uses `api.minimaxi.com`.

Observed response (international platform, M Plan key):

```json
{
  "model_remains": [
    {
      "model_name": "general",
      "start_time": 1796662490727,
      "end_time": 1796680490727,
      "remains_time": 11112297,
      "current_interval_remaining_percent": 98,
      "current_interval_status": 1,
      "weekly_start_time": 1796662203440,
      "weekly_end_time": 1797267003440,
      "weekly_remains_time": 597625010,
      "current_weekly_remaining_percent": 93,
      "current_weekly_status": 1,
      "current_interval_total_count": 0,
      "current_interval_usage_count": 0,
      "current_weekly_total_count": 0,
      "current_weekly_usage_count": 0
    }
  ],
  "base_resp": { "status_code": 0, "status_msg": "success" }
}
```

Things to know:

- MiniMax's documentation only shows a `curl` example for `token_plan/remains` in the [M Plan FAQ](https://platform.minimax.io/docs/m-plan/faq); **the response schema is not published**. The field meanings above come from live responses and community tools.
- Current M Plan keys return `*_remaining_percent` (the remaining share) and zeroed count fields. Legacy Token Plan keys return counts only, where `*_usage_count` is, by community consensus, the amount **left**; if your plan reports it the other way round, switch `minimaxUsage.countSemantics`.
- The 5-hour window is rolling and starts with your first use; the two windows reset independently.
- The balance endpoint does not report a currency, so the dashboard shows the number only.

## Commands

| Command | Description |
| --- | --- |
| `MiniMax: Show Usage Dashboard` | Open the dashboard (or click the status bar entry) |
| `MiniMax: Refresh Usage Now` | Refresh immediately |
| `MiniMax: Set API Key` | Store an API key |
| `MiniMax: Remove API Key` | Remove the key from Secret Storage |
| `MiniMax: Use API Key from Environment Variable` | Pick a key from the environment |
| `MiniMax: Open MiniMax Usage Console` | Open the official usage console |
| `MiniMax: Export Usage History` | Export the local history (CSV / JSON) |
| `MiniMax: Clear Usage History` | Clear the local history |
| `MiniMax: Show Logs` | Show the output log |

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `minimaxUsage.region` | `global` | `global` for the international platform, `cn` for the China platform |
| `minimaxUsage.refreshIntervalMinutes` | `5` | How often usage is fetched, in minutes |
| `minimaxUsage.apiKey` | `""` | Plain-text key; supports `${env:VAR}`. Prefer the command |
| `minimaxUsage.apiKeyEnvVar` | `MINIMAX_API_KEY` | Environment variable to fall back to; empty disables it |
| `minimaxUsage.countSemantics` | `remaining` | How to read `*_usage_count` when no percentage is returned |
| `minimaxUsage.statusBar.display` | `remaining` | Show the remaining or the consumed share |
| `minimaxUsage.statusBar.layout` | `detailed` | `detailed` / `compact` / `minimal` |
| `minimaxUsage.statusBar.showResetCountdown` | `false` | Append the reset countdown to the status bar |
| `minimaxUsage.statusBar.showBalance` | `true` | Show the balance in the status bar when there is one |
| `minimaxUsage.thresholds.warning` | `25` | Turn the entry yellow at or below this percentage |
| `minimaxUsage.thresholds.critical` | `10` | Turn the entry red at or below this percentage |
| `minimaxUsage.alerts.enabled` | `true` | Low-quota notifications |
| `minimaxUsage.history.retentionDays` | `7` | Days of local history to keep |
| `minimaxUsage.proxy` | `""` | Proxy URL; empty uses VS Code's `http.proxy` |

## Privacy

- Your API key is sent only to MiniMax's endpoints, never anywhere else.
- Usage history stays in VS Code's local global state on this machine and is never uploaded.

## Known limitations

- The pace projection needs at least 10 minutes and 0.5% of the window to have elapsed; until then it shows "Not enough data yet".
- The balance has no currency information.
- `token_plan/remains` and `account/query_balance` are not documented public APIs and MiniMax may change them.

## Development

```bash
npm install
npm run bundle   # bundle to dist/extension.js
npm test         # unit tests (parsing, pace, history, status bar and dashboard models)
npm run package  # build the .vsix
```

Press `F5` to launch the Extension Development Host.

To publish a new version, upload the `.vsix` on the [publisher page](https://marketplace.visualstudio.com/manage/publishers/wanjizheng) or run `vsce publish` with a Personal Access Token.

## License

MIT
