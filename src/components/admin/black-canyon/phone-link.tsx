import { displayIlPhone } from "@/lib/admin/black-canyon/phones";

/** Tap-to-call: the obvious thing to do with a customer's number in the field. */
export function PhoneLink({ phone }: { phone: string }) {
  return (
    <a
      href={`tel:${phone}`}
      dir="ltr"
      className="whitespace-nowrap text-primary hover:underline"
    >
      {displayIlPhone(phone)}
    </a>
  );
}
