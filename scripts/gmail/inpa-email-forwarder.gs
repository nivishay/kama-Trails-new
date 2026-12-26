// Google Apps Script. Lives in the business Gmail account, not on the website.
// Every few minutes it sends new INPA emails to the site's /api/inpa-email.
// Setup: docs/inpa-email-setup.md. Access to Gmail is read-only (see appsscript.json).
//
// Script properties (Project Settings), never written in this file:
//   ENDPOINT_URL   https://<site>/api/inpa-email
//   SECRET         the same value as INPA_EMAIL_SECRET on the site
//   SENDER         the exact address the INPA sends from

const RUN_EVERY_MINUTES = 5;
const LOOK_BACK_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 100;
const SENT_IDS_PROPERTY = "SENT_IDS";

/** Run once by hand: asks for permission and starts the timer. Safe to run again. */
function install() {
  readSettings();
  ScriptApp.getProjectTriggers().forEach((trigger) =>
    ScriptApp.deleteTrigger(trigger),
  );
  ScriptApp.newTrigger("forwardInpaEmails")
    .timeBased()
    .everyMinutes(RUN_EVERY_MINUTES)
    .create();
  forwardInpaEmails();
}

function forwardInpaEmails() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    forwardNewEmails(readSettings());
  } finally {
    lock.releaseLock();
  }
}

function readSettings() {
  const properties = PropertiesService.getScriptProperties();
  const settings = {
    endpointUrl: properties.getProperty("ENDPOINT_URL"),
    secret: properties.getProperty("SECRET"),
    sender: (properties.getProperty("SENDER") || "").trim().toLowerCase(),
  };
  if (!settings.endpointUrl || !settings.secret || !settings.sender) {
    throw new Error("Set ENDPOINT_URL, SECRET and SENDER in the script properties.");
  }
  if (!settings.endpointUrl.startsWith("https://")) {
    throw new Error("ENDPOINT_URL must start with https://");
  }
  return settings;
}

function forwardNewEmails(settings) {
  const sentIds = readSentIds();
  const failures = [];
  // Oldest first, so a request reaches the site before its approval.
  findEmailIds(settings.sender).reverse().forEach((id) => {
    if (sentIds[id]) return;
    const status = sendEmail(settings, Gmail.Users.Messages.get("me", id));
    if (status === 200) sentIds[id] = Date.now();
    else failures.push(status);
  });
  saveSentIds(sentIds);
  // A failed run makes Google email the account owner; unsent emails are retried next time.
  if (failures.length > 0) {
    throw new Error(`The site refused ${failures.length} email(s): ${failures.join(", ")}`);
  }
}

/** Newest first, as Gmail lists them. */
function findEmailIds(sender) {
  const ids = [];
  let pageToken;
  do {
    const page = Gmail.Users.Messages.list("me", {
      q: `from:${sender} newer_than:${LOOK_BACK_DAYS}d`,
      maxResults: PAGE_SIZE,
      ...(pageToken ? { pageToken } : {}),
    });
    ids.push(...(page.messages || []).map((message) => message.id));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return ids;
}

function sendEmail(settings, message) {
  const headers = message.payload.headers;
  const content = findContent(message.payload);
  const response = UrlFetchApp.fetch(settings.endpointUrl, {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: `Bearer ${settings.secret}` },
    payload: JSON.stringify({
      id: message.id,
      from: headerValue(headers, "From"),
      receivedAt: new Date(Number(message.internalDate)).toISOString(),
      senderVerified: isSenderVerified(headers, settings.sender),
      body: content.text,
      isHtml: content.isHtml,
    }),
    // Never carry the secret to another address.
    followRedirects: false,
    muteHttpExceptions: true,
  });
  return response.getResponseCode();
}

function headerValue(headers, name) {
  const header = headers.find(
    (candidate) => candidate.name.toLowerCase() === name.toLowerCase(),
  );
  return header ? header.value : "";
}

/** Gmail's own verdict is the topmost header; lower ones could be written by the sender. */
function isSenderVerified(headers, sender) {
  const verdict = headerValue(headers, "Authentication-Results").toLowerCase();
  if (!verdict.startsWith("mx.google.com")) return false;
  if (/\bdmarc=pass\b/.test(verdict)) return true;
  const domain = sender.split("@")[1];
  return verdict
    .split(";")
    .some(
      (result) =>
        /\bdkim=pass\b/.test(result) &&
        result.split(/\s+/).includes(`header.i=@${domain}`),
    );
}

function findContent(payload) {
  const plain = findPart(payload, "text/plain");
  if (plain) return { text: plain, isHtml: false };
  return { text: findPart(payload, "text/html") || "", isHtml: true };
}

function findPart(part, mimeType) {
  if (part.mimeType === mimeType && part.body && part.body.data) {
    const text = decodeBody(part.body.data);
    if (text.trim()) return text;
  }
  for (const child of part.parts || []) {
    const text = findPart(child, mimeType);
    if (text) return text;
  }
  return null;
}

/** The Gmail service returns bytes; its REST API documents base64. Accept both. */
function decodeBody(data) {
  const bytes =
    typeof data === "string" ? Utilities.base64DecodeWebSafe(data) : data;
  return Utilities.newBlob(bytes).getDataAsString("UTF-8");
}

function readSentIds() {
  const stored = PropertiesService.getScriptProperties().getProperty(SENT_IDS_PROPERTY);
  return stored ? JSON.parse(stored) : {};
}

/** Ids older than the search window can never come up again, so they are dropped. */
function saveSentIds(sentIds) {
  const oldest = Date.now() - 2 * LOOK_BACK_DAYS * DAY_MS;
  const recent = Object.fromEntries(
    Object.entries(sentIds).filter(([, sentAt]) => sentAt > oldest),
  );
  PropertiesService.getScriptProperties().setProperty(
    SENT_IDS_PROPERTY,
    JSON.stringify(recent),
  );
}
