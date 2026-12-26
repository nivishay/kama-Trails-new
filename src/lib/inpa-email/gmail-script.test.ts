// @vitest-environment node
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

// Runs the real Apps Script file against stand-ins for Google's services.

const SCRIPT = readFileSync("scripts/gmail/inpa-email-forwarder.gs", "utf8");
const SENDER = "noreply@inpa.example";
const PASSED = `mx.google.com; dkim=pass header.i=@inpa.example header.s=s1; spf=pass`;

function message(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    internalDate: "1818741600000",
    payload: {
      mimeType: "multipart/alternative",
      headers: [
        { name: "Authentication-Results", value: PASSED },
        { name: "From", value: `INPA <${SENDER}>` },
        { name: "Subject", value: "private subject" },
      ],
      parts: [
        {
          mimeType: "text/plain",
          body: { data: [...Buffer.from("שלום")] },
        },
      ],
      ...overrides,
    },
  };
}

function run(
  messages: ReturnType<typeof message>[],
  options: {
    status?: (id: string) => number;
    properties?: Record<string, string>;
  } = {},
) {
  const properties = new Map(
    Object.entries({
      ENDPOINT_URL: "https://site.example/api/inpa-email",
      SECRET: "s",
      SENDER,
      ...options.properties,
    }),
  );
  const fetch = vi.fn((_url: string, request: { payload: string }) => {
    const { id } = JSON.parse(request.payload);
    return { getResponseCode: () => options.status?.(id) ?? 200 };
  });
  const releaseLock = vi.fn();
  const context = createContext({
    Gmail: {
      Users: {
        Messages: {
          list: (_user: string, { pageToken }: { pageToken?: string }) => ({
            messages: messages[Number(pageToken ?? 0)]
              ? [{ id: messages[Number(pageToken ?? 0)].id }]
              : undefined,
            nextPageToken: messages[Number(pageToken ?? 0) + 1]
              ? String(Number(pageToken ?? 0) + 1)
              : undefined,
          }),
          get: (_user: string, id: string) =>
            messages.find((candidate) => candidate.id === id),
        },
      },
    },
    LockService: {
      getScriptLock: () => ({ tryLock: () => true, releaseLock }),
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (key: string) => properties.get(key) ?? null,
        setProperty: (key: string, value: string) => properties.set(key, value),
      }),
    },
    UrlFetchApp: { fetch },
    Utilities: {
      base64DecodeWebSafe: (text: string) => Buffer.from(text, "base64url"),
      newBlob: (bytes: number[]) => ({
        getDataAsString: () => Buffer.from(bytes).toString("utf8"),
      }),
    },
  });
  runInContext(SCRIPT, context);
  const forward = () => runInContext("forwardInpaEmails()", context);
  const sent = () =>
    fetch.mock.calls.map(([, request]) => JSON.parse(request.payload));
  return { forward, fetch, sent, releaseLock };
}

describe("the Gmail forwarder script", () => {
  it("sends every page of emails, oldest first, and each only once", () => {
    const script = run([message("c3"), message("b2"), message("a1")]);

    script.forward();
    script.forward();

    expect(script.sent().map(({ id }) => id)).toEqual(["a1", "b2", "c3"]);
  });

  it("sends only what the site needs, and never follows a redirect with the secret", () => {
    const script = run([message("a1")]);

    script.forward();

    expect(script.sent()).toEqual([
      {
        id: "a1",
        from: `INPA <${SENDER}>`,
        receivedAt: "2027-08-20T06:00:00.000Z",
        senderVerified: true,
        body: "שלום",
        isHtml: false,
      },
    ]);
    expect(script.fetch.mock.calls[0][1]).toMatchObject({
      followRedirects: false,
      headers: { Authorization: "Bearer s" },
    });
  });

  it("falls back to HTML, also when Google returns base64", () => {
    const html = Buffer.from("<p>שלום</p>").toString("base64url");
    const script = run([
      message("a1", {
        parts: [{ mimeType: "text/html", body: { data: html } }],
      }),
    ]);

    script.forward();

    expect(script.sent()[0]).toMatchObject({
      body: "<p>שלום</p>",
      isHtml: true,
    });
  });

  it("retries a refused email, keeps the accepted ones, and reports the failure", () => {
    let siteIsDown = true;
    const script = run([message("b2"), message("a1")], {
      status: (id) => (id === "a1" && siteIsDown ? 500 : 200),
    });

    expect(script.forward).toThrow("The site refused 1 email(s): 500");
    siteIsDown = false;
    script.forward();

    expect(script.sent().map(({ id }) => id)).toEqual(["a1", "b2", "a1"]);
    expect(script.releaseLock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["DMARC passed", "mx.google.com; dmarc=pass (p=NONE)", true],
    [
      "another domain signed",
      "mx.google.com; dkim=pass header.i=@x.example",
      false,
    ],
    [
      "a lookalike domain signed",
      "mx.google.com; dkim=pass header.i=@inpa.example.evil",
      false,
    ],
    ["everything failed", "mx.google.com; dkim=fail; dmarc=fail", false],
    ["the header is not Gmail's", "evil.example; dmarc=pass", false],
  ])("judges the sender when %s", (_case, value, verified) => {
    const headers = [
      { name: "Authentication-Results", value },
      { name: "Authentication-Results", value: PASSED },
      { name: "From", value: SENDER },
    ];
    const script = run([message("a1", { headers })]);

    script.forward();

    expect(script.sent()[0].senderVerified).toBe(verified);
  });

  it.each([
    ["a missing secret", { SECRET: "" }],
    ["an unencrypted address", { ENDPOINT_URL: "http://site.example" }],
  ])("refuses to run with %s", (_case, properties) => {
    const script = run([message("a1")], { properties });
    expect(script.forward).toThrow();
    expect(script.fetch).not.toHaveBeenCalled();
  });
});
