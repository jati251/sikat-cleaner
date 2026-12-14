import React from "react";
import { hierarchy, pack, type HierarchyCircularNode } from "d3-hierarchy";
import { LensNode } from "@/types";
import { formatBytes } from "@/utils/formatters";
import { HardDrive } from "lucide-react";

interface SpaceLensBubbleMapProps {
  nodes: LensNode[];
  totalBytes: number;
  currentPath: string;
  selectedNodeId: string | null;
  onSelectNode: (node: LensNode) => void;
  onDiveIn: (node: LensNode) => void;
}

interface BubbleDatum extends Partial<LensNode> {
  name: string;
  value?: number;
  children?: BubbleDatum[];
}

interface PackedItem extends LensNode {
  x: number;
  y: number;
  r: number;
  value: number;
}

export const SpaceLensBubbleMap: React.FC<SpaceLensBubbleMapProps> = ({
  nodes,
  totalBytes: _totalBytes,
  selectedNodeId,
  onSelectNode,
  onDiveIn,
}) => {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const tooltipRef = React.useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = React.useState({
    width: 800,
    height: 520,
  });
  const [hoveredNode, setHoveredNode] = React.useState<PackedItem | null>(null);

  const positionTooltip = React.useCallback(
    (clientX: number, clientY: number) => {
      const container = containerRef.current;
      const tooltip = tooltipRef.current;
      if (!container || !tooltip) return;
      const rect = container.getBoundingClientRect();
      const x = Math.min(clientX - rect.left + 14, Math.max(dimensions.width - 230, 12));
      const y = Math.max(clientY - rect.top - 45, 12);
      tooltip.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    },
    [dimensions.width]
  );

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = (width: number, height: number) => {
      if (width > 100 && height > 100) {
        const nextW = Math.floor(width);
        const nextH = Math.floor(height);
        setDimensions((prev) =>
          prev.width === nextW && prev.height === nextH
            ? prev
            : { width: nextW, height: nextH }
        );
      }
    };

    const rect = el.getBoundingClientRect();
    updateSize(rect.width, rect.height);

    let rafId: number | null = null;
    const observer = new ResizeObserver((entries) => {
      const last = entries[entries.length - 1];
      if (!last) return;
      const { width, height } = last.contentRect;
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = null;
        updateSize(width, height);
      });
    });
    observer.observe(el);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  const packedItems = React.useMemo<PackedItem[]>(() => {
    if (nodes.length === 0) return [];

    const width = Math.max(dimensions.width, 300);
    const height = Math.max(dimensions.height, 300);

    const topNodes = [...nodes]
      .sort((a, b) => b.size_bytes - a.size_bytes)
      .slice(0, 28);

    // Use a dynamic floor relative to the largest node and a gentle power scale
    // BEFORE packing so d3.pack() keeps small bubbles readable with zero overlap.
    const maxSize = Math.max(...topNodes.map((n) => n.size_bytes), 1);
    const sizeFloor = Math.max(maxSize * 0.0005, 1);

    const rootData: BubbleDatum = {
      name: "root",
      children: topNodes.map((n) => ({
        ...n,
        value: Math.pow(Math.max(n.size_bytes, sizeFloor), 0.3),
      })),
    };

    const packLayout = pack<BubbleDatum>()
      .size([width - 32, height - 32])
      .padding(8);

    const root = hierarchy<BubbleDatum>(rootData)
      .sum((d) => d.value ?? 0)
      .sort((a, b) => (b.value || 0) - (a.value || 0));

    const packedRoot = packLayout(root) as HierarchyCircularNode<BubbleDatum>;
    const leaves = packedRoot.leaves();
    return leaves.map((leaf) => ({
      ...(leaf.data as LensNode),
      x: leaf.x + 16,
      y: leaf.y + 16,
      r: Math.max(leaf.r, 0),
      value: leaf.value ?? 0,
    }));
  }, [nodes, dimensions]);

  const getNodeColor = (node: LensNode, isSelected: boolean) => {
    if (isSelected) {
      return {
        fill: "#0a84ff",
        stroke: "rgba(255,255,255,0.85)",
        strokeWidth: 2,
        textColor: "#ffffff",
        sizeColor: "rgba(255,255,255,0.85)",
      };
    }

    if (node.is_dir) {
      return {
        fill: "rgba(10, 132, 255, 0.16)",
        stroke: "rgba(10, 132, 255, 0.55)",
        strokeWidth: 1.5,
        textColor: "rgba(255,255,255,0.92)",
        sizeColor: "#64b5ff",
      };
    }

    switch (node.file_type) {
      case "video":
      case "disk_image":
        return {
          fill: "rgba(255, 69, 58, 0.16)",
          stroke: "rgba(255, 69, 58, 0.5)",
          strokeWidth: 1.5,
          textColor: "rgba(255,255,255,0.92)",
          sizeColor: "#ff8a80",
        };
      case "archive":
        return {
          fill: "rgba(255, 159, 10, 0.16)",
          stroke: "rgba(255, 159, 10, 0.5)",
          strokeWidth: 1.5,
          textColor: "rgba(255,255,255,0.92)",
          sizeColor: "#ffb340",
        };
      case "audio":
        return {
          fill: "rgba(48, 209, 88, 0.16)",
          stroke: "rgba(48, 209, 88, 0.5)",
          strokeWidth: 1.5,
          textColor: "rgba(255,255,255,0.92)",
          sizeColor: "#4cd964",
        };
      case "code":
        return {
          fill: "rgba(191, 90, 242, 0.16)",
          stroke: "rgba(191, 90, 242, 0.5)",
          strokeWidth: 1.5,
          textColor: "rgba(255,255,255,0.92)",
          sizeColor: "#d99bff",
        };
      default:
        return {
          fill: "rgba(255, 255, 255, 0.06)",
          stroke: "rgba(255, 255, 255, 0.16)",
          strokeWidth: 1.5,
          textColor: "rgba(255,255,255,0.88)",
          sizeColor: "rgba(255,255,255,0.55)",
        };
    }
  };

  const getTruncatedName = (
    name: string,
    radius: number,
    fontSize: number
  ): string => {
    const availableWidth = radius * 1.6;
    const approxCharWidth = fontSize * 0.62;
    const maxChars = Math.max(Math.floor(availableWidth / approxCharWidth), 3);
    if (name.length <= maxChars) return name;
    return name.slice(0, maxChars - 1) + "…";
  };

  if (nodes.length === 0) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center text-white/45 gap-2 mac-card">
        <HardDrive className="h-8 w-8 text-white/30" />
        <p className="text-[14px] font-medium text-white/80">
          This folder is empty
        </p>
        <span className="text-[12px] text-white/45">
          No files or directories detected
        </span>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onMouseMove={(e) => {
        if (!hoveredNode) return;
        positionTooltip(e.clientX, e.clientY);
      }}
      className="relative w-full h-full min-w-0 min-h-0 mac-card bg-[#090d16] overflow-hidden select-none"
    >
      <svg
        className="absolute inset-0 w-full h-full overflow-visible"
        viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
        preserveAspectRatio="xMidYMid meet"
      >
        {packedItems.map((item) => {
          const isSelected = item.id === selectedNodeId;
          const color = getNodeColor(item, isSelected);

          const r = item.r;
          const nameFontSize = Math.min(Math.max(r * 0.22, 8.5), 13);
          const sizeFontSize = Math.min(Math.max(r * 0.19, 8), 12);
          const iconSize = Math.min(Math.max(r * 0.28, 13), 22);
          const verticalOffset = Math.min(r * 0.32, 26);
          const truncatedName = getTruncatedName(item.name, r, nameFontSize);
          const formattedSize = formatBytes(item.size_bytes);

          return (
            <g
              key={item.id}
              transform={`translate(${item.x}, ${item.y})`}
              className="cursor-pointer group transition-opacity duration-150"
              onClick={() => onSelectNode(item)}
              onDoubleClick={() => {
                if (item.is_dir) onDiveIn(item);
              }}
              onMouseEnter={(e) => {
                setHoveredNode(item);
                requestAnimationFrame(() => positionTooltip(e.clientX, e.clientY));
              }}
              onMouseLeave={() => setHoveredNode(null)}
            >
              {isSelected && (
                <circle
                  r={r + 4}
                  fill="none"
                  stroke="rgba(10, 132, 255, 0.7)"
                  strokeWidth="1.5"
                />
              )}

              <circle
                r={r}
                fill={color.fill}
                stroke={color.stroke}
                strokeWidth={color.strokeWidth}
                className="transition-all duration-150 group-hover:brightness-125"
              />

              {r >= 46 ? (
                <g className="pointer-events-none">
                  <text
                    x="0"
                    y={-verticalOffset}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={iconSize}
                    className="select-none"
                  >
                    {item.is_dir
                      ? "📁"
                      : item.file_type === "video"
                      ? "🎬"
                      : item.file_type === "disk_image"
                      ? "💿"
                      : item.file_type === "archive"
                      ? "📦"
                      : item.file_type === "code"
                      ? "⚡"
                      : "📄"}
                  </text>

                  <text
                    x="0"
                    y={2}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={color.textColor}
                    fontSize={nameFontSize}
                    fontWeight="500"
                    fontFamily="-apple-system, BlinkMacSystemFont, sans-serif"
                    className="select-none"
                  >
                    {truncatedName}
                  </text>

                  <text
                    x="0"
                    y={verticalOffset + 2}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={color.sizeColor}
                    fontSize={sizeFontSize}
                    fontWeight="600"
                    fontFamily="-apple-system, BlinkMacSystemFont, sans-serif"
                    className="select-none"
                  >
                    {formattedSize}
                  </text>
                </g>
              ) : r >= 20 ? (
                <g className="pointer-events-none">
                  <text
                    x="0"
                    y={-Math.min(r * 0.2, 6)}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={color.textColor}
                    fontSize={nameFontSize}
                    fontWeight="500"
                    fontFamily="-apple-system, BlinkMacSystemFont, sans-serif"
                    className="select-none"
                  >
                    {truncatedName}
                  </text>

                  <text
                    x="0"
                    y={Math.min(r * 0.26, 8)}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={color.sizeColor}
                    fontSize={sizeFontSize}
                    fontWeight="600"
                    fontFamily="-apple-system, BlinkMacSystemFont, sans-serif"
                    className="select-none"
                  >
                    {formattedSize}
                  </text>
                </g>
              ) : r >= 13 ? (
                <g className="pointer-events-none">
                  <text
                    x="0"
                    y={0}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={color.textColor}
                    fontSize={nameFontSize}
                    fontWeight="500"
                    fontFamily="-apple-system, BlinkMacSystemFont, sans-serif"
                    className="select-none"
                  >
                    {truncatedName}
                  </text>
                </g>
              ) : null}
            </g>
          );
        })}
      </svg>

      {/* macOS Popover Tooltip */}
      {hoveredNode && (
        <div
          ref={tooltipRef}
          className="absolute left-0 top-0 z-30 pointer-events-none will-change-transform px-3 py-2 rounded-[9px] border border-sky-200/[0.14] bg-[#131b2c]/95 backdrop-blur-md text-slate-100 shadow-[0_12px_32px_rgba(2,6,18,0.65)] min-w-[190px] max-w-[240px]"
        >
          <div className="flex items-center justify-between gap-2 mb-0.5">
            <div className="flex items-center gap-1.5">
              <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[#64b5ff]">
                {hoveredNode.is_dir ? "Folder" : hoveredNode.file_type}
              </span>
              {hoveredNode.is_protected && (
                <span className="text-[9.5px] font-semibold uppercase tracking-wide px-1 py-[0.5px] rounded bg-amber-400/15 text-amber-300 border border-amber-300/25">
                  Protected
                </span>
              )}
            </div>
            <span className="text-[12px] font-semibold text-white/95 tabular-nums">
              {formatBytes(hoveredNode.size_bytes)}
            </span>
          </div>
          <div className="text-[12px] font-medium text-white/90 truncate">
            {hoveredNode.name}
          </div>
          <div className="text-[10.5px] text-white/40 font-mono truncate mt-0.5">
            {hoveredNode.path}
          </div>
        </div>
      )}
    </div>
  );
};
