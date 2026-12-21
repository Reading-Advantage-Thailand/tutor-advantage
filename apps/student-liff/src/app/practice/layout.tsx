import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ฝึกฝน · Tutor Advantage",
};

export default function PracticeLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="page-shell">
      <div className="page-content">{children}</div>
    </div>
  );
}
