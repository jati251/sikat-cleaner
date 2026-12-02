import React from "react";
import { OptimizerPanel } from "@/features/performance/components/OptimizerPanel";
import { useBottleneckAuditQuery } from "@/features/performance/api";
import { useSystemDataXrayQuery } from "../api";
import { RepairCenterPanel } from "./RepairCenterPanel";
import { SystemDataXrayPanel } from "./SystemDataXrayPanel";
import { ViewHeader } from "@/components/ui/ViewHeader";
import { CategoryTabs } from "@/components/ui/CategoryTabs";
import { Badge } from "@/components/ui/Badge";
import { Wrench } from "lucide-react";

type OptimizeTab = "doctor" | "repair" | "xray";

export const OptimizeRepairView: React.FC = () => {
  const [activeTab, setActiveTab] = React.useState<OptimizeTab>("doctor");
  const { data: audit } = useBottleneckAuditQuery(true);
  const { data: xray } = useSystemDataXrayQuery(activeTab === "xray");

  const tabs = React.useMemo(
    () => [
      {
        id: "doctor",
        label: "Bottleneck Doctor & Tweaks",
        count: audit?.issues.length,
      },
      {
        id: "repair",
        label: "macOS Repair Center",
      },
      {
        id: "xray",
        label: "System Data X-Ray",
        count: xray?.apfs_snapshots.length || undefined,
      },
    ],
    [audit?.issues.length, xray?.apfs_snapshots.length]
  );

  return (
    <div className="h-full flex flex-col px-5 py-4 space-y-3.5 overflow-hidden relative">
      <ViewHeader
        icon={Wrench}
        iconColor="text-[#38bdf8]"
        iconBg="bg-[#38bdf8]/12 border-[#38bdf8]/20"
        title="Optimize & Repair macOS"
        description="Diagnose performance bottlenecks, apply Lightweight Mode, run macOS system repairs, and inspect System Data."
        actions={
          audit ? (
            <Badge
              variant={
                audit.health_score >= 85
                  ? "emerald"
                  : audit.health_score >= 65
                  ? "amber"
                  : "rose"
              }
            >
              Health {audit.health_score}/100
            </Badge>
          ) : undefined
        }
      />

      <div className="flex-shrink-0">
        <CategoryTabs
          tabs={tabs}
          activeTab={activeTab}
          onChange={(id) => setActiveTab(id as OptimizeTab)}
        />
      </div>

      <div className="flex-1 overflow-y-auto mac-scroll">
        {activeTab === "doctor" && <OptimizerPanel />}
        {activeTab === "repair" && <RepairCenterPanel />}
        {activeTab === "xray" && <SystemDataXrayPanel />}
      </div>
    </div>
  );
};
