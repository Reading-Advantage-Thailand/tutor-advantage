import Image from "next/image";
import Link from "next/link";
import { BookText, Gamepad2, MessageSquareText, Play, Radio, Users } from "lucide-react";
import { Button, Notice, StatusBadge, SurfaceCard } from "@tutor-advantage/ui";
import type { ArcadeSectionModel } from "../_lib/practiceModel";

export interface ArcadeReviewSectionProps {
  arcade: ArcadeSectionModel;
}

const isDevMode = process.env.NODE_ENV === "development";

/**
 * Showcases the playable mini-games from `LIVE_LESSON_GAMES`
 * grouped by `คำศัพท์` (4) and `เรียงประโยค` (3).
 *
 * Explains honestly that games run live inside `ห้องเรียนสด` with tutor &
 * classmates — zero fake standalone URLs and zero dead buttons.
 * Dev-only preview links appear strictly when `NODE_ENV === "development"`.
 */
export function ArcadeReviewSection({ arcade }: ArcadeReviewSectionProps) {
  return (
    <section aria-labelledby="practice-arcade-title" className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2">
          <Gamepad2 className="size-5 shrink-0 text-icon-brand" aria-hidden="true" />
          <h2
            id="practice-arcade-title"
            className="font-heading text-[20px] leading-[1.35] font-bold text-fg"
          >
            เกมทบทวนในห้องเรียนสด
          </h2>
        </div>
        {arcade.liveClassId ? (
          <StatusBadge tone="danger" label="ครูกำลังสอนอยู่" dot size="sm" />
        ) : (
          <StatusBadge tone="info" label={`${arcade.totalPlayableCount} เกม`} size="sm" />
        )}
      </div>

      <Notice
        tone="info"
        icon={Radio}
        title="เล่นสดพร้อมคุณครูและเพื่อนๆ"
        description={
          arcade.liveClassName
            ? `คลาส "${arcade.liveClassName}" กำลังเปิดสอนอยู่ แตะเข้าห้องเรียนสดเพื่อเล่นเกมกับเพื่อนๆ ได้เลย`
            : `เกมทั้ง ${arcade.totalPlayableCount} เกมจะเปิดเล่นพร้อมคุณครูและเพื่อนๆ ระหว่างคาบในห้องเรียนสด`
        }
      />

      <Button
        asChild
        variant={arcade.liveClassId ? "primary" : "tonal"}
        size="md"
        fullWidth
      >
        <Link href={arcade.actionHref}>
          {arcade.liveClassId ? (
            <Play className="size-5 shrink-0" aria-hidden="true" />
          ) : (
            <Users className="size-5 shrink-0" aria-hidden="true" />
          )}
          <span>{arcade.actionLabel}</span>
        </Link>
      </Button>

      {arcade.groups.map((group) => {
        const GroupIcon = group.category === "vocabulary" ? BookText : MessageSquareText;
        return (
          <div key={group.category} className="mt-1 flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between gap-2 px-0.5">
              <h3 className="flex items-center gap-1.5 font-heading text-[16px] leading-[1.4] font-bold text-fg">
                <GroupIcon className="size-4 shrink-0 text-fg-muted" aria-hidden="true" />
                <span>{group.title}</span>
              </h3>
              <span className="font-sans text-[12px] font-medium text-fg-subtle tabular-nums">
                {group.games.length} เกม
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {group.games.map((game) => (
                <SurfaceCard
                  key={game.id}
                  as="article"
                  padding="none"
                  className="flex min-w-0 flex-col overflow-hidden"
                >
                  <div className="relative aspect-[16/10] w-full shrink-0 overflow-hidden bg-surface-muted">
                    <Image
                      src={game.cover}
                      alt={`ภาพปกเกม ${game.title}`}
                      fill
                      sizes="(max-width: 640px) 45vw, 340px"
                      className="object-cover"
                    />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col p-3">
                    <h4
                      lang="en"
                      className="font-heading text-[14px] leading-[1.35] font-bold text-fg break-words"
                    >
                      {game.title}
                    </h4>
                    <p className="mt-1 font-sans text-[12px] leading-[1.6] text-fg-muted line-clamp-3">
                      {game.description}
                    </p>
                    {isDevMode ? (
                      <Link
                        href={`/dev/arcade-preview?game=${encodeURIComponent(game.id)}&category=${encodeURIComponent(game.category)}`}
                        className="mt-auto inline-flex min-h-11 items-center gap-1 pt-2 font-sans text-[12px] font-semibold text-brand-fg hover:underline focus-visible:outline-3 focus-visible:outline-focus-ring"
                      >
                        <Play className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>ทดลอง (Dev)</span>
                      </Link>
                    ) : null}
                  </div>
                </SurfaceCard>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}
