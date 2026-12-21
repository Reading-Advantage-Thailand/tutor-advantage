/**
 * Pure mappers turning StudentLearningHome into @tutor-advantage/ui AdventurePathMap data.
 * Relative imports only so root vitest runs cleanly without "@" alias mismatches.
 */
import type {
  AdventurePathNode,
  LearningHomeClassSummary,
  StudentLearningHome,
} from "@tutor-advantage/api-client";
import type { AdventurePathUnit, BiomeTint } from "@tutor-advantage/ui/edtech/AdventurePathMap";
import type { PathNodeData } from "@tutor-advantage/ui/edtech/PathNode";

const STORYTIME_BIOME_TINTS: readonly BiomeTint[] = ["meadow", "grove", "trail", "oak"];

export function pickStorytimeBiome(bookCode: string | null | undefined): BiomeTint {
  if (!bookCode) return "meadow";
  const lower = bookCode.toLowerCase();
  if (lower.includes("u2") || lower.includes("grove")) return "grove";
  if (lower.includes("u3") || lower.includes("trail")) return "trail";
  if (lower.includes("u4") || lower.includes("oak")) return "oak";
  return STORYTIME_BIOME_TINTS[0];
}

export function mapNodeToPathData(
  node: AdventurePathNode,
  classIsLive: boolean,
  liveArticleId?: string | null,
): PathNodeData {
  const isThisNodeLive =
    classIsLive &&
    ((liveArticleId && node.articleId === liveArticleId) ||
      (!liveArticleId && node.state === "current"));

  const starsEarned: 0 | 1 | 2 | 3 =
    node.kind === "storytime_week"
      ? (Math.min(
          3,
          (node.storytimeParts ?? []).filter((p) => p.completed).length,
        ) as 0 | 1 | 2 | 3)
      : node.state === "done"
        ? 1
        : 0;

  let kind: PathNodeData["kind"] = "lesson";
  if (isThisNodeLive) {
    kind = "live";
  } else if (node.kind === "storytime_review") {
    kind = "review";
  } else if (node.kind === "storytime_week") {
    kind = "storytime";
  }
  // Keep milestone visual nodes on the jade/brand system while the hero carries the single sunshine group.

  const metaParts: string[] = [];
  if (node.kind === "storytime_week") {
    const done = (node.storytimeParts ?? []).filter((p) => p.completed).length;
    const total = node.storytimeParts?.length || 3;
    metaParts.push(`${done}/${total} กิจกรรม`);
    if (node.taught) metaParts.push("ครูสอนแล้ว");
  } else if (node.kind === "storytime_review") {
    metaParts.push("ทบทวนสัปดาห์ 1–7");
  } else if (typeof node.minutes === "number" && node.minutes > 0) {
    metaParts.push(`${node.minutes} นาที`);
  } else if (node.isMilestone && node.state !== "done") {
    metaParts.push("จุดสำคัญ");
  }

  return {
    id: node.nodeId,
    title: node.title,
    unitLabel:
      node.kind === "storytime_week" && node.week
        ? `สัปดาห์ที่ ${node.week}`
        : node.kind === "storytime_review"
          ? "สัปดาห์ที่ 8"
          : `บทที่ ${node.order}`,
    kind,
    state: isThisNodeLive ? "live" : node.state,
    starsEarned,
    metaLabel: metaParts.join("\u00A0· ") || undefined,
    href: node.href,
  };
}

export function buildAdventureUnits(home: StudentLearningHome | null | undefined): AdventurePathUnit[] {
  if (!home || !home.primaryClass || home.adventurePath.nodes.length === 0) {
    return [];
  }
  const { primaryClass, adventurePath } = home;
  const nodes = adventurePath.nodes.map((node) =>
    mapNodeToPathData(node, primaryClass.isLive, primaryClass.liveArticleId),
  );
  const doneCount = adventurePath.completedCount;
  const totalCount = adventurePath.totalCount || nodes.length;
  const unitLabel = adventurePath.isStorytime ? "กิจกรรม" : "บท";

  return [
    {
      id: adventurePath.cycleId ?? primaryClass.classId,
      title: adventurePath.bookTitle ?? primaryClass.bookName ?? primaryClass.name,
      subtitle: `ผ่านแล้ว ${doneCount} จาก ${totalCount} ${unitLabel} (${adventurePath.percent}%)`,
      biomeTint: adventurePath.isStorytime ? pickStorytimeBiome(adventurePath.bookCode) : "jade",
      nodes,
    },
  ];
}

export function getAdventureMascotLine(home: StudentLearningHome | null | undefined): string {
  if (!home || !home.primaryClass) return "เลือกคลาสที่ชอบแล้วเริ่มกันเลย";
  const primary = home.primaryClass;
  if (primary.isLive) return "ครูกำลังสอนอยู่ เข้าเรียนเลยนะ";
  if (home.adventurePath.isStorytime) {
    const activeWeek = home.adventurePath.nodes.find((n) => n.state === "current");
    if (activeWeek?.kind === "storytime_week") {
      const remaining = (activeWeek.storytimeParts ?? []).filter((p) => !p.completed).length;
      if (remaining > 0) return `สัปดาห์นี้เหลืออีก ${remaining} กิจกรรม`;
    }
    return "ไปดูเรื่องสัปดาห์นี้กันนะ";
  }
  const currentNode = home.adventurePath.nodes.find((n) => n.state === "current");
  if (currentNode) {
    return `ไปต่อบทที่ ${currentNode.order} กันนะ`;
  }
  if (primary.nextSession && primary.nextSession !== "-") {
    return `ไปเรียน ${primary.name} ต่อกันนะ`;
  }
  return "ยังไม่มีคาบถัดไป ลองฝึกพูดกับรีดี้ไหม";
}

export function findCurrentUnlockedNode(nodes: AdventurePathNode[]): AdventurePathNode | null {
  return (
    nodes.find((n) => n.state === "current") ??
    nodes.find((n) => n.state === "available") ??
    nodes[0] ??
    null
  );
}

export function findPreviousLockedLabel(nodes: AdventurePathNode[], target: AdventurePathNode): string {
  const idx = nodes.findIndex((n) => n.nodeId === target.nodeId);
  if (idx > 0) {
    const prev = nodes[idx - 1];
    return prev.kind === "storytime_week" && prev.week
      ? `เรียนสัปดาห์ที่ ${prev.week} ให้จบก่อนนะ`
      : `เรียนบทที่ ${prev.order} ให้จบก่อนนะ`;
  }
  return "เรียนบทก่อนหน้าให้จบก่อนนะ";
}

export function buildClassChipLabel(cls: LearningHomeClassSummary): string {
  if (cls.isLive) return `${cls.name}\u00A0· สด`;
  return cls.name;
}
