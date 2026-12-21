import { notFound, redirect } from "next/navigation";
import { devRoutesEnabled } from "@/lib/security";
import { RuneMatchPreview } from "./RuneMatchPreview";

/** Dev QA page: 404 in production and whenever ENABLE_DEV_ROUTES is not "true". */
export default async function RuneMatchPreviewPage({ searchParams }: {
  searchParams: Promise<{ legacy?: string }>;
}) {
  if (!devRoutesEnabled()) notFound();
  if ((await searchParams).legacy === "1") return <RuneMatchPreview />;
  redirect("/dev/arcade-preview?game=rune-match&start=practice");
}
