import { useEffect, useState } from "react";
import { api, post } from "./lib/api";
import type { ClientOption } from "./ApprovalLogin";
import { permissionLabel } from "./lib/permission-labels";

type User = { id: string; displayName: string; status: string };
type Grant = { userId: string; clientId: string; resource: string; scopes: string[] };
type Request = { id: string; displayName: string; userId: string | null; credentialId: string; keyFingerprint: string; clientId: string; resource: string; requestedScopes: string[]; createdAt: string; expiresAt: string };
type Overview = { requests: Request[]; users: User[]; clients: ClientOption[]; grants: Grant[] };
const grantKey = (g: Grant) => JSON.stringify([g.userId, g.clientId, g.resource]);

function Scopes({ options, value, onChange }: { options: string[]; value: string[]; onChange: (s: string[]) => void }) {
  return <fieldset className="scope-options"><legend>สิทธิ์</legend>{options.map((s) => <label key={s}>
    <input type="checkbox" aria-label={s} checked={value.includes(s)} onChange={(e) => onChange(e.target.checked ? [...value, s] : value.filter((v) => v !== s))} /><span title={s}>{permissionLabel(s)}</span>
  </label>)}</fieldset>;
}

export default function AdminConsole({ currentUserId, onApprove }: { currentUserId: string; onApprove?: () => void }) {
  const [data, setData] = useState<Overview>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [edits, setEdits] = useState<Record<string, string[]>>({});
  const [draft, setDraft] = useState<Grant>({ userId: "", clientId: "", resource: "", scopes: [] });
  async function refresh() { setData(await api<Overview>("/admin/overview")); }
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try { const next = await api<Overview>("/admin/overview"); if (!stopped) setData(next); }
      catch (e) { if (!stopped) setMessage(e instanceof Error ? e.message : "ไม่สามารถโหลดคิวได้"); }
      if (!stopped) timer = setTimeout(() => void load(), 5000);
    }
    void load();
    return () => { stopped = true; clearTimeout(timer); };
  }, []);
  async function run(action: () => Promise<unknown>, onSuccess?: () => void) {
    setBusy(true);
    try { await action(); await refresh(); onSuccess?.(); setMessage("บันทึกเรียบร้อยแล้ว"); }
    catch (e) { setMessage(e instanceof Error ? e.message : "ไม่สามารถดำเนินการได้"); }
    finally { setBusy(false); }
  }
  const client = data?.clients.find((c) => c.id === draft.clientId);
  const label = (id: string) => data?.users.find((u) => u.id === id)?.displayName ?? id;
  return <section className="panel">
    <p className="panel-kicker">ADMINISTRATION</p><h2>อนุมัติและจัดการสิทธิ์</h2>
    <p className="subtle">คำขอใหม่ปรากฏอัตโนมัติทุก 5 วินาที ตรวจสอบชื่อ แอป และกุญแจของผู้ขอก่อนอนุมัติ</p>
    {message && <p className="callback-card" role="status">{message}</p>}
    <h3>คำขอที่รออนุมัติ ({data?.requests.length ?? 0})</h3>
    <div className="admin-list">{data?.requests.map((r) => <article className="admin-card" key={r.id}>
      <h3>{r.displayName}</h3><p>{r.clientId} · {r.resource}</p>
      <p className="subtle">หมดอายุ {new Date(r.expiresAt).toLocaleTimeString("th-TH")} · {r.userId ? "อุปกรณ์ของผู้ใช้เดิม" : "กุญแจใหม่ ยังไม่ได้ผูกกับผู้ใช้"}</p>
      <details><summary>รายละเอียดกุญแจและคำขอ</summary><p>Request: {r.id}</p><p>Credential: {r.credentialId}</p><p>Fingerprint: {r.keyFingerprint}</p></details>
      {!r.userId && <label className="admin-target">ผูกกับบัญชี<select value={targets[r.id] || ""} onChange={(e) => setTargets({ ...targets, [r.id]: e.target.value })}>
        <option value="">สร้างผู้ใช้ใหม่ตามชื่อที่ส่งมา</option>
        {data.users.filter((u) => u.status === "ACTIVE" && u.id !== currentUserId).map((u) => <option key={u.id} value={u.id}>{u.displayName} · {u.id.slice(0, 8)}</option>)}
      </select></label>}
      <Scopes options={r.requestedScopes} value={selected[r.id] ?? r.requestedScopes} onChange={(s) => setSelected({ ...selected, [r.id]: s })} />
      <div className="decision-row">
        <button className="button primary" disabled={busy || (selected[r.id] ?? r.requestedScopes).length === 0 || r.userId === currentUserId} onClick={() => void run(() => post(`/admin/approvals/${r.id}/approve`, { scopes: selected[r.id] ?? r.requestedScopes, target_user_id: targets[r.id] || undefined }), onApprove)}>อนุมัติสิทธิ์ที่เลือก</button>
        <button className="button danger" disabled={busy} onClick={() => void run(() => post(`/admin/approvals/${r.id}/reject`, {}))}>ปฏิเสธ</button>
      </div>
    </article>)}</div>
    {data && !data.requests.length && <p className="empty">ไม่มีคำขอที่รออนุมัติ</p>}
    <h3 className="admin-section-title">สิทธิ์รายผู้ใช้</h3>
    <p className="subtle">การแก้ไขหรือถอนสิทธิ์จะยกเลิก refresh token ของแอปและ API นั้น ส่วน access token เดิมใช้ได้จนหมดอายุ</p>
    <div className="admin-list">{data?.grants.map((g) => {
      const key = grantKey(g);
      const options = data.clients.find((c) => c.id === g.clientId)?.allowedScopes ?? g.scopes;
      const scopes = edits[key] ?? g.scopes;
      return <article className="admin-card" key={key}>
        <h3>{label(g.userId)}</h3><small>{g.userId}</small><p>{g.clientId} · {g.resource}</p>
        <Scopes options={options} value={scopes} onChange={(s) => setEdits({ ...edits, [key]: s })} />
        <div className="decision-row">
          <button className="button secondary" disabled={busy || !scopes.length} onClick={() => void run(() => post("/admin/access-grants", { user_id: g.userId, client_id: g.clientId, resource: g.resource, scopes }))}>บันทึกสิทธิ์</button>
          <button className="button danger" disabled={busy} onClick={() => void run(() => post("/admin/access-grants/revoke", { user_id: g.userId, client_id: g.clientId, resource: g.resource }))}>ถอนสิทธิ์ทั้งหมด</button>
        </div>
      </article>;
    })}</div>
    <h3 className="admin-section-title">กำหนดสิทธิ์ให้ผู้ใช้เดิม</h3>
    <p className="subtle">สิทธิ์ที่เลือกจะแทนที่สิทธิ์เดิมของผู้ใช้สำหรับแอปและ API นี้</p>
    <form className="form-stack wide-form" onSubmit={(e) => { e.preventDefault(); void run(() => post("/admin/access-grants", { user_id: draft.userId, client_id: draft.clientId, resource: draft.resource, scopes: draft.scopes })); }}>
      <label>ผู้ใช้<select required value={draft.userId} onChange={(e) => setDraft({ ...draft, userId: e.target.value })}>
        <option value="">เลือกผู้ใช้</option>{data?.users.filter((u) => u.status === "ACTIVE").map((u) => <option key={u.id} value={u.id}>{u.displayName} · {u.id.slice(0, 8)}</option>)}
      </select></label>
      <label>แอป<select required value={draft.clientId} onChange={(e) => {
        const next = data!.clients.find((c) => c.id === e.target.value)!;
        setDraft({ ...draft, clientId: next.id, resource: next.allowedResources[0] || "", scopes: [] });
      }}><option value="">เลือกแอป</option>{data?.clients.map((c) => <option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
      <label>API<select required value={draft.resource} onChange={(e) => setDraft({ ...draft, resource: e.target.value })}>
        <option value="">เลือก API</option>{client?.allowedResources.map((r) => <option key={r}>{r}</option>)}
      </select></label>
      <Scopes options={client?.allowedScopes ?? []} value={draft.scopes} onChange={(scopes) => setDraft({ ...draft, scopes })} />
      <button className="button primary" disabled={busy || !draft.scopes.length}>บันทึกสิทธิ์</button>
    </form>
  </section>;
}
