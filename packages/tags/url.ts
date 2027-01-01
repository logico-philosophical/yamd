export type UrlTarget = "link" | "image";

export type NormalizedUrlResult =
  | { readonly type: "ok"; readonly url: string; readonly isExternal: boolean }
  | { readonly type: "error"; readonly error: string };

// eslint-disable-next-line no-control-regex -- intentionally rejecting ASCII control chars per OWASP
const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F]/;
const EXPLICIT_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const BARE_DOMAIN_RE = /^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+(?::[0-9]{1,5})?(?:[/?#].*)?$/;

export function normalizeUrl(raw: string, target: UrlTarget): NormalizedUrlResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { type: "error", error: "Empty URL" };
  }

  if (CONTROL_CHAR_RE.test(trimmed) || /\s/.test(trimmed) || trimmed.includes("\\")) {
    return { type: "error", error: "Invalid characters in URL" };
  }

  // Same-document fragment (links only)
  if (trimmed.startsWith("#")) {
    if (target === "image") {
      return { type: "error", error: "Fragment URL not allowed for image" };
    }
    return { type: "ok", url: trimmed, isExternal: false };
  }

  // Reject protocol-relative URLs (//evil.com)
  if (trimmed.startsWith("//")) {
    return { type: "error", error: "Protocol-relative URLs are not allowed" };
  }

  // Safe relative paths
  if (trimmed.startsWith("/") || trimmed.startsWith("./") || trimmed.startsWith("../")) {
    return { type: "ok", url: trimmed, isExternal: false };
  }

  let candidate = trimmed;
  if (!EXPLICIT_SCHEME_RE.test(trimmed)) {
    if (!BARE_DOMAIN_RE.test(trimmed)) {
      return { type: "error", error: "Invalid URL" };
    }
    candidate = `https://${trimmed}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { type: "error", error: "Malformed URL" };
  }

  if (parsed.username !== "" || parsed.password !== "") {
    return { type: "error", error: "Credentials in URL are not allowed" };
  }

  if (parsed.protocol === "https:" || parsed.protocol === "http:") {
    if (!parsed.hostname) {
      return { type: "error", error: "Missing hostname in URL" };
    }
    return { type: "ok", url: parsed.href, isExternal: true };
  }

  if (target === "link" && parsed.protocol === "mailto:") {
    const address = parsed.pathname.trim();
    if (!address || !address.includes("@")) {
      return { type: "error", error: "Invalid mailto URL" };
    }
    return { type: "ok", url: parsed.href, isExternal: false };
  }

  return { type: "error", error: `Disallowed URL scheme "${parsed.protocol}"` };
}
