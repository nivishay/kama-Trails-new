import { Mail } from "lucide-react";
import { CONTACT } from "@/lib/site";
import { FacebookIcon, InstagramIcon, WhatsappIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

const ICON_CLASS = "size-4";

// Each mark carries its real brand colour (Stav's request #11) — the logos read
// as the familiar coloured icons on both the light header and the dark footer,
// rather than inheriting the surrounding monochrome text colour.
const LINKS = [
  {
    label: "וואטסאפ",
    href: CONTACT.whatsapp,
    Icon: WhatsappIcon,
    color: "text-[#25D366]",
  },
  {
    label: "פייסבוק",
    href: CONTACT.facebook,
    Icon: FacebookIcon,
    color: "text-[#1877F2]",
  },
  {
    label: "אינסטגרם",
    href: CONTACT.instagram,
    Icon: InstagramIcon,
    color: "text-[#E4405F]",
  },
  {
    label: "אימייל",
    href: `mailto:${CONTACT.email}`,
    Icon: Mail,
    color: "text-primary",
  },
];

/** Row of social/contact icon links, reused in the header and footer. */
export function SocialLinks({ className }: { className?: string }) {
  return (
    <ul className={cn("flex items-center gap-3", className)}>
      {LINKS.map(({ label, href, Icon, color }) => (
        <li key={label}>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={label}
            className={cn(
              "inline-block transition-transform hover:scale-110",
              color,
            )}
          >
            <Icon className={ICON_CLASS} />
          </a>
        </li>
      ))}
    </ul>
  );
}
