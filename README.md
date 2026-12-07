# MiniMax Usage

在 VS Code 状态栏实时显示 MiniMax **M Plan / Token Plan** 的额度（5 小时窗口与 7 天窗口）和按量付费余额，点击即可打开用量面板。

![用量面板](media/screenshot-dashboard.png)

> 截图中的趋势图是演示数据；实际图表会随着扩展每次刷新逐渐累积。

本扩展是第三方工具，与 MiniMax 官方没有关联。

## 功能

- **状态栏实时显示**：右下角显示 `5h 98% · 7d 92%`，鼠标悬停可看各窗口的剩余比例、重置倒计时，以及按当前消耗速率预计多久用完。剩余额度低于阈值时变为黄色 / 红色。
- **用量面板**：
  - 每个额度窗口一张卡片：剩余百分比、进度条、重置倒计时、消耗节奏（"余量充足 / 节奏正常 / 接近上限 / 约 N 后用完"）。
  - 本地历史趋势图（5 小时与 7 天两条线），带十字准线提示、键盘导航和表格视图。
  - 按量付费余额与账户信息。
- **API Key 设置方便**：
  - `MiniMax: Set API Key` 命令，Key 存入 VS Code Secret Storage。
  - `MiniMax: Use API Key from Environment Variable`，自动扫描环境变量中的 MiniMax Key。
  - 也可以在 `settings.json` 里用 `"minimaxUsage.apiKey": "${env:MINIMAX_API_KEY}"`。
- **低额度提醒**：窗口跌破警告 / 严重阈值时弹出通知（每个窗口只提醒一次，可关闭）。
- **多模型分组**：接口返回多个分组（如 `general`、`video`）时分别展示。
- **国际站 / 国内站**、**代理**、**中英文界面**（跟随 VS Code 语言）。

## 快速开始

1. 用 VS Code 打开本目录，按 `F5` 启动 Extension Development Host；或者执行 `npm run package` 生成 `.vsix` 后安装。
2. `Ctrl+Shift+P` → **MiniMax: Set API Key** → 粘贴 Key。
3. 状态栏右下角出现用量，点击打开面板。

### API Key 用哪一种

| Key | 开头 | 用途 |
| --- | --- | --- |
| M Plan 订阅 Key | `sk-cp-…` | 查询订阅额度（5 小时 / 7 天窗口） |
| 按量付费 API Key | `sk-api-…` | 查询账户余额 |

两种 Key **不能混用**。M Plan Key 在 [Plan Details](https://platform.minimax.io/user-center/payment/token-plan) 获取，按量付费 Key 在 [API Keys](https://platform.minimax.io/user-center/basic-information/interface-key) 创建。

Key 的读取顺序：`minimaxUsage.apiKey` 设置 → Secret Storage → `minimaxUsage.apiKeyEnvVar` 指定的环境变量（默认 `MINIMAX_API_KEY`）。

## 数据来源

| 数据 | 接口 |
| --- | --- |
| 5 小时 / 7 天额度窗口 | `GET https://api.minimax.io/v1/token_plan/remains` |
| 按量付费余额 | `GET https://api.minimax.io/account/query_balance` |

两个接口都使用 `Authorization: Bearer <key>`。国内站对应 `api.minimaxi.com`。

实测返回（国际站，M Plan Key）：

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

需要知道的几点：

- MiniMax 官方文档只在 [M Plan FAQ](https://platform.minimax.io/docs/m-plan/faq) 里给出了 `token_plan/remains` 的 curl 示例，**没有公开响应结构**。上面的字段含义来自实测和社区工具。
- 新版 M Plan 返回 `*_remaining_percent`（剩余百分比），计数类字段为 0。旧版 Token Plan 只返回计数，其中 `*_usage_count` 按社区共识表示**剩余**次数；如果你的套餐相反，用 `minimaxUsage.countSemantics` 切换。
- 5 小时窗口是滚动的，从首次使用开始计时；两个窗口各自独立重置。
- 余额接口不返回币种，面板只显示数值。

## 命令

| 命令 | 说明 |
| --- | --- |
| `MiniMax: Show Usage Dashboard` | 打开用量面板（也可点击状态栏） |
| `MiniMax: Refresh Usage Now` | 立即刷新 |
| `MiniMax: Set API Key` | 设置 API Key |
| `MiniMax: Remove API Key` | 移除 Secret Storage 中的 Key |
| `MiniMax: Use API Key from Environment Variable` | 从环境变量中选择一个 Key |
| `MiniMax: Open MiniMax Usage Console` | 打开官方用量控制台 |
| `MiniMax: Export Usage History` | 导出本地历史（CSV / JSON） |
| `MiniMax: Clear Usage History` | 清除本地历史 |
| `MiniMax: Show Logs` | 查看输出日志 |

## 设置

| 设置 | 默认值 | 说明 |
| --- | --- | --- |
| `minimaxUsage.region` | `global` | `global` 国际站 / `cn` 国内站 |
| `minimaxUsage.refreshIntervalMinutes` | `5` | 自动刷新间隔（分钟） |
| `minimaxUsage.apiKey` | `""` | 明文 Key，支持 `${env:变量名}`；建议改用命令 |
| `minimaxUsage.apiKeyEnvVar` | `MINIMAX_API_KEY` | 回退使用的环境变量名，留空禁用 |
| `minimaxUsage.countSemantics` | `remaining` | 无百分比时如何理解 `*_usage_count` |
| `minimaxUsage.statusBar.display` | `remaining` | 显示剩余还是已用 |
| `minimaxUsage.statusBar.layout` | `detailed` | `detailed` / `compact` / `minimal` |
| `minimaxUsage.statusBar.showResetCountdown` | `false` | 状态栏追加重置倒计时 |
| `minimaxUsage.statusBar.showBalance` | `true` | 有余额时在状态栏显示 |
| `minimaxUsage.thresholds.warning` | `25` | 低于该百分比变黄 |
| `minimaxUsage.thresholds.critical` | `10` | 低于该百分比变红 |
| `minimaxUsage.alerts.enabled` | `true` | 低额度通知 |
| `minimaxUsage.history.retentionDays` | `7` | 本地历史保留天数 |
| `minimaxUsage.proxy` | `""` | 代理地址；留空则使用 VS Code 的 `http.proxy` |

## 隐私

- API Key 只发送给 MiniMax 的接口，不会发给其他任何服务。
- 用量历史只保存在本机 VS Code 的 globalState 中，不上传。

## 开发

```bash
npm install
npm run bundle   # 打包到 dist/extension.js
npm test         # 单元测试（解析、节奏计算、历史、状态栏与面板数据）
npm run package  # 生成 .vsix（需要先执行 npm run bundle，或用 vscode:prepublish）
```

按 `F5` 启动 Extension Development Host。

发布到 Marketplace 前需要把 `package.json` 里的 `publisher`（目前是占位值 `local-dev`）改成你自己的 Publisher ID。

## 已知限制

- 消耗节奏的预测需要至少 10 分钟且窗口的 0.5% 已经过去，否则显示"数据不足"。
- 余额没有币种信息。
- `token_plan/remains` 和 `account/query_balance` 都不是正式公开的 API 文档接口，MiniMax 之后可能调整。

## 许可

MIT
