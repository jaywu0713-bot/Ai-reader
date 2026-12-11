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
import type { SourceCategory } from "../types";

export interface CategoryMeta {
  id: SourceCategory;
  label: string;
  subtitle: string;
  image: string;
  icon: LucideIcon;
  stripClass: string;
  badgeClass: string;
  activeCardClass: string;
  iconBgClass: string;
}

export const CATEGORY_META: Record<SourceCategory, CategoryMeta> = {
  company: {
    id: "company",
    label: "公司动态",
    subtitle: "官方发布 · 模型与定价",
    image: "/images/cat-company.jpg",
    icon: Building2,
    stripClass: "bg-blue-600",
    badgeClass: "bg-blue-50 text-blue-800 border-blue-200",
    activeCardClass: "border-blue-600 ring-2 ring-blue-600/20 bg-blue-50/40",
    iconBgClass: "bg-blue-100 text-blue-700",
  },
  media: {
    id: "media",
    label: "新闻媒体",
    subtitle: "行业报道 · 深度解析",
    image: "/images/cat-media.jpg",
    icon: Newspaper,
    stripClass: "bg-amber-500",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    activeCardClass: "border-amber-500 ring-2 ring-amber-500/20 bg-amber-50/40",
    iconBgClass: "bg-amber-100 text-amber-700",
  },
  community: {
    id: "community",
    label: "AI 社区",
    subtitle: "HN / Dev.to · 开发者讨论",
    image: "/images/cat-community.jpg",
    icon: MessageSquare,
    stripClass: "bg-violet-600",
    badgeClass: "bg-violet-50 text-violet-800 border-violet-200",
    activeCardClass: "border-violet-600 ring-2 ring-violet-600/20 bg-violet-50/40",
    iconBgClass: "bg-violet-100 text-violet-700",
  },
  opensource: {
    id: "opensource",
    label: "开源项目",
    subtitle: "GitHub / HF · 工具与模型",
    image: "/images/cat-opensource.jpg",
    icon: GitBranch,
    stripClass: "bg-emerald-600",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    activeCardClass: "border-emerald-600 ring-2 ring-emerald-600/20 bg-emerald-50/40",
    iconBgClass: "bg-emerald-100 text-emerald-700",
  },
  research: {
    id: "research",
    label: "学术研究",
    subtitle: "arXiv / Papers · 前沿论文",
    image: "/images/cat-research.jpg",
    icon: GraduationCap,
    stripClass: "bg-indigo-600",
    badgeClass: "bg-indigo-50 text-indigo-800 border-indigo-200",
    activeCardClass: "border-indigo-600 ring-2 ring-indigo-600/20 bg-indigo-50/40",
    iconBgClass: "bg-indigo-100 text-indigo-700",
  },
  jobs: {
    id: "jobs",
    label: "工作实习",
    subtitle: "实习 · 初级工程 / 科研",
    image: "/images/cat-jobs.jpg",
    icon: Briefcase,
    stripClass: "bg-cyan-600",
    badgeClass: "bg-cyan-50 text-cyan-800 border-cyan-200",
    activeCardClass: "border-cyan-600 ring-2 ring-cyan-600/20 bg-cyan-50/40",
    iconBgClass: "bg-cyan-100 text-cyan-700",
  },
  learning: {
    id: "learning",
    label: "学习活动",
    subtitle: "课程 · 黑客松 · 福利",
    image: "/images/cat-learning.jpg",
    icon: Compass,
    stripClass: "bg-rose-500",
    badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
    activeCardClass: "border-rose-500 ring-2 ring-rose-500/20 bg-rose-50/40",
    iconBgClass: "bg-rose-100 text-rose-700",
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
