import {
  Briefcase,
  Building2,
  Compass,
  GitBranch,
  GraduationCap,
  MessageSquare,
  Newspaper,
  type LucideIcon,
} from "lucide-react";
import { isJobResource } from "../data/feed";
import type { CredibilityTier, RadarItem, SourceCategory } from "../types";

export interface CategoryMeta {
  id: SourceCategory;
  label: string;
  subtitle: string;
  image: string;
  icon: LucideIcon;
  dotClass: string;
  stripClass: string;
  badgeClass: string;
  iconBgClass: string;
}

export const CATEGORY_META: Record<SourceCategory, CategoryMeta> = {
  company: {
    id: "company",
    label: "公司动态",
    subtitle: "官方发布 · 模型与定价",
    image: "/images/cat-company.jpg",
    icon: Building2,
    dotClass: "bg-sky-400",
    stripClass: "bg-sky-400",
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-400/30",
    iconBgClass: "bg-sky-500/15 text-sky-300",
  },
  media: {
    id: "media",
    label: "新闻媒体",
    subtitle: "行业报道 · 深度解析",
    image: "/images/cat-media.jpg",
    icon: Newspaper,
    dotClass: "bg-amber-400",
    stripClass: "bg-amber-400",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-400/30",
    iconBgClass: "bg-amber-500/15 text-amber-300",
  },
  community: {
    id: "community",
    label: "AI 社区",
    subtitle: "HN / Dev.to · 开发者讨论",
    image: "/images/cat-community.jpg",
    icon: MessageSquare,
    dotClass: "bg-violet-400",
    stripClass: "bg-violet-400",
    badgeClass: "bg-violet-500/15 text-violet-300 border-violet-400/30",
    iconBgClass: "bg-violet-500/15 text-violet-300",
  },
  opensource: {
    id: "opensource",
    label: "开源项目",
    subtitle: "GitHub / HF · 工具与模型",
    image: "/images/cat-opensource.jpg",
    icon: GitBranch,
    dotClass: "bg-emerald-400",
    stripClass: "bg-emerald-400",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
    iconBgClass: "bg-emerald-500/15 text-emerald-300",
  },
  research: {
    id: "research",
    label: "学术研究",
    subtitle: "arXiv / Papers · 前沿论文",
    image: "/images/cat-research.jpg",
    icon: GraduationCap,
    dotClass: "bg-indigo-400",
    stripClass: "bg-indigo-400",
    badgeClass: "bg-indigo-500/15 text-indigo-300 border-indigo-400/30",
    iconBgClass: "bg-indigo-500/15 text-indigo-300",
  },
  jobs: {
    id: "jobs",
    label: "工作实习",
    subtitle: "实习 · 初级工程 / 科研",
    image: "/images/cat-jobs.jpg",
    icon: Briefcase,
    dotClass: "bg-cyan-400",
    stripClass: "bg-cyan-400",
    badgeClass: "bg-cyan-500/15 text-cyan-300 border-cyan-400/30",
    iconBgClass: "bg-cyan-500/15 text-cyan-300",
  },
  learning: {
    id: "learning",
    label: "学习活动",
    subtitle: "课程 · 黑客松 · 福利",
    image: "/images/cat-learning.jpg",
    icon: Compass,
    dotClass: "bg-rose-400",
    stripClass: "bg-rose-400",
    badgeClass: "bg-rose-500/15 text-rose-300 border-rose-400/30",
    iconBgClass: "bg-rose-500/15 text-rose-300",
  },
};

export const ALL_CATEGORIES: SourceCategory[] = [
  "company",
  "media",
  "community",
  "opensource",
  "research",
  "jobs",
  "learning",
];

export function getSourceRoleLabel(tier: CredibilityTier, category: SourceCategory): string {
  if (category === "research" && tier === "academic") return "原始论文";
  if (category === "opensource" && (tier === "official" || tier === "aggregator")) return "项目仓库";
  if (tier === "official") return "官方来源";
  if (tier === "academic") return "原始论文";
  if (tier === "mainstream_media") return "媒体报道";
  if (tier === "community") return "社区原帖";
  if (tier === "aggregator") return "聚合来源";
  return "待核实";
}

export function getActionLinkLabel(item: RadarItem): string {
  const eventType = item.analysis?.event_type;
  if (isJobResource(item)) return "查看科研资源";
  if (eventType === "学生优惠") return "查看优惠条款";
  if (eventType === "招聘实习" || item.category === "jobs") return "申请岗位";
  if (eventType === "学习活动") return "活动报名";
  return "阅读原文";
}

export function getItemHeadline(item: RadarItem): string {
  return item.analysis?.headline_zh?.trim() || item.title;
}

export function getItemSummary(item: RadarItem): string {
  return (
    item.event?.delta?.trim() ||
    item.analysis?.summary_zh?.trim() ||
    item.analysis?.what_happened?.trim() ||
    item.summary.trim()
  );
}

export function getItemTypeTopicEntities(item: RadarItem): string {
  if (isJobResource(item)) return "科研资源";
  const parts: string[] = [];
  if (item.analysis?.event_type) parts.push(item.analysis.event_type);
  if (item.analysis?.topic) parts.push(item.analysis.topic);
  if (item.analysis?.entities && item.analysis.entities.length > 0) {
    parts.push(item.analysis.entities.slice(0, 2).join(" / "));
  }
  if (parts.length === 0) {
    parts.push(CATEGORY_META[item.category].label);
    parts.push(item.source_id);
  }
  return parts.join(" · ");
}

export function renderStarsText(stars: number | null | undefined): string {
  if (typeof stars !== "number" || stars < 1 || stars > 5) return "待核实";
  return "★".repeat(stars) + "☆".repeat(5 - stars);
}
