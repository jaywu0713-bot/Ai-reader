import {
  groundedPrompt,
  retrieve,
  readingEvidence,
  validAnswer,
  type Evidence,
} from "../data/history";
import { Bot, RotateCcw, Send, Settings, X } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { CATEGORY_META, getItemHeadline } from "../config/categories";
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
  focusedDigest: ModuleDigest | null;
  focusedItem: RadarItem | null;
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
    const questions = documents
      ? nextHistory.slice(-1)
      : nextHistory.filter((m) => m.role === "user").slice(-3);
    const previous = questions.at(-2)?.content;
    const query =
      previous &&
      /上面|刚才|它|这个|前者|后者|然后|还有|为什么|呢|继续|上一个/.test(q)
        ? previous + " " + q
        : q;
    const refs = documents
      ? retrieve(query, documents)
      : readingEvidence(query, fallbackItems, focusedItem, focusedDigest);
    try {
      let content = "暂无相关证据。请换用更具体的产品名、技能或来源。";
      if (refs.length) {
        const excerpts = refs
          .map((r, i) => "[" + (i + 1) + "] " + r.excerpt.slice(0, 190))
          .join("\n\n");
        if (config.provider !== "ollama" && !config.apiKey.trim()) {
          content = "本地检索摘录 · 配置模型后可生成回答\n\n" + excerpts;
        } else {
          const prompt = questions.map((m) => m.content.slice(0, 1500));
          const answer = await callUserLLM(config, groundedPrompt(refs), [
            {
              role: "user",
              content:
                prompt.length === 1
                  ? prompt[0]
                  : "此前问题仅作语境\n" +
                    prompt.slice(0, -1).join("\n") +
                    "\n本次问题\n" +
                    prompt.at(-1),
            },
          ]);
          content = validAnswer(answer, refs.length)
            ? answer
            : "回答缺少可核对的引用，以下为资料摘录。\n\n" + excerpts;
        }
      }
      remember([...nextHistory, { role: "assistant", content, refs }]);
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
        : "本期情报 · " + fallbackItems.length + " 条可检索";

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
              密钥仅在本标签页会话中保存。配置模型后，每次发送最多 5 条摘录和
              {documents ? "本题" : "最近 3 个问题"}
              给所选服务。未配置时仅在本机检索。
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
                  : "回答依据采集的材料，引用可点开核对。支持连续追问。"}
              </p>
              {(documents
                ? [
                    "Claude 有哪些进展？",
                    "总结 Gemini 相关资料",
                    "Python 学习资料",
                  ]
                : focusedItem || focusedDigest
                  ? [
                      "具体有哪些变化，和此前相比有哪些可以核实的差异？",
                      "这对低成本 AI Agent 项目有什么影响，值得尝试吗？",
                      "哪些结论只有厂商声明，哪些有独立证据？",
                    ]
                  : [
                      "本期最值得关注的模型更新是什么？",
                      "对比 GPT 和 Claude 的编程能力与价格，有哪些证据？",
                      "哪些开源项目适合在 M4 上本地部署？",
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
              {m.content}
              {m.refs?.map((r, i) => (
                <a
                  className="evidence"
                  key={i}
                  href={r.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  [{i + 1}]{" "}
                  {r.published && r.published !== "未知"
                    ? "发布 " + r.published
                    : "收录 " + r.date}{" "}
                  · {r.source} {r.kind}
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
