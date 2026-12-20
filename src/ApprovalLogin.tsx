import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError, post } from "./lib/api";
import { createDeviceCredential, saveCredential, signMessage, type DeviceCredential } from "./lib/credentials";
import bearUrl from "./assets/pink-bear.svg";
import { permissionLabel } from "./lib/permission-labels";
import type { OAuthHandoff } from "./lib/oauth-handoff";

export type ClientOption = { id: string; name: string; allowedScopes: string[]; allowedResources: string[] };
export type ApprovedTokens = { access_token: string; refresh_token?: string; id_token?: string; token_type: string; expires_in: number; scope: string; user_id: string; expires_at: string };
type Pending = { requestId: string; credentialId: string; pollMessage: string; expiresAt: number };
const pendingKey = "identity-console:login-approval";
const errorText = (e: unknown) => e instanceof Error ? e.message : "ไม่สามารถดำเนินการได้";

export default function ApprovalLogin({ credentials, handoff, onKeysChanged, onApproved }: {
  credentials: DeviceCredential[]; handoff?: OAuthHandoff | null; onKeysChanged: () => Promise<void>; onApproved: (tokens: ApprovedTokens) => void;
}) {
  const requestedScopes = handoff?.scope ? handoff.scope.split(/\s+/).filter(Boolean) : null;
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [clientId, setClientId] = useState<string>(handoff?.clientId || import.meta.env.VITE_OAUTH_CLIENT_ID || "x-webapp");
  const [resource, setResource] = useState<string>(handoff?.resource || import.meta.env.VITE_OAUTH_RESOURCE || "urn:bun-sso:business-api");
  const [scopes, setScopes] = useState<string[]>(requestedScopes?.length ? requestedScopes : ["openid", "profile", "finance:read"]);
  const [name, setName] = useState("");
  const [credentialId, setCredentialId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<Pending | null>(() => {
    try { return JSON.parse(sessionStorage.getItem(pendingKey) || "null"); } catch { return null; }
  });
  const client = clients.find((c) => c.id === clientId);
  const selectedCredentialId = credentialId ?? credentials[0]?.id ?? "";
  const selectedCredential = credentials.find((c) => c.id === selectedCredentialId);
  const onApprovedRef = useRef(onApproved);
  useEffect(() => { onApprovedRef.current = onApproved; }, [onApproved]);

  useEffect(() => {
    void api<ClientOption[]>("/auth/clients").then((items) => {
      setClients(items);
      const preferredClientId = handoff?.clientId || clientId;
      const chosen = items.find((c) => c.id === preferredClientId) ?? items[0];
      if (chosen) {
        setClientId(chosen.id);
        setResource((r) => {
          const preferredResource = handoff?.resource || r;
          return chosen.allowedResources.includes(preferredResource)
            ? preferredResource
            : chosen.allowedResources[0] || "";
        });
        setScopes((values) => {
          const preferred = handoff?.scope ? handoff.scope.split(/\s+/).filter(Boolean) : values;
          const allowed = preferred.filter((s) => chosen.allowedScopes.includes(s));
          return allowed.length ? allowed : chosen.allowedScopes.filter((s) => s === "openid");
        });
      }
    }).catch((e) => setMessage(errorText(e)));
  }, [handoff]);

  useEffect(() => {
    if (!pending) return;
    const credential = credentials.find((c) => c.id === pending.credentialId);
    if (!credential) return; // IndexedDB is loaded asynchronously by the parent.
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const finish = (text: string) => {
      sessionStorage.removeItem(pendingKey);
      setPending(null);
      setMessage(text);
    };
    async function poll() {
      if (Date.now() >= pending!.expiresAt) { finish("คำขอหมดอายุ กรุณาส่งคำขอใหม่"); return; }
      try {
        const signature = await signMessage(credential!, pending!.pollMessage);
        const result = await post<{ status: string } & Partial<ApprovedTokens>>(`/auth/approvals/${pending!.requestId}/poll`, { signature });
        if (cancelled) return;
        if (result.status === "approved" && result.access_token) {
          finish("อนุมัติแล้ว เข้าสู่ระบบสำเร็จ");
          onApprovedRef.current(result as ApprovedTokens);
          return;
        }
        if (["rejected", "expired", "consumed"].includes(result.status)) {
          finish(result.status === "rejected" ? "ผู้ดูแลปฏิเสธคำขอ" : result.status === "expired" ? "คำขอหมดอายุ" : "คำขอนี้ถูกรับผลไปแล้ว กรุณาส่งคำขอใหม่หากต้องการ token");
          return;
        }
        setMessage("ส่งชื่อและยืนยันกุญแจแล้ว กำลังรอผู้ดูแลอนุมัติ…");
      } catch (e) {
        if (cancelled) return;
        if (e instanceof ApiError && e.status < 500 && e.status !== 429) { finish(errorText(e)); return; }
        setMessage("ยังติดต่อระบบไม่ได้ กำลังลองตรวจสอบอีกครั้ง…");
      }
      if (!cancelled) timer = setTimeout(() => void poll(), 5000);
    }
    timer = setTimeout(() => void poll(), 1000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [pending, credentials]);

  async function requestLogin(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const credential = selectedCredential ?? await createDeviceCredential(name.trim());
      setCredentialId(credential.id);
      if (!selectedCredential) {
        await saveCredential(credential);
        await onKeysChanged();
      }
      const request = await post<{ requestId: string; message: string; pollMessage: string; expiresIn: number }>("/auth/approvals/start", {
        display_name: selectedCredential ? selectedCredential.label : name.trim(),
        credential_id: credential.id,
        public_key: credential.publicKey,
        client_id: clientId,
        scope: scopes.join(" "),
        resource,
      });
      const proof = await post<{ status: "pending" | "approved" }>(`/auth/approvals/${request.requestId}/prove`, {
        signature: await signMessage(credential, request.message),
      });
      if (proof.status === "approved") {
        const redeemed = await post<{ status: string } & Partial<ApprovedTokens>>(`/auth/approvals/${request.requestId}/poll`, {
          signature: await signMessage(credential, request.pollMessage),
        });
        if (redeemed.status === "approved" && redeemed.access_token) {
          setMessage("เข้าสู่ระบบสำเร็จ");
          onApprovedRef.current(redeemed as ApprovedTokens);
          return;
        }
      }
      const next = { requestId: request.requestId, credentialId: credential.id, pollMessage: request.pollMessage, expiresAt: Date.now() + request.expiresIn * 1000 };
      sessionStorage.setItem(pendingKey, JSON.stringify(next));
      setPending(next);
      setMessage("กำลังรอผู้ดูแลอนุมัติ…");
    } catch (e) { setMessage(errorText(e)); }
    finally { setBusy(false); }
  }

  return <div className="request-layout"><section className="panel form-panel request-panel">
    <p className="panel-kicker"><span aria-hidden="true">♡</span> YOUR INVITATION STARTS HERE</p>
    <h2>{handoff && client ? `เข้าสู่ระบบ ${client.name}` : "ส่งชื่อเพื่อขอเข้าใช้งาน"}</h2>
    <p className="subtle">บอกชื่อและเลือกสิทธิ์ที่ต้องการ ผู้ดูแลจะตรวจสอบคำขอก่อนอนุญาตให้เข้าใช้</p>
    <div className="login-steps" aria-label="ขั้นตอนเข้าใช้งาน"><span className={!pending ? "current" : ""}><b>01</b> บอกชื่อ</span><i aria-hidden="true">· · ·</i><span className={pending ? "current" : ""}><b>02</b> รออนุมัติ</span><i aria-hidden="true">· · ·</i><span><b>03</b> พร้อมแล้ว!</span></div>
    {message && <p className="callback-card" role="status">{message}</p>}
    {pending ? <div className="grant-card waiting-card">
      <div className="waiting-bear" aria-hidden="true"><img src={bearUrl} alt="" /><span>✦</span></div>
      <b>รอการอนุมัติ</b><span>รหัสคำขอ: {pending.requestId}</span>
      <span>หมดอายุ {new Date(pending.expiresAt).toLocaleTimeString("th-TH")}</span>
      <p>สามารถรีเฟรชหน้านี้ได้ ระบบจะตรวจสอบคำขอเดิมต่ออัตโนมัติ</p>
    </div> : <form className="form-stack wide-form approval-form" onSubmit={(e) => void requestLogin(e)}>
      <label>อุปกรณ์<select value={selectedCredentialId} onChange={(e) => setCredentialId(e.target.value)}>
        <option value="">สร้างกุญแจใหม่ในเบราว์เซอร์นี้</option>
        {credentials.map((c) => <option key={c.id} value={c.id}>{c.label} · {c.id.slice(0, 8)}</option>)}
      </select></label>
      {!selectedCredential && (
        <label>ชื่อของคุณ<input required maxLength={160} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="น้องหมีเรียกคุณว่าอะไรดี?" /></label>
      )}
      <fieldset className="scope-options"><legend>สิทธิ์ที่ต้องการ</legend>{client?.allowedScopes.map((scope) => <label key={scope}>
        <input type="checkbox" aria-label={scope} checked={scopes.includes(scope)} onChange={(e) => setScopes((s) => e.target.checked ? [...s, scope] : s.filter((v) => v !== scope))} /><span title={scope}>{permissionLabel(scope)}</span>
      </label>)}</fieldset>
      <button className="button primary" disabled={busy || !client || !resource || !scopes.length}><span aria-hidden="true">♡</span> {selectedCredential ? "เข้าสู่ระบบด้วยอุปกรณ์นี้" : "ส่งคำขอเข้าใช้งาน"} <span aria-hidden="true">↗</span></button>
    </form>}
  </section><aside className="hug-note">
    <div className="note-spark" aria-hidden="true">✦</div>
    <div className="polaroid"><span className="washi-tape" aria-hidden="true" /><div className="polaroid-picture"><span className="note-heart" aria-hidden="true">♡</span><img src={bearUrl} alt="หมีสีชมพูใส่โบว์ลาเวนเดอร์" /><span className="picture-spark" aria-hidden="true">✧</span></div><span>you belong here. ♡</span></div>
    <h3>Good things<br /><em>come with hugs.</em></h3><p>ทุกการเริ่มต้น มีความไว้ใจเล็ก ๆ<br />และน้องหมีคอยเป็นเพื่อนอยู่ตรงนี้</p>
    <div className="tiny-promise"><span aria-hidden="true">♡</span> a little patience, a warm welcome.</div>
  </aside></div>;
}
