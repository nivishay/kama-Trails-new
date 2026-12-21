import { WhatsappIcon } from "@/components/icons";
import { ConversionLink } from "@/components/analytics/conversion-link";
import { WHATSAPP_GROUP_URL } from "@/lib/site";

/**
 * Floating "join our WhatsApp group" button, fixed to the bottom-start corner on
 * every public page (Stav's request #13). Sits above page content but below the
 * accessibility/cookie widgets' own stacking so it never traps focus.
 */
export function WhatsappFloat() {
  return (
    <ConversionLink
      event="whatsapp_click"
      href={WHATSAPP_GROUP_URL}
      target="_blank"
      rel="noopener noreferrer"
      className="fixed bottom-5 start-5 z-40 flex items-center gap-2 rounded-full bg-[#25D366] py-3 ps-4 pe-5 font-semibold text-white shadow-lg transition-transform hover:scale-105"
    >
      <WhatsappIcon className="size-6" />
      <span className="hidden sm:inline">הצטרפו לקבוצת הוואטסאפ</span>
    </ConversionLink>
  );
}
