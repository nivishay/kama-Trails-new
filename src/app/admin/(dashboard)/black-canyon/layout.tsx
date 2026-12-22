import type { ReactNode } from "react";
import { SectionTabs } from "@/components/admin/black-canyon/section-tabs";

// Section chrome for הנקיק השחור. The dashboard layout above already requires an admin; RLS on the
// bc_* tables is the real backstop.
export default function BlackCanyonLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <SectionTabs />
      {children}
    </div>
  );
}
