import { AlertCircle, CheckCircle2, MinusCircle } from "lucide-react";
import type { SourceHealthEntry } from "../types";
import { CategoryBadge } from "./Badge";

export function HealthView({ entries }: { entries: SourceHealthEntry[] }) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900">
          信源健康监控（{entries.length} 个已登记信源）
        </h2>
        <span className="text-xs text-slate-500 font-mono">最近一次采集状态</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
            <tr>
              <th className="px-4 py-2.5 font-medium">Source ID</th>
              <th className="px-4 py-2.5 font-medium">分类</th>
              <th className="px-4 py-2.5 font-medium">状态</th>
              <th className="px-4 py-2.5 font-medium text-right">抓取条数</th>
              <th className="px-4 py-2.5 font-medium text-right">耗时</th>
              <th className="px-4 py-2.5 font-medium">备注 / 错误</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {entries.map((entry) => (
              <tr key={entry.source_id} className="hover:bg-slate-50">
                <td className="px-4 py-2.5 font-mono text-xs text-slate-900">
                  {entry.source_id}
                </td>
                <td className="px-4 py-2.5">
                  <CategoryBadge category={entry.category} />
                </td>
                <td className="px-4 py-2.5">
                  {entry.status === "ok" && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      ok
                    </span>
                  )}
                  {entry.status === "skipped" && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                      <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      skipped
                    </span>
                  )}
                  {entry.status === "error" && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700">
                      <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      error
                    </span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-700">
                  {entry.items_fetched}
                </td>
                <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-500">
                  {entry.duration_ms}ms
                </td>
                <td className="px-4 py-2.5 text-xs text-slate-500 max-w-xs truncate">
                  {entry.error_message || "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
