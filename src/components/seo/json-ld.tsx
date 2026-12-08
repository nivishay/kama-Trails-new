/**
 * Renders one or more schema.org objects as a JSON-LD <script>. Server component —
 * no client JS. `<` is escaped so page data can never break out of the script tag.
 */
export function JsonLd({ data }: { data: object | object[] }) {
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: json }}
    />
  );
}
