import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "העמוד לא נמצא",
  // A 404 must never be indexed as real content.
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-24 text-center">
      <p className="text-6xl font-bold text-primary">404</p>
      <h1 className="mt-6 text-2xl font-semibold text-ink">
        העמוד שחיפשתם לא נמצא
      </h1>
      <p className="mt-3 text-ink/70">
        ייתכן שהקישור השתנה או שהעמוד הוסר. אפשר לחזור לדף הבית או לעיין בטיולים
        שלנו.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Button asChild>
          <Link href="/">חזרה לדף הבית</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/trails">לכל הטיולים</Link>
        </Button>
      </div>
    </div>
  );
}
