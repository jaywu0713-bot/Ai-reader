import { groundedPrompt, retrieve, type Evidence } from "../data/history";
import { Bot, RotateCcw, Send, Settings, X } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import {
  CATEGORY_META,
  getItemHeadline,
  getItemSummary,
} from "../config/categories";
import type { ModuleDigest, RadarItem } from "../types";

type ProviderKind = "gemini" | "openai" | "ollama";

interface BYOKConfig {
  provider: ProviderKind;
  apiKey: string;
  model: string;
  baseUrl: string;
}

const STORAGE_KEY = "ai_radar_byok_config_v1";

const DEFAULT_CONFIG: BYOKConfig = {
  provider: "gemini",
  apiKey: "",
  model: "gemini-3.5-flash-lite",
  baseUrl: "https://api.openai.com/v1",
};

function loadConfig(): BYOKConfig {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw
      ? { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<BYOKConfig>) }
      : DEFAULT_CONFIG;
  } catch {
    return DEFAULT_CONFIG;
  }
}

interface ChatMessage {
  refs?: Evidence[];
  role: "user" | "assistant";
  content: string;
}

const conversations = new Map<string, ChatMessage[]>();
interface BriefChatDrawerProps {
  documents?: Evidence[];
  scope: string;
  fallbackItems: RadarItem[];
  open: boolean;
  onClose: () => void;
  digests: ModuleDigest[];
  focusedDigest: ModuleDigest | null;
  focusedItem: RadarItem | null;
}

function buildContextPrompt(
  digests: ModuleDigest[],
  focusedDigest: ModuleDigest | null,
  focusedItem: RadarItem | null,
): string {
  let body = "";
  if (focusedItem) {
    const label =
      CATEGORY_META[focusedItem.category]?.label ?? focusedItem.category;
    const sources = (
      focusedItem.related_sources.length > 0
        ? focusedItem.related_sources
        : [
            {
              source_id: focusedItem.source_id,
              url: focusedItem.original_url,
              credibility_tier: focusedItem.credibility_tier,
            },
          ]
    )
      .map((s) => `- [${s.source_id}] ${s.url}`)
      .join("\n");
    body =
      `【当前聚焦事件 · ${label}】${getItemHeadline(focusedItem)}\n` +
      `原始标题: ${focusedItem.title}\n` +
      `摘要: ${getItemSummary(focusedItem)}\n` +
      `动态: ${focusedItem.analysis?.what_happened ?? ""}\n` +
      `影响: ${focusedItem.analysis?.why_important ?? ""}\n` +
      `建议: ${focusedItem.analysis?.action_advice ?? ""}\n` +
      `可信度: ${focusedItem.analysis?.credibility_stars ?? "待核实"} (${
        focusedItem.analysis?.credibility_reason ?? ""
      })\n` +
      `学生关联: ${focusedItem.analysis?.student_relevance_level ?? ""} (${
        focusedItem.analysis?.student_relevance_reason ?? ""
      })\n` +
      `来源链接:\n${sources}`;
  } else {
    const target = focusedDigest ? [focusedDigest] : digests;
    body = target
      .map((d) => {
        const label = CATEGORY_META[d.category]?.label ?? d.category;
        const links = d.citations
          .map((c) => `- ${c.title} (${c.url})`)
          .join("\n");
        return (
          `[${label}] ${d.headline}\n` +
          `动态: ${d.dynamic_summary ?? ""}\n` +
          `影响: ${d.impact_summary ?? ""}\n` +
          `建议: ${d.action_advice ?? ""}\n` +
          `学生关联: ${d.student_relevance ?? ""}\n` +
          `深度解析: ${d.deep_analysis || d.short_essay}\n` +
          `链接:\n${links}`
        );
      })
      .join("\n\n---\n\n");
  }

  return (
    "你是 AI Radar 的随身技术导师与阅读伙伴。用户是正在学习 AI 并寻找实习的大学生，" +
    "请用自然、友好、通俗易懂的聊天语气进行多轮对话：\n" +
    "1. **新闻事实与链接**：严格以以下简报/事件内容为准，绝不编造不存在的新闻或 URL。\n" +
    "2. **概念科普与对比**：当用户让你科普概念、讲前因后果或与以前方案对比时，结合前几轮上下文通俗讲解。\n" +
    "3. 需要引用时附上对应原始链接。\n\n" +
    body
  );
}

async function callUserLLM(
  cfg: BYOKConfig,
  systemContext: string,
  history: ChatMessage[],
): Promise<string> {
  const recentHistory = history.slice(-12);

  if (cfg.provider === "gemini") {
    if (!cfg.apiKey.trim()) {
      throw new Error(
        "请先在上方设置中填入你自己的 Gemini API Key（仅本次会话有效）。",
      );
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      cfg.model.trim() || "gemini-3.5-flash-lite",
    )}:generateContent`;
    const resp = await fetch(url, {
      signal: AbortSignal.timeout(60000),
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": cfg.apiKey.trim(),
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemContext }] },
        contents: recentHistory.map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        })),
      }),
    });
    if (!resp.ok) throw new Error(`Gemini API 错误 (HTTP ${resp.status})`);
    const data = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "未返回内容。";
  }

  if (cfg.provider === "ollama") {
    const base = (cfg.baseUrl.trim() || "http://localhost:11434").replace(
      /\/$/,
      "",
    );
    const resp = await fetch(`${base}/api/chat`, {
      signal: AbortSignal.timeout(60000),
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: cfg.model.trim() || "qwen2.5",
        stream: false,
        messages: [
          { role: "system", content: systemContext },
          ...recentHistory,
        ],
      }),
    });
    if (!resp.ok) throw new Error(`Ollama 错误 (HTTP ${resp.status})`);
    const data = (await resp.json()) as { message?: { content?: string } };
    return data.message?.content ?? "未返回内容。";
  }

  if (!cfg.apiKey.trim()) {
    throw new Error("请先在上方设置中填入你的 API Key。");
  }
  const base = (cfg.baseUrl.trim() || "https://api.openai.com/v1").replace(
    /\/$/,
    "",
  );
  const resp = await fetch(`${base}/chat/completions`, {
    signal: AbortSignal.timeout(60000),
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: cfg.model.trim() || "gpt-4o-mini",
      messages: [{ role: "system", content: systemContext }, ...recentHistory],
    }),
  });
  if (!resp.ok) throw new Error(`OpenAI 兼容接口错误 (HTTP ${resp.status})`);
  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content ?? "未返回内容。";
}

export function BriefChatDrawer({
  scope,
  documents,
  fallbackItems,
  open,
  onClose,
  digests,
  focusedDigest,
  focusedItem,
}: BriefChatDrawerProps) {
  const [config, setConfig] = useState<BYOKConfig>(() => loadConfig());
  const [showSettings, setShowSettings] = useState(
    () => loadConfig().provider !== "ollama" && !loadConfig().apiKey,
  );
  const [messages, setMessages] = useState<ChatMessage[]>(
    () => conversations.get(scope) || [],
  );
  function remember(history: ChatMessage[]) {
    conversations.set(scope, history);
    setMessages(history);
  }
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const timeline = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (timeline.current)
      timeline.current.scrollTop = timeline.current.scrollHeight;
  }, [messages, loading]);
  if (!open) return null;

  const saveConfig = (next: BYOKConfig) => {
    setConfig(next);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleSend = async (textOverride?: string) => {
    const q = (textOverride ?? input).trim();
    if (!q || loading) return;
    setInput("");
    const nextHistory: ChatMessage[] = [
      ...(conversations.get(scope) || []),
      { role: "user", content: q },
    ];
    setMessages(nextHistory);
    setLoading(true);
    const refs = documents ? retrieve(q, documents) : undefined;
    try {
      if (refs) {
        let content = "暂无相关证据。请换用更具体的产品名、技能或来源。";
        if (refs.length) {
          const excerpts = refs
            .map((r, i) => "[" + (i + 1) + "] " + r.excerpt.slice(0, 160))
            .join("\n\n");
          if (config.provider !== "ollama" && !config.apiKey.trim()) {
            content = "本地检索摘录 · 配置模型后可生成回答\n\n" + excerpts;
          } else {
            const answer = await callUserLLM(config, groundedPrompt(refs), [
              { role: "user", content: q },
            ]);
            const numbers = Array.from(answer.matchAll(/\[(\d+)\]/g), (m) =>
              Number(m[1]),
            );
            content =
              numbers.length &&
              numbers.every((n) => n > 0 && n <= refs.length) &&
              !/https?:\/\//i.test(answer)
                ? answer
                : "回答缺少可核对的引用，以下为原文摘录。\n\n" + excerpts;
          }
        }
        remember([...nextHistory, { role: "assistant", content, refs }]);
        return;
      }
      const ctx =
        buildContextPrompt(digests, focusedDigest, focusedItem) +
        (!focusedItem && !digests.length
          ? fallbackItems
              .slice(0, 15)
              .map((s) =>
                [
                  getItemHeadline(s),
                  getItemSummary(s).slice(0, 300),
                  s.original_url,
                ].join(" "),
              )
              .join("\n")
          : "");
      const reply = await callUserLLM(config, ctx, nextHistory);
      remember([...nextHistory, { role: "assistant", content: reply }]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "请求失败";
      setMessages([
        ...nextHistory,
        { role: "assistant", content: `出错了：${msg}`, refs },
      ]);
      setInput(q);
    } finally {
      setLoading(false);
    }
  };

  const scopeLabel = documents
    ? "逐题检索 · " + documents.length + " 条资料"
    : focusedItem
      ? `当前事件：${getItemHeadline(focusedItem).slice(0, 26)}...`
      : focusedDigest
        ? `当前板块：${CATEGORY_META[focusedDigest.category].label}`
        : digests.length
          ? `全部 ${digests.length} 个板块今日简报`
          : `本期前 ${Math.min(fallbackItems.length, 15)} 条收录`;

  return (
    <div className="h-full">
      <section
        aria-label="AI 问简报助手"
        className="w-full max-w-md bg-[var(--panel)] text-[var(--ink)] h-full overflow-y-auto flex flex-col shadow-2xl border-l border-[var(--line)]"
      >
        <div className="px-4 py-3 border-b border-[var(--line)] flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <Bot
              className="w-4.5 h-4.5 text-[var(--key)] shrink-0"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[var(--ink)]">
                {documents ? "知识库助手" : "AI 助手"}
              </h2>
              <p className="text-[11px] text-[var(--sub)] truncate">
                {scopeLabel}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                disabled={loading}
                onClick={() => remember([])}
                title="清空对话"
                aria-label="清空对话"
                className="p-1.5 rounded-md text-[var(--sub)] hover:bg-white/10 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowSettings((s) => !s)}
              aria-label="模型设置"
              className="p-1.5 rounded-md text-[var(--sub)] hover:bg-white/10 cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭问答"
              className="p-1.5 rounded-md text-[var(--sub)] hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {showSettings && (
          <div className="p-4 bg-[var(--bg)] border-b border-[var(--line)] space-y-2.5 text-xs">
            <p className="text-[11px] text-[var(--sub)]">
              密钥仅在本标签页会话中保存。发送问题时，所选模型服务会收到请求凭证、问题和当前阅读内容。
            </p>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[var(--sub)] font-medium">
                  模型提供方
                </span>
                <select
                  value={config.provider}
                  onChange={(e) => {
                    const p = e.target.value as ProviderKind;
                    const defaultModel =
                      p === "gemini"
                        ? "gemini-3.5-flash-lite"
                        : p === "ollama"
                          ? "qwen2.5"
                          : "gpt-4o-mini";
                    const defaultBase =
                      p === "ollama"
                        ? "http://localhost:11434"
                        : "https://api.openai.com/v1";
                    saveConfig({
                      ...config,
                      apiKey: "",
                      provider: p,
                      model: defaultModel,
                      baseUrl: defaultBase,
                    });
                  }}
                  className="w-full px-2 py-1.5 border border-[var(--line)] rounded bg-[var(--panel)] text-[var(--ink)]"
                >
                  <option value="gemini">Google Gemini</option>
                  <option value="openai">
                    OpenAI 兼容 (DeepSeek/OpenRouter)
                  </option>
                  <option value="ollama">本地 Ollama (免 Key)</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[var(--sub)] font-medium">模型名</span>
                <input
                  type="text"
                  value={config.model}
                  onChange={(e) =>
                    saveConfig({ ...config, model: e.target.value })
                  }
                  className="w-full px-2 py-1.5 border border-[var(--line)] rounded bg-[var(--panel)] text-[var(--ink)] font-mono"
                />
              </label>
            </div>
            {config.provider !== "gemini" && (
              <label className="block space-y-1">
                <span className="text-[var(--sub)] font-medium">
                  API Base URL
                </span>
                <input
                  type="text"
                  value={config.baseUrl}
                  onChange={(e) =>
                    saveConfig({
                      ...config,
                      apiKey: "",
                      baseUrl: e.target.value,
                    })
                  }
                  className="w-full px-2 py-1.5 border border-[var(--line)] rounded bg-[var(--panel)] text-[var(--ink)] font-mono"
                />
              </label>
            )}
            {config.provider !== "ollama" && (
              <label className="block space-y-1">
                <span className="text-[var(--sub)] font-medium">
                  你的 API Key
                </span>
                <input
                  type="password"
                  value={config.apiKey}
                  placeholder="粘贴你的 API Key..."
                  onChange={(e) =>
                    saveConfig({ ...config, apiKey: e.target.value })
                  }
                  className="w-full px-2 py-1.5 border border-[var(--line)] rounded bg-[var(--panel)] text-[var(--ink)] font-mono"
                />
              </label>
            )}
          </div>
        )}

        <div
          ref={timeline}
          aria-live="polite"
          className="flex-1 min-h-32 overflow-y-auto p-4 space-y-3 text-sm"
        >
          {messages.length === 0 && (
            <div className="space-y-2">
              <p className="text-xs text-[var(--sub)]">
                {documents
                  ? "每题独立检索，最多发送 5 条匹配的文章摘录和问题。不会附带笔记、标签或个人岗位。"
                  : "支持连续多轮追问！你可以点击下面问题或自由提问："}
              </p>
              {(documents
                ? [
                    "Claude 有哪些进展？",
                    "总结 Gemini 相关资料",
                    "Python 学习资料",
                  ]
                : [
                    "用大白话给我讲讲这件事的前因后果",
                    "这和学生学习、项目或实习有什么关系？",
                    "这个消息的依据有多可靠，还需要注意什么？",
                  ]
              ).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleSend(q)}
                  className="block w-full text-left px-3 py-2 text-xs rounded-lg border border-[var(--line)] bg-[var(--bg)] hover:border-[var(--key)]/50 text-[var(--ink)] cursor-pointer transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`p-3 rounded-xl text-xs leading-relaxed whitespace-pre-wrap ${
                m.role === "user"
                  ? "bg-[var(--key)] text-[var(--button)] font-medium ml-8"
                  : "bg-[var(--bg)] text-[var(--ink)] border border-[var(--line)] mr-6"
              }`}
            >
              {m.refs
                ? m.content
                : m.role === "assistant"
                  ? m.content
                      .split(/(https?:\/\/[^\s)）<>，。]+)/g)
                      .map((part, i) =>
                        i % 2 ? (
                          <a
                            className="underline break-all"
                            key={i}
                            href={part}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {part}
                          </a>
                        ) : (
                          part
                        ),
                      )
                  : m.content}
              {m.refs?.map((r, i) => (
                <a
                  className="evidence"
                  key={i}
                  href={r.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  [{i + 1}] {r.date} · {r.source}
                  <br />
                  {r.title}
                </a>
              ))}
            </div>
          ))}

          {loading && (
            <p className="text-xs text-[var(--sub)]">正在思考中...</p>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="p-3 border-t border-[var(--line)] flex gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={loading}
            placeholder={
              documents
                ? "输入关键词或完整问题…"
                : "针对当前内容提问或连续追问..."
            }
            className="flex-1 px-3 py-2 text-sm border border-[var(--line)] rounded-lg bg-[var(--bg)] text-[var(--ink)] placeholder-[var(--sub)]/60 focus:outline-none focus:ring-2 focus:ring-[var(--key)]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="发送问题"
            className="px-3.5 py-2 rounded-lg bg-[var(--key)] text-[var(--button)] font-semibold hover:opacity-90 disabled:opacity-40 cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </section>
    </div>
  );
}
