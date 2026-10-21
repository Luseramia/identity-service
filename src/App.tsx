import { FormEvent, useEffect, useMemo, useState } from "react";
import ApprovalLogin from "./ApprovalLogin";
import AdminConsole from "./AdminConsole";
import BearMagic from "./components/BearMagic";
import LivingBear from "./components/LivingBear";
import HugCelebration from "./components/HugCelebration";
import CosmicWorld from "./components/CosmicWorld";
import bearUrl from "./assets/pink-bear.svg";
import {
  api,
  apiBaseUrl,
  ApiError,
  type Challenge,
  type DeviceGrant,
  type EnrollmentStart,
  type ServiceStatus,
  post,
  remove,
} from "./lib/api";
import {
  createDeviceCredential,
  deleteCredential,
  listCredentials,
  saveCredential,
  signMessage,
  type DeviceCredential,
} from "./lib/credentials";

type View = "request" | "admin" | "sign-in" | "enroll" | "device" | "oauth";
type Notice = { tone: "success" | "error" | "info"; message: string } | null;

const oauthDefaults = {
  clientId: import.meta.env.VITE_OAUTH_CLIENT_ID || "x-webapp",
  redirectUri: import.meta.env.VITE_OAUTH_REDIRECT_URI || "http://localhost:5173/oauth/callback",
  resource: import.meta.env.VITE_OAUTH_RESOURCE || "urn:bun-sso:business-api",
  scope: "openid profile finance:read",
};

type OAuthPending = {
  state: string;
  verifier: string;
  clientId: string;
  redirectUri: string;
};

type OAuthTokens = {
  token_type: string;
  expires_in: number;
  scope: string;
  access_token: string;
  refresh_token?: string;
  id_token?: string;
};

const oauthStorageKey = "identity-console:oauth-pending";

function base64url(bytes: ArrayBuffer) {
  const values = new Uint8Array(bytes);
  let text = "";
  for (const value of values) text += String.fromCharCode(value);
  return btoa(text).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

async function createPkce() {
  const random = crypto.getRandomValues(new Uint8Array(48));
  const verifier = base64url(random.buffer);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: base64url(digest) };
}

function readableError(error: unknown) {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "เกิดข้อผิดพลาดที่ไม่คาดคิด";
}

function expiryText(value?: string) {
  return value
    ? new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value))
    : "";
}

export default function App() {
  const [effectsEnabled, setEffectsEnabled] = useState(() => {
    try { const saved = localStorage.getItem("bear-hugs:motion"); return saved === null ? !matchMedia("(prefers-reduced-motion: reduce)").matches : saved === "on"; }
    catch { return !matchMedia("(prefers-reduced-motion: reduce)").matches; }
  });
  const [bearShower, setBearShower] = useState(0);
  const [celebration, setCelebration] = useState(0);
  const [universe, setUniverse] = useState(effectsEnabled ? 1 : 0);
  const [cosmic, setCosmic] = useState(effectsEnabled);
  const [view, setView] = useState<View>(window.location.pathname === "/oauth/callback" ? "oauth" : "request");
  const [credentials, setCredentials] = useState<DeviceCredential[]>([]);
  const [selectedCredentialId, setSelectedCredentialId] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [sessionExpiry, setSessionExpiry] = useState<string>();
  const [isApprover, setIsApprover] = useState(false);
  const [currentUserId, setCurrentUserId] = useState("");
  const [status, setStatus] = useState<ServiceStatus>();
  const [enrollmentToken, setEnrollmentToken] = useState("");
  const [deviceLabel, setDeviceLabel] = useState("");
  const [deviceCode, setDeviceCode] = useState("");
  const [deviceGrant, setDeviceGrant] = useState<DeviceGrant>();
  const [oauth, setOauth] = useState(oauthDefaults);
  const [tokens, setTokens] = useState<OAuthTokens>();
  const authorizationCode = window.location.pathname === "/oauth/callback"
    ? new URLSearchParams(window.location.search).get("code")
    : null;
  const callbackError = window.location.pathname === "/oauth/callback"
    ? new URLSearchParams(window.location.search).get("error")
    : null;

  const selectedCredential = useMemo(
    () => credentials.find((credential) => credential.id === selectedCredentialId),
    [credentials, selectedCredentialId],
  );

  async function refreshCredentials() {
    const items = await listCredentials();
    setCredentials(items);
    setSelectedCredentialId((current) =>
      current && items.some((item) => item.id === current) ? current : (items[0]?.id || ""),
    );
  }

  async function refreshSession() {
    const session = await api<{ authenticated: boolean; approver?: boolean; expires_at?: string; user?: { id: string } }>("/auth/session");
    setSessionExpiry(session.expires_at);
    setIsApprover(session.approver ?? false);
    setCurrentUserId(session.user?.id ?? "");
  }

  useEffect(() => {
    void refreshSession().catch(() => undefined);
    void refreshCredentials().catch((error) => setNotice({ tone: "error", message: readableError(error) }));
    void api<ServiceStatus>("/health/live")
      .then(setStatus)
      .catch(() => setStatus(undefined));
  }, []);

  function toggleEffects() {
    const next = !effectsEnabled;
    setEffectsEnabled(next);
    try { localStorage.setItem("bear-hugs:motion", next ? "on" : "off"); } catch { /* Motion preferences are optional. */ }
  }

  useEffect(() => {
    if (!universe) return;
    setCosmic(true);
    const timer = setTimeout(() => setCosmic(false), 16_000);
    return () => clearTimeout(timer);
  }, [universe]);

  useEffect(() => { if (!effectsEnabled) setCosmic(false); }, [effectsEnabled]);

  function invokeUniverse() {
    setEffectsEnabled(true);
    setUniverse((n) => n + 1);
  }

  function celebrate() {
    if (!effectsEnabled) return;
    setBearShower((n) => n + 1);
    setCelebration((n) => n + 1);
  }

  async function signIn(event: FormEvent) {
    event.preventDefault();
    if (!selectedCredential) {
      setNotice({ tone: "error", message: "เลือกอุปกรณ์ที่ลงทะเบียนไว้ก่อน" });
      return;
    }
    setBusy(true);
    setNotice({ tone: "info", message: "กำลังยืนยันลายเซ็นของอุปกรณ์…" });
    try {
      const challenge = await post<Challenge>("/auth/challenges", {
        credential_id: selectedCredential.id,
      });
      const signature = await signMessage(selectedCredential, challenge.message);
      const session = await post<{ authenticated: true; expires_at: string }>("/auth/sessions", {
        challenge_id: challenge.challengeId,
        signature,
      });
      setSessionExpiry(session.expires_at);
      await refreshSession();
      setNotice({ tone: "success", message: "เข้าสู่ระบบสำเร็จ — session ถูกเก็บไว้ในคุกกี้ที่ป้องกันการเข้าถึงจาก JavaScript" });
    } catch (error) {
      setNotice({ tone: "error", message: readableError(error) });
    } finally {
      setBusy(false);
    }
  }

  async function enroll(event: FormEvent) {
    event.preventDefault();
    if (!enrollmentToken.trim()) {
      setNotice({ tone: "error", message: "กรอก enrollment token ที่ได้รับจากผู้ดูแลระบบ" });
      return;
    }
    setBusy(true);
    setNotice({ tone: "info", message: "กำลังสร้างกุญแจ P-256 ใหม่บนเบราว์เซอร์…" });
    try {
      const credential = await createDeviceCredential(deviceLabel);
      const enrollment = await post<EnrollmentStart>("/auth/enrollments/start", {
        enrollment_token: enrollmentToken.trim(),
        credential_id: credential.id,
        public_key: credential.publicKey,
        algorithm: "ES256",
      });
      const signature = await signMessage(credential, enrollment.message);
      await post<{ success: true }>("/auth/enrollments/complete", {
        enrollment_id: enrollment.enrollmentId,
        signature,
      });
      await saveCredential(credential);
      await refreshCredentials();
      setEnrollmentToken("");
      setDeviceLabel("");
      setView("sign-in");
      setNotice({ tone: "success", message: `ลงทะเบียน “${credential.label}” สำเร็จแล้ว — กุญแจส่วนตัวจะอยู่เฉพาะในเบราว์เซอร์นี้` });
    } catch (error) {
      setNotice({ tone: "error", message: readableError(error) });
    } finally {
      setBusy(false);
    }
  }

  async function lookUpDeviceGrant(event: FormEvent) {
    event.preventDefault();
    if (!deviceCode.trim()) return;
    setBusy(true);
    try {
      const grant = await api<DeviceGrant>(`/device?user_code=${encodeURIComponent(deviceCode.trim())}`, {
        headers: { accept: "application/json" },
      });
      setDeviceGrant(grant);
      setNotice({ tone: "info", message: "ตรวจสอบคำขอแล้ว เลือกอนุมัติหรือปฏิเสธได้" });
    } catch (error) {
      setDeviceGrant(undefined);
      setNotice({ tone: "error", message: readableError(error) });
    } finally {
      setBusy(false);
    }
  }

  async function decideDevice(decision: "approve" | "reject") {
    if (!deviceGrant) return;
    setBusy(true);
    try {
      await post<{ success: true }>(`/device/${decision}`, { user_code: deviceGrant.userCode });
      setNotice({ tone: "success", message: decision === "approve" ? "อนุมัติอุปกรณ์เรียบร้อยแล้ว" : "ปฏิเสธคำขอเรียบร้อยแล้ว" });
      setDeviceGrant(undefined);
      setDeviceCode("");
    } catch (error) {
      setNotice({ tone: "error", message: readableError(error) });
    } finally {
      setBusy(false);
    }
  }

  async function beginOAuth(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const pkce = await createPkce();
      const state = crypto.randomUUID();
      const pending: OAuthPending = {
        state,
        verifier: pkce.verifier,
        clientId: oauth.clientId.trim(),
        redirectUri: oauth.redirectUri.trim(),
      };
      sessionStorage.setItem(oauthStorageKey, JSON.stringify(pending));
    const params = new URLSearchParams({
      response_type: "code",
      client_id: pending.clientId,
      redirect_uri: pending.redirectUri,
      scope: oauth.scope.trim(),
      resource: oauth.resource.trim(),
      state,
      nonce: crypto.randomUUID(),
      code_challenge_method: "S256",
      code_challenge: pkce.challenge,
    });
    window.location.assign(`${apiBaseUrl}/oauth/authorize?${params.toString()}`);
    } catch (error) {
      setNotice({ tone: "error", message: readableError(error) });
      setBusy(false);
    }
  }

  async function exchangeAuthorizationCode() {
    const rawPending = sessionStorage.getItem(oauthStorageKey);
    const returnedState = new URLSearchParams(window.location.search).get("state");
    if (!authorizationCode || !rawPending) {
      setNotice({ tone: "error", message: "ไม่พบ PKCE transaction สำหรับ callback นี้" });
      return;
    }
    let pending: OAuthPending;
    try {
      pending = JSON.parse(rawPending) as OAuthPending;
    } catch {
      setNotice({ tone: "error", message: "PKCE transaction ที่บันทึกไว้ไม่ถูกต้อง" });
      return;
    }
    if (returnedState !== pending.state) {
      setNotice({ tone: "error", message: "OAuth state ไม่ตรงกัน จึงไม่แลก authorization code" });
      return;
    }
    setBusy(true);
    try {
      const result = await post<OAuthTokens>("/oauth/token", {
        grant_type: "authorization_code",
        client_id: pending.clientId,
        code: authorizationCode,
        redirect_uri: pending.redirectUri,
        code_verifier: pending.verifier,
      });
      setTokens(result);
      celebrate();
      sessionStorage.removeItem(oauthStorageKey);
      setNotice({ tone: "success", message: "แลก authorization code เป็น tokens สำเร็จแล้ว" });
    } catch (error) {
      setNotice({ tone: "error", message: readableError(error) });
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    try {
      await remove<{ success: true }>("/auth/session");
      setIsApprover(false);
      setCurrentUserId("");
      setTokens(undefined);
      setView("request");
      setSessionExpiry(undefined);
      setNotice({ tone: "success", message: "ออกจากระบบแล้ว" });
    } catch (error) {
      setNotice({ tone: "error", message: readableError(error) });
    } finally {
      setBusy(false);
    }
  }

  async function forgetCredential(id: string) {
    if (!window.confirm("ลบกุญแจเฉพาะออกจากเบราว์เซอร์นี้ใช่หรือไม่? การดำเนินการนี้ไม่เพิกถอนอุปกรณ์จากเซิร์ฟเวอร์")) return;
    await deleteCredential(id);
    await refreshCredentials();
    setNotice({ tone: "info", message: "ลบกุญแจออกจากอุปกรณ์นี้แล้ว" });
  }

  const nav: { id: View; label: string }[] = [
    { id: "request", label: "ขอเข้าใช้งาน" },
    ...(isApprover ? [{ id: "admin" as const, label: "คิวอนุมัติและสิทธิ์" }] : []),
    { id: "sign-in", label: "เข้าสู่ระบบผู้ดูแล" },
    { id: "enroll", label: "ลงทะเบียนอุปกรณ์" },
    { id: "device", label: "อนุมัติอุปกรณ์" },
    { id: "oauth", label: "ทดสอบ OAuth" },
  ];

  return (
    <div className={`bear-experience${effectsEnabled ? "" : " effects-paused"}${cosmic && effectsEnabled ? " universe-active" : ""}`}>
    <CosmicWorld enabled={effectsEnabled} cosmic={cosmic} universe={universe} />
    <BearMagic enabled={effectsEnabled} shower={bearShower} celebration={celebration} cosmic={cosmic} universe={universe} />
    <HugCelebration enabled={effectsEnabled} celebration={celebration} />
    <a className="skip-link" href="#identity-workspace">ข้ามไปยังแบบฟอร์ม</a>
    <main className="shell">
      <header className="topbar">
        <span className="jewel-rim" aria-hidden="true" />
        <span className="surface-shimmer" aria-hidden="true" />
        <a className="brand" href="/" aria-label="Bear Hugs Identity home">
          <span className="brand-mark"><img src={bearUrl} alt="" /><i aria-hidden="true">✦</i></span>
          <span className="brand-copy"><strong>bear hugs<span aria-hidden="true">♡</span></strong><small>your little identity club</small></span>
        </a>
        <div className="topbar-note"><span aria-hidden="true">✧</span> a little magic, a lot of trust</div>
        <div className="magic-controls">
          <button className="shower-button" title="โปรยฝนหมีชมพูเพิ่มอีกกอด" onClick={() => { setEffectsEnabled(true); setBearShower((n) => n + 1); }}><span aria-hidden="true">✦</span> โปรยหมี</button>
          <button className="motion-button" aria-pressed={!effectsEnabled} onClick={toggleEffects} title={effectsEnabled ? "พักแอนิเมชัน หมีตก และประกายตามเมาส์" : "เปิดแอนิเมชัน หมีตก และประกายตามเมาส์"}><span aria-hidden="true">{effectsEnabled ? "Ⅱ" : "▷"}</span> {effectsEnabled ? "พักความวิ้ง" : "เปิดความวิ้ง"}</button>
        </div>
      </header>

      <section className="hero">
        <div className="hero-content">
        <p className="eyebrow"><span aria-hidden="true">♡</span> A SOFT LITTLE PLACE TO BELONG</p>
        <h1>ขอกอดหนึ่งที<br /><em>แล้วค่อยเข้าใช้งาน</em><span className="title-spark" aria-hidden="true">✧</span></h1>
        <p className="hero-copy">พื้นที่เล็ก ๆ ที่เก็บความไว้ใจไว้ให้คุณ<br />บอกชื่อกับน้องหมี แล้วให้เราดูแลการเข้าใช้งานต่อเอง <span aria-hidden="true">♡</span></p>
        {sessionExpiry ? (
          <div className="session-pill"><span className="dot online" /> Session ใช้งานอยู่ · หมดอายุ {expiryText(sessionExpiry)} <button onClick={() => void logout()} disabled={busy}>ออกจากระบบ</button></div>
        ) : (
          <div className="session-pill muted"><span aria-hidden="true">✦</span> ความปลอดภัยจริงจัง ในโลกที่นุ่มนิ่ม</div>
        )}
        <button className="cosmic-switch" onClick={invokeUniverse} title="เรียกโชว์แสง ฝนหมี และพลุหัวใจ 16 วินาที โดยไม่เปลี่ยนสถานะการเข้าใช้งาน"><span aria-hidden="true">✺</span> วิ้งทะลุจักรวาล <b aria-hidden="true">{cosmic ? "MAX" : "GO"}</b><i key={universe} className={cosmic ? "cosmic-timer running" : "cosmic-timer"} aria-hidden="true" /></button>
        </div>
        <div className="bear-garden" aria-hidden="true">
          <div className="garden-halo" /><div className="garden-orbit orbit-one" /><div className="garden-orbit orbit-two" />
          <div className="bear-magic-circle"><i /><i /><i />{Array.from({ length: 12 }, (_, i) => <span key={i} style={{ rotate: `${i * 30}deg` }}>{i % 3 === 0 ? "♡" : "✧"}</span>)}</div>
          <div className="garden-cloud cloud-back" /><div className="garden-cloud cloud-front" />
          <div className="hero-bear"><LivingBear /><span className="bear-heart">♡</span></div>
          <div className="mascot-stardust">{Array.from({ length: 8 }, (_, i) => <span key={i} style={{ animationDelay: `${i * -.9}s`, rotate: `${i * 45}deg` }}>✦</span>)}</div>
          <span className="floating-sticker sticker-hug">100% fluffy <i>♡</i></span>
          <span className="floating-sticker sticker-trust"><span>✧</span> made of trust</span>
          <span className="garden-spark spark-one">✦</span><span className="garden-spark spark-two">✧</span><span className="garden-spark spark-three">✦</span>
          <span className="garden-heart heart-one">♡</span><span className="garden-heart heart-two">♥</span>
          <span className="garden-caption">a hug before you log in.</span>
        </div>
      </section>

      <section className="workspace" id="identity-workspace" tabIndex={-1}>
        <span className="jewel-rim" aria-hidden="true" />
        <span className="surface-shimmer" aria-hidden="true" />
        <div className="workspace-ribbon"><span><i aria-hidden="true">✧</i> THE BEAR HUGS CLUB</span><div className="connection"><span className={status ? "dot online" : "dot"} />{status ? "ระบบพร้อมต้อนรับคุณ" : "กำลังรอการเชื่อมต่อ"}</div></div>
        <nav className="tabs" aria-label="Identity tasks">
          {nav.map((item, index) => <button className={view === item.id ? "active" : ""} aria-current={view === item.id ? "page" : undefined} onClick={() => { setView(item.id); setNotice(null); }} key={item.id}><span className="tab-symbol" aria-hidden="true">{["♡", "✧", "✿", "◇", "✦", "☁"][index % 6]}</span>{item.label}</button>)}
        </nav>

        {notice && <div className={`notice ${notice.tone}`} role="status">{notice.message}</div>}

        <div hidden={view !== "request"}>
          <ApprovalLogin credentials={credentials} onKeysChanged={refreshCredentials} onApproved={(result) => {
            setTokens(result); setSessionExpiry(result.expires_at); void refreshSession();
            celebrate();
            setNotice({ tone: "success", message: `ได้รับอนุมัติแล้ว · สิทธิ์: ${result.scope}` });
          }} />
          {tokens && <div className="notice success" role="status">เข้าสู่ระบบแล้ว · สิทธิ์ {tokens.scope} · access token มีอายุ {tokens.expires_in} วินาที</div>}
        </div>
        {view === "admin" && isApprover && <AdminConsole currentUserId={currentUserId} onApprove={celebrate} />}

        {view === "sign-in" && (
          <div className="content-grid">
            <section className="panel primary-panel">
              <p className="panel-kicker">01 / DEVICE SIGNATURE</p>
              <h2>เข้าสู่ระบบ</h2>
              <p className="subtle">เลือกกุญแจที่ลงทะเบียนไว้ ระบบจะส่ง challenge แล้วให้เบราว์เซอร์เซ็นข้อความก่อนสร้าง session</p>
              <form onSubmit={signIn} className="form-stack">
                <label>อุปกรณ์
                  <select value={selectedCredentialId} onChange={(event) => setSelectedCredentialId(event.target.value)} disabled={busy || credentials.length === 0}>
                    {credentials.length === 0 ? <option value="">ยังไม่มีกุญแจในเบราว์เซอร์นี้</option> : credentials.map((credential) => <option value={credential.id} key={credential.id}>{credential.label} · {credential.id.slice(0, 8)}</option>)}
                  </select>
                </label>
                <button className="button primary" disabled={busy || !selectedCredential}>ยืนยันด้วยอุปกรณ์ <span>→</span></button>
              </form>
              {!credentials.length && <p className="hint">เริ่มต้นด้วย <button className="text-button" onClick={() => setView("enroll")}>ลงทะเบียนอุปกรณ์</button> โดยใช้ enrollment token จากผู้ดูแล</p>}
            </section>
            <aside className="panel key-panel">
              <p className="panel-kicker">LOCAL KEYRING</p>
              <h3>กุญแจในเบราว์เซอร์นี้</h3>
              <div className="credential-list">
                {credentials.length ? credentials.map((credential) => (
                  <div className="credential" key={credential.id}>
                    <div><b>{credential.label}</b><small>{credential.id}</small></div>
                    <button className="icon-button" aria-label={`Forget ${credential.label}`} onClick={() => void forgetCredential(credential.id)}>×</button>
                  </div>
                )) : <p className="empty">ยังไม่มี key ที่เก็บไว้</p>}
              </div>
              <p className="security-note">Private key ถูกเก็บใน IndexedDB ของ origin นี้ และไม่ถูกส่งออกไปยัง API</p>
            </aside>
          </div>
        )}

        {view === "enroll" && (
          <section className="panel form-panel">
            <p className="panel-kicker">02 / ENROLLMENT</p>
            <h2>เพิ่มอุปกรณ์ใหม่</h2>
            <p className="subtle">ระบบจะสร้าง ECDSA P-256 key pair ในเบราว์เซอร์ แล้วส่งเฉพาะ public key ไปลงทะเบียนกับ Identity Service</p>
            <form onSubmit={enroll} className="form-stack wide-form">
              <label>ชื่ออุปกรณ์
                <input value={deviceLabel} onChange={(event) => setDeviceLabel(event.target.value)} placeholder="เช่น MacBook ของ Narin" maxLength={80} autoComplete="off" />
              </label>
              <label>Enrollment token
                <input value={enrollmentToken} onChange={(event) => setEnrollmentToken(event.target.value)} placeholder="วาง token แบบใช้ครั้งเดียว" autoComplete="off" spellCheck="false" />
              </label>
              <button className="button primary" disabled={busy}>สร้างและลงทะเบียนกุญแจ <span>→</span></button>
            </form>
            <p className="security-note">อย่าลงทะเบียนใน incognito หรือเบราว์เซอร์ชั่วคราว — การล้างข้อมูลเว็บไซต์จะทำให้ private key สูญหาย</p>
          </section>
        )}

        {view === "device" && (
          <section className="panel form-panel">
            <p className="panel-kicker">03 / DEVICE FLOW</p>
            <h2>อนุมัติการเข้าสู่ระบบของอุปกรณ์</h2>
            <p className="subtle">เข้าสู่ระบบก่อน แล้วกรอก user code ที่แสดงบนอุปกรณ์หรือแอปที่กำลังขอสิทธิ์</p>
            <form onSubmit={lookUpDeviceGrant} className="inline-form">
              <label>รหัสอุปกรณ์<input value={deviceCode} onChange={(event) => setDeviceCode(event.target.value.toUpperCase())} placeholder="ABCD-1234" autoComplete="one-time-code" /></label>
              <button className="button secondary" disabled={busy || !deviceCode.trim()}>ตรวจสอบ</button>
            </form>
            {deviceGrant && <div className="grant-card">
              <div><span>CLIENT</span><b>{deviceGrant.client}</b></div>
              <div><span>RESOURCE</span><b>{deviceGrant.resource}</b></div>
              <div className="scope-row"><span>SCOPES</span>{deviceGrant.scopes.map((scope) => <i key={scope}>{scope}</i>)}</div>
              <div className="decision-row"><button className="button primary" onClick={() => void decideDevice("approve")} disabled={busy}>อนุมัติ</button><button className="button danger" onClick={() => void decideDevice("reject")} disabled={busy}>ปฏิเสธ</button></div>
            </div>}
          </section>
        )}

        {view === "oauth" && (
          <section className="panel form-panel">
            <p className="panel-kicker">04 / AUTHORIZATION CODE</p>
            <h2>เริ่ม OAuth authorization</h2>
            <p className="subtle">public client จะสร้าง PKCE verifier ใน session นี้ หลังเข้าสู่ระบบแล้ว Identity Service จะ redirect กลับพร้อม authorization code ที่สามารถแลก token ได้ที่นี่</p>
            {callbackError && <div className="callback-card error-card">OAuth กลับมาพร้อม error: <b>{callbackError}</b></div>}
            {authorizationCode && !callbackError && !tokens && <div className="callback-card"><b>ได้รับ authorization code แล้ว</b><span>ตรวจ state และใช้ PKCE verifier ที่เก็บใน session เพื่อแลก token</span><button className="button primary" onClick={() => void exchangeAuthorizationCode()} disabled={busy}>แลก token <span>→</span></button></div>}
            {tokens && <div className="callback-card success-card"><b>Authorization สำเร็จ</b><span>{tokens.token_type} · หมดอายุใน {tokens.expires_in} วินาที · scopes: {tokens.scope}</span><small>ได้รับ access token{tokens.refresh_token ? ", refresh token" : ""}{tokens.id_token ? " และ ID token" : ""} แล้ว (ไม่ได้บันทึกไว้ใน local storage)</small></div>}
            {!authorizationCode && <form onSubmit={(event) => void beginOAuth(event)} className="form-stack wide-form">
              <label>Client ID<input value={oauth.clientId} onChange={(event) => setOauth({ ...oauth, clientId: event.target.value })} /></label>
              <label>Redirect URI<input value={oauth.redirectUri} onChange={(event) => setOauth({ ...oauth, redirectUri: event.target.value })} /></label>
              <label>Scopes<input value={oauth.scope} onChange={(event) => setOauth({ ...oauth, scope: event.target.value })} /></label>
              <label>Resource<input value={oauth.resource} onChange={(event) => setOauth({ ...oauth, resource: event.target.value })} /></label>
              <button className="button primary" disabled={busy}>เปิด authorization endpoint <span>↗</span></button>
            </form>}
            <p className="security-note">PKCE verifier อยู่ใน session storage เท่านั้น และจะถูกลบทันทีเมื่อแลก authorization code สำเร็จ แอปจริงควรจัดการ token ใน boundary ที่เหมาะกับประเภทของ client</p>
          </section>
        )}
      </section>

      <footer><span className="footer-love">made with trust &amp; tiny bear hugs <span aria-hidden="true">♡</span></span><span>Identity Service <i aria-hidden="true">✦</i> a softer way to sign in</span></footer>
    </main>
    </div>
  );
}
