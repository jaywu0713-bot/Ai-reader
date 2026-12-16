# AI Radar

AI Radar 将公开来源整理成七个栏目的简报，提供单条事件分析、求职筛选、搜索、来源健康检查和可选的 Telegram 推送。

[AI Radar 2.0 开发与验收计划](docs/superpowers/plans/2026-12-15-ai-radar-v2.md) 记录数据修复、五页界面、职业平台接入和趋势分析路线。

## 本地使用

在仓库根目录使用 Python 3.11+、Node.js 22.6+ 和 npm。CI 使用 Python 3.12 和 Node.js 22 系列。

```sh
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
npm --prefix web ci
ai-radar validate
npm --prefix web run dev
```

网页默认读取仓库中的 `web/public/data/radar.json`，打开已有快照无需模型密钥。早期快照可能只带部分收录。页面会显示实际可搜索数量，以及超过 36 小时的更新提示。

### AI Radar 2.0 阅读与问答

- 用 ⌘K 或 Ctrl+K 搜索当期文章、岗位与栏目综述。回车打开首条，Esc 逐层返回。情报库可以按发布日期、来源和已读状态筛选。
- 收藏、学习清单、标签与笔记保存在同一浏览器和站点的 localStorage。无标注的阅读历史最多保留 150 条。知识库可导出当前筛选结果为 Markdown，清除站点数据前请先导出。
- 在文章或综述中点击「问 AI」，或通过顶栏的 AI 助手询问本期简报。支持 Gemini、OpenAI 兼容服务和本地 Ollama。密钥只保存在当前标签页的 sessionStorage，对话按内容分开，刷新后清空。发问时浏览器直接向所选服务发送相关内容和问题，个人笔记不会自动附加。
- 职业中心仅展示快照中的岗位与资源，另提供 Handshake 和 LinkedIn 外链。趋势分析展示当期可读明细分布和信源健康，跨日统计待历史索引接入。


## 验证一次日采流程

以下命令使用临时目录，不会覆盖网页或个人数据库。第一步连接公开信息源。之后的 AI 分析与简报使用离线示例，`--dry-run` 仅打印通知。

```sh
run_dir=$(mktemp -d)
ai-radar ingest --db "$run_dir/daily.db" --limit 10
ai-radar stats --db "$run_dir/daily.db"
ai-radar analyze --db "$run_dir/daily.db" --limit 21 --batch-size 7 --mock
ai-radar digest --db "$run_dir/daily.db" --limit-per-module 8 --mock
ai-radar export --db "$run_dir/daily.db" --output "$run_dir/radar.json" --history-dir "$run_dir/history"
ai-radar brief --snapshot "$run_dir/radar.json" --mock --dry-run
```

- 真实分析使用环境变量 `GEMINI_API_KEY`，去掉 `--mock` 后会请求外部模型。只有去掉 `--dry-run` 才会真正发送 Telegram 消息。
- `ingest --limit` 限制每个来源，`analyze --limit` 限制本轮选取的事件。默认 `export` 输出数据库所有收录。用 `export --limit N` 可生成测试样本，不能同时指定历史归档。
- 请为个人书签和邮件提醒使用单独的本地数据库。工作流只从公开渠道采集。不要把私人数据库的导出文件、令牌或离线模型生成的样本提交到公共目录。

## 发布与回看

[每日工作流](.github/workflows/daily_radar.yml) 每日 UTC 15:17 排队，也支持手动触发。建议检查 Actions 的运行摘要确认实际时间和覆盖率。分析或综述缺失时保留已完成的结果并告警。采集为空或全量导出发现失效的内部引用时，不更新网页数据。

发布作业同时提交网页 JSON 和 `history/YYYY-MM-DD.json.gz`。日期采用 UTC，同一天重复运行保留该日最后一次发布，之前的版本可由 Git 找回。归档不随网页打包。可用 `gzip -dc history/YYYY-MM-DD.json.gz` 检查对应日期的 JSON。Telegram 作业按发布提交版本加载同一份数据，无分析和综述时跳过，发送失败不会撤销数据更新。

## 检查

```sh
ai-radar validate
pytest -q
ruff check .
npm --prefix web test
npm --prefix web run build
```

`ai-radar probe --category jobs` 可单独检查求职渠道的连通性。`ai-radar jobs-match --all` 列出本地数据库中包括未匹配岗位和研究资源在内的结果。
