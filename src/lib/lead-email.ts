/**
 * MarketBetter lead emails. One file, no dependencies.
 *
 * Copy it into a landing page project unchanged: everything that differs
 * between clients goes in the config passed to createLeadHandler, or in the
 * environment variables. The questions travel with each request as text, so
 * the email never needs to know a project's questions in advance.
 *
 * Runs on the server only. It reads RESEND_API_KEY.
 */

export type LeadEmailConfig = {
  /** The client's name, as they write it. */
  client: string;
  /** What the visitor filled in, e.g. "AI Readiness Roadmap". */
  funnel: string;
  /** Extra origins allowed to post here. The page's own domain always is. */
  allowedOrigins?: string[];
};

export type LeadRequest = {
  /** "start": contact details only. "complete": the answers are in. */
  event: "start" | "complete";
  lead: { name: string; email: string; phone: string; company: string };
  answers: { question: string; answer: string }[];
  result: {
    title: string;
    summary: string;
    sections: { title: string; items: string[] }[];
  } | null;
  /** Any label and value worth showing, e.g. { Campaign: "spring" }. */
  source: Record<string, string>;
};

// MarketBetter brand, from marketbetter.io.
const LOGO_URL = "https://marketbetter.io/mb-logo.png"; // 1247x717, black on transparent
const SITE_URL = "https://marketbetter.io";
const DEFAULT_FROM = "MarketBetter Leads <leads@marketbetter.io>";
const INK = "#161519";
const SOFT = "#605e68";
const ACCENT = "#432ead";
const HOT = "#ff4124";
const RULE = "#e2ddcf";
const PAPER = "#efeadc";

/* ---------- Reading the request ---------- */

const MAX_BODY = 100_000;
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

function text(value: unknown, max: number): string {
  if (typeof value !== "string" && typeof value !== "number") return "";
  return String(value).trim().slice(0, max);
}

/** For names and labels: these can end up in the subject, so no line breaks. */
function line(value: unknown, max: number): string {
  return text(value, max).replace(/\s+/g, " ");
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function array(value: unknown, max: number): unknown[] {
  return Array.isArray(value) ? value.slice(0, max) : [];
}

/** Returns a clean request, or null when there is no usable email address. */
export function parseLeadRequest(input: unknown): LeadRequest | null {
  const body = object(input);
  const lead = object(body.lead);
  const email = line(lead.email, 200);
  if (!EMAIL.test(email)) return null;

  const result = object(body.result);
  const cleanResult = {
    title: line(result.title, 300),
    summary: text(result.summary, 3000),
    sections: array(result.sections, 12)
      .map((item) => {
        const section = object(item);
        return {
          title: line(section.title, 200),
          items: array(section.items, 30).map((i) => text(i, 1000)).filter(Boolean),
        };
      })
      .filter((section) => section.items.length > 0),
  };

  return {
    event: body.event === "start" ? "start" : "complete",
    lead: {
      name: line(lead.name, 200),
      email,
      phone: line(lead.phone, 60),
      company: line(lead.company, 200),
    },
    answers: array(body.answers, 100)
      .map((item) => {
        const { question, answer } = object(item);
        return {
          question: line(question, 500),
          answer: Array.isArray(answer)
            ? answer.slice(0, 50).map((a) => text(a, 500)).filter(Boolean).join(", ")
            : text(answer, 5000),
        };
      })
      .filter((item) => item.question && item.answer),
    result:
      cleanResult.title || cleanResult.summary || cleanResult.sections.length
        ? cleanResult
        : null,
    source: Object.fromEntries(
      Object.entries(object(body.source))
        .slice(0, 20)
        .map(([key, value]) => [line(key, 60), line(value, 500)])
        .filter(([key, value]) => key && value)
    ),
  };
}

/* ---------- The email ---------- */

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Escaped, with the line breaks someone typed kept. */
function multiline(value: string): string {
  return esc(value).replace(/\r?\n/g, "<br>");
}

function rows(pairs: [string, string][]): string {
  const filled = pairs.filter(([, value]) => value);
  if (!filled.length) return "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border-top:1px solid ${RULE}">${filled
    .map(
      ([label, value]) => `<tr>
  <td style="padding:8px 12px 8px 0;vertical-align:top;width:38%;font-size:13px;color:${SOFT};word-break:break-word">${esc(label)}</td>
  <td style="padding:8px 0;vertical-align:top;font-size:14px;color:${INK};word-break:break-word;overflow-wrap:anywhere">${multiline(value)}</td>
</tr>`
    )
    .join("")}</table>`;
}

function section(title: string, body: string): string {
  if (!body) return "";
  return `<tr><td style="padding:24px 28px 0">
  <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${ACCENT}">${esc(title)}</p>
  ${body}
</td></tr>`;
}

function resultHtml(result: LeadRequest["result"]): string {
  if (!result) return "";
  const title = result.title
    ? `<p style="margin:0 0 10px;font-size:20px;line-height:1.3;font-weight:700;color:${ACCENT}">${esc(result.title)}</p>`
    : "";
  const summary = result.summary
    ? `<p style="margin:0 0 14px;font-size:14px;line-height:1.55;color:${SOFT}">${multiline(result.summary)}</p>`
    : "";
  const sections = result.sections
    .map(
      (s) =>
        `<p style="margin:12px 0 4px;font-size:13px;font-weight:600;color:${INK}">${esc(s.title)}</p><ul style="margin:0;padding-left:18px;font-size:14px;line-height:1.55;color:${INK}">${s.items
          .map((item) => `<li style="margin:0 0 6px">${multiline(item)}</li>`)
          .join("")}</ul>`
    )
    .join("");
  return title + summary + sections;
}

function contactRows(request: LeadRequest): [string, string][] {
  const { lead, source } = request;
  return [
    ["Name", lead.name],
    ["Email", lead.email],
    ["Phone", lead.phone],
    ["Company", lead.company],
    ...Object.entries(source),
  ];
}

function introText(config: LeadEmailConfig, request: LeadRequest): string {
  const who = request.lead.name || request.lead.email;
  if (request.event === "start") {
    return `${who} just entered their details on ${config.client}'s ${config.funnel}. You will get a second email with their answers if they finish it.`;
  }
  return request.answers.length
    ? `${who} completed ${config.client}'s ${config.funnel}. Their answers are below.`
    : `${who} completed ${config.client}'s ${config.funnel}.`;
}

export function leadEmailSubject(config: LeadEmailConfig, request: LeadRequest): string {
  const who = request.lead.name || request.lead.email;
  return request.event === "start"
    ? `New lead: ${who} started the ${config.funnel}`
    : `${config.funnel} completed: ${who}`;
}

export function leadEmailHtml(config: LeadEmailConfig, request: LeadRequest): string {
  const { lead, event, answers, result } = request;
  // Percent-encode the address so it cannot add mailto headers of its own.
  const mailto = encodeURIComponent(lead.email).replace(/%40/g, "@");

  // Tables and inline styles, because Gmail and Outlook ignore the rest.
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(leadEmailSubject(config, request))}</title></head>
<body style="margin:0;padding:0;background:${PAPER};font-family:Poppins,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER}">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#ffffff;border-radius:14px;overflow:hidden">
  <tr><td style="padding:24px 28px 18px;border-bottom:4px solid ${HOT}">
    <a href="${SITE_URL}" style="text-decoration:none"><img src="${LOGO_URL}" width="92" height="53" alt="MarketBetter" style="display:block;border:0;width:92px;height:auto"></a>
    <p style="margin:18px 0 0;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${ACCENT}">${esc(config.client)} · ${esc(config.funnel)}</p>
    <p style="margin:4px 0 0;font-size:24px;line-height:1.25;font-weight:700;color:${INK}">${event === "start" ? "New lead" : "Lead completed"}</p>
  </td></tr>
  <tr><td style="padding:22px 28px 0;font-size:15px;line-height:1.55;color:${INK};word-break:break-word">${esc(introText(config, request))}</td></tr>
  <tr><td style="padding:24px 28px 0">
  <a href="mailto:${mailto}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:${ACCENT};color:#ffffff;font-size:14px;font-weight:600;text-decoration:none">Reply to ${esc(lead.name || "the lead")}</a>
</td></tr>
  ${section("Contact", rows(contactRows(request)))}
  ${section("Their result", resultHtml(result))}
  ${section("Their answers", rows(answers.map((a) => [a.question, a.answer])))}
  <tr><td style="padding:28px 28px 24px;font-size:12px;line-height:1.5;color:${SOFT}">Reply to this email to write to the lead directly.</td></tr>
  <tr><td style="padding:16px 28px;background:${INK};font-size:12px;line-height:1.5;color:${PAPER}">Lead delivered by <a href="${SITE_URL}" style="color:#ffffff;font-weight:700;text-decoration:none">MarketBetter</a> from ${esc(config.client)}'s ${esc(config.funnel)}.</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

export function leadEmailText(config: LeadEmailConfig, request: LeadRequest): string {
  const { answers, result } = request;
  const lines = [introText(config, request), ""];
  for (const [label, value] of contactRows(request)) if (value) lines.push(`${label}: ${value}`);
  if (result) {
    lines.push("", "RESULT");
    if (result.title) lines.push(result.title);
    if (result.summary) lines.push(result.summary);
    for (const s of result.sections) lines.push("", s.title, ...s.items.map((i) => `- ${i}`));
  }
  if (answers.length) {
    lines.push("", "ANSWERS");
    for (const a of answers) lines.push(a.question, `  ${a.answer}`);
  }
  return lines.join("\n");
}

/* ---------- Sending ---------- */

function recipients(value: string | undefined): string[] {
  return (value || "").split(",").map((r) => r.trim()).filter(Boolean);
}

/**
 * Sends one email through Resend. Returns "sent", or a short reason it did not
 * go out (never a secret value). Never throws.
 */
export async function sendLeadEmail(
  config: LeadEmailConfig,
  request: LeadRequest
): Promise<string> {
  const apiKey = (process.env.RESEND_API_KEY || "").trim();
  const to = recipients(process.env.LEAD_EMAIL_TO);
  const cc = recipients(process.env.LEAD_EMAIL_CC);

  // No default recipient on purpose: nobody gets a lead until someone sets one.
  if (!apiKey) return "missing RESEND_API_KEY";
  if (!to.length) return "missing LEAD_EMAIL_TO";

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.LEAD_EMAIL_FROM || DEFAULT_FROM,
        to,
        ...(cc.length ? { cc } : {}),
        reply_to: request.lead.email,
        subject: leadEmailSubject(config, request),
        html: leadEmailHtml(config, request),
        text: leadEmailText(config, request),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) return "sent";
    console.error("[lead] Resend rejected the email", response.status, await response.text());
    return `resend ${response.status}`;
  } catch (error) {
    console.error("[lead] email failed", error);
    return "error";
  }
}

/* ---------- The endpoint ---------- */

/** Browsers send Origin on a POST. Scripts do not, and those are let through. */
function originAllowed(request: Request, config: LeadEmailConfig): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  if (config.allowedOrigins?.includes(origin)) return true;
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  try {
    return new URL(origin).host === (host || new URL(request.url).host);
  } catch {
    return false;
  }
}

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

/** Builds the POST and OPTIONS handlers for the lead endpoint. */
export function createLeadHandler(config: LeadEmailConfig) {
  const cors = (request: Request): Record<string, string> => {
    const origin = request.headers.get("origin");
    return origin && config.allowedOrigins?.includes(origin)
      ? {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Allow-Methods": "POST",
          Vary: "Origin",
        }
      : {};
  };

  async function POST(request: Request): Promise<Response> {
    const headers = cors(request);
    if (!originAllowed(request, config)) return json({ error: "Not allowed." }, 403, headers);

    let body: unknown;
    try {
      const raw = await request.text();
      if (raw.length > MAX_BODY) return json({ error: "Too large." }, 413, headers);
      body = JSON.parse(raw);
    } catch {
      return json({ error: "That request did not look right." }, 400, headers);
    }

    // Honeypot: a hidden field people never see. Bots that fill it get a normal
    // looking answer and no email is sent.
    if (text(object(body).website, 200)) return json({ ok: true }, 200, headers);

    const lead = parseLeadRequest(body);
    if (!lead) return json({ error: "A valid email address is needed." }, 400, headers);

    const emailStatus = await sendLeadEmail(config, lead);
    // The server log is the only other copy of a lead whose email failed.
    if (emailStatus !== "sent") console.error("[lead] NOT EMAILED:", emailStatus, JSON.stringify(lead));

    // Always ok for the visitor. emailStatus is there to diagnose a deployment.
    return json({ ok: true, emailed: emailStatus === "sent", emailStatus }, 200, headers);
  }

  function OPTIONS(request: Request): Response {
    return new Response(null, { status: 204, headers: cors(request) });
  }

  return { POST, OPTIONS };
}
