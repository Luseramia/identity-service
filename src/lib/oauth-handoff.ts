export type OAuthHandoff = {
  responseType: "code";
  clientId: string;
  redirectUri: string;
  scope: string;
  resource: string;
  codeChallenge: string;
  codeChallengeMethod: "S256";
  state?: string;
  nonce?: string;
};

const handoffStorageKey = "identity-portal:oauth-handoff";

export function readOAuthHandoff(): OAuthHandoff | null {
  if (window.location.pathname !== "/oauth/callback") {
    const params = new URLSearchParams(window.location.search);
    const responseType = params.get("response_type");
    const clientId = params.get("client_id");
    const redirectUri = params.get("redirect_uri");
    const codeChallenge = params.get("code_challenge");
    const codeChallengeMethod = params.get("code_challenge_method");
    if (
      responseType === "code" &&
      clientId &&
      redirectUri &&
      codeChallenge &&
      codeChallengeMethod === "S256"
    ) {
      const handoff: OAuthHandoff = {
        responseType: "code",
        clientId,
        redirectUri,
        scope: params.get("scope") || "openid",
        resource: params.get("resource") || "",
        codeChallenge,
        codeChallengeMethod: "S256",
        state: params.get("state") || undefined,
        nonce: params.get("nonce") || undefined,
      };
      try {
        sessionStorage.setItem(handoffStorageKey, JSON.stringify(handoff));
      } catch {
        // Session storage may be unavailable in restricted contexts.
      }
      return handoff;
    }
  }

  try {
    const raw = sessionStorage.getItem(handoffStorageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OAuthHandoff>;
    if (
      parsed.responseType === "code" &&
      typeof parsed.clientId === "string" &&
      typeof parsed.redirectUri === "string" &&
      typeof parsed.codeChallenge === "string" &&
      parsed.codeChallengeMethod === "S256"
    ) {
      return {
        responseType: "code",
        clientId: parsed.clientId,
        redirectUri: parsed.redirectUri,
        scope: typeof parsed.scope === "string" ? parsed.scope : "openid",
        resource: typeof parsed.resource === "string" ? parsed.resource : "",
        codeChallenge: parsed.codeChallenge,
        codeChallengeMethod: "S256",
        state: typeof parsed.state === "string" ? parsed.state : undefined,
        nonce: typeof parsed.nonce === "string" ? parsed.nonce : undefined,
      };
    }
  } catch {
    // Ignore malformed stored handoff data.
  }
  return null;
}

export function clearOAuthHandoff() {
  try {
    sessionStorage.removeItem(handoffStorageKey);
  } catch {
    // Ignore storage errors.
  }
}

export function buildAuthorizeRedirectUrl(
  apiBaseUrl: string,
  handoff: OAuthHandoff,
  approvedScope: string,
) {
  const params = new URLSearchParams({
    response_type: handoff.responseType,
    client_id: handoff.clientId,
    redirect_uri: handoff.redirectUri,
    scope: approvedScope.trim() || handoff.scope,
    code_challenge: handoff.codeChallenge,
    code_challenge_method: handoff.codeChallengeMethod,
  });
  if (handoff.resource) params.set("resource", handoff.resource);
  if (handoff.state) params.set("state", handoff.state);
  if (handoff.nonce) params.set("nonce", handoff.nonce);
  return `${apiBaseUrl}/oauth/authorize?${params.toString()}`;
}
