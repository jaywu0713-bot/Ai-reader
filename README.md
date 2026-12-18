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
- 职业中心汇总公开快照和本机导入的岗位，科研资源单独展示。趋势分析展示跨期事件、当期分布和信源健康。

### 趋势、学习推荐与知识库助手

- 在 `/#analytics` 选择 7 天或 30 天、栏目和主题。点击柱形切换日期，展开明细核对来源。导出 Markdown 时沿用当前筛选。每个 UTC 日只保留最后一个快照，按规范链接生成的事件 ID 去重，最早一天是统计基线。首次出现只表示在最近 30 天可见明细中首次观察到，缺失日期不当作零。
- `web/public/data/history.json` 是公开摘要索引。初始版本来自 12 月 11 至 15 日的五次公开提交 `575fd3b`、`ab50e1b`、`d88fdc1`、`1dedaed`、`23125a1`，各有 100 条明细。运行 `python -m ai_radar.history` 将每日公开压缩存档及当前快照并入已有索引。请勿把私人资料放进公开输入目录。
- 在 `/#knowledge` 调整岗位技能缺口、最近 30 篇阅读的栏目和个人兴趣权重。建议优先选取未读资料，可加入学习清单、撤销、编辑目标及移除。个人设置仅保存在当前浏览器。
- 选择「最近 30 天」或「我的资料」后提问。网页按关键词逐题检索，未配置模型时展示本地摘录。配置模型后，发问会将问题及最多 5 条匹配文章的摘要、标题、日期和来源链接发送到所选服务。笔记、学习目标、标签和私人岗位不会随问题自动发送。引用序号只验证范围，请对照原文核实结论。
- 命令行运行 `ai-radar ask Claude --history --mock` 可用内存 SQLite FTS5 在公开索引中检索，不改写个人数据库。移除 `--mock` 可使用已配置的 Gemini。运行 `ai-radar weekly-report --history` 汇总截至最新快照的七个自然日。命令行无法读取浏览器偏好，使用默认技能列表。

### 职业中心

职业中心默认显示大洛杉矶和橙县的 AI 实习，优先展示岗位原文明确接受本科生的机会。学历匹配不代表符合所有资格条件。切换「全部方向」可查看其他实习和研究生岗位。

每日工作流从 Greenhouse、Ashby、Lever 的公开招聘板拉取岗位，并复查 config/sources/jobs.yaml 中列出的 Handshake 公开职位页。LinkedIn 搜索发现的职位通过 config/job_profile.yaml 的 linkedin_postings 关联到雇主原帖。仅在雇主仍列出岗位时展示关联链接。新增平台线索目前需要人工检索和核对，不使用个人账号登录。

1. 打开 `/#career`，选择「导入岗位」。支持粘贴带职位 ID 的 LinkedIn 和 Handshake 直链、带直链的职位提醒，也可读取 JSON、HTML 和 TXT 文件。预览时补充职位名称、公司、地点、截止日期和技能要求。仅有链接时不会自动访问原帖。平台登录、短链和邮件跳转页需要先打开具体职位。
2. 可选用 `extension/` 中的 Chrome 扩展。在原帖点击扩展，检查标题和链接，在摘要中粘贴技能要求，导出 JSON 后在职业中心导入。JSON 支持对象或数组，字段为 `url`、`title`、`company`、`city`、`mode`、`level`、`deadline` 和 `description`，仅链接必填。日期使用 YYYY-MM-DD。同平台同 ID 跳过重复导入，跨平台分别保留。
3. 已自行配置并授权 Gmail 的用户可在仓库根目录主动执行 `ai-radar jobs-gmail --career-json`，默认读取最近两天带 `ai-radar-jobs` 标签的最多十封邮件。该模式跳过 SQLite，只将职位标题和规范链接写入已忽略的 `data/private-career.json`，再次执行会覆盖此文件。通过「导入岗位」读取即可。网站和定时工作流不会自动读取邮箱。
4. 勾选个人技能，查看已匹配和待补充的关键词。匹配度只计算内置词表里识别出的不同技能，无法区分必需和优先条件。新增职位通过关键词初筛地区与职级，请核对原帖。用岗位卡片的下拉菜单加入看板，拖动或选择新阶段。移出看板会保留岗位，删除本机岗位会移除对应进度。
5. 岗位、技能和进度仅保存在当前浏览器、当前站点的 localStorage，清除站点数据会丢失记录。看板不会向雇主投递申请。私人文件不要放在公开快照、历史归档或网页静态目录。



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

[每日工作流](.github/workflows/daily_radar.yml) 每日 UTC 15:17 排队，也支持手动触发。手动运行默认不发送 Telegram，勾选 `send_telegram` 可启用通知。定时运行仍会正常发送。建议检查 Actions 的运行摘要确认实际时间和覆盖率。分析或综述缺失时保留已完成的结果并告警。采集为空或全量导出发现失效的内部引用时，不更新网页数据。

发布作业仅允许提交网页快照、历史索引和 `history/YYYY-MM-DD.json.gz`。日期采用 UTC，同一天重复运行保留该日最后一次发布，之前的版本可由 Git 找回。归档不随网页打包。可用 `gzip -dc history/YYYY-MM-DD.json.gz` 检查对应日期的 JSON。Telegram 作业按发布提交版本加载同一份数据，无分析和综述时跳过，发送失败不会撤销数据更新。

## 检查

```sh
ai-radar validate
pytest -q
ruff check .
npm --prefix web test
npm --prefix web run build
```

`ai-radar probe --category jobs` 可单独检查求职渠道的连通性。`ai-radar jobs-match --all` 列出本地数据库中包括未匹配岗位和研究资源在内的结果。
