import { useEffect, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';

const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
const inviteColumns = 'id,label,created_at,expires_at,revoked_at,uploads';

export type Invite = {
  id: string;
  label: string;
  expires_at: string;
  revoked_at: string | null;
  uploads: number;
};

export type InviteStore = {
  list: () => Promise<Invite[]>;
  create: (label: string, tokenHash: string) => Promise<Invite>;
  revoke: (id: string) => Promise<Invite>;
};

export function cloudInviteStore(client: SupabaseClient): InviteStore {
  return {
    async list() {
      const { data, error } = await client.from('pose_upload_invites')
        .select(inviteColumns).order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    async create(label, tokenHash) {
      const { data, error } = await client.from('pose_upload_invites')
        .insert({ label, token_hash: tokenHash }).select(inviteColumns).single();
      if (error) throw error;
      return data;
    },
    async revoke(id) {
      const { data, error } = await client.from('pose_upload_invites')
        .update({ revoked_at: new Date().toISOString() }).eq('id', id)
        .select(inviteColumns).single();
      if (error) throw error;
      return data;
    },
  };
}

export async function hashInvite(token: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return toHex(new Uint8Array(hash));
}

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function UploadInvites({ store, guestUrl }: { store: InviteStore; guestUrl?: string }) {
  const [invites, setInvites] = useState<Invite[]>([]);
  const [label, setLabel] = useState('');
  const [link, setLink] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void store.list().then(data => {
      if (active) setInvites(current => [...current, ...data.filter(invite =>
        !current.some(existing => existing.id === invite.id))]);
    }).catch(() => {
      if (active) setNotice('读取邀请记录失败，请刷新重试。');
    });
    return () => { active = false; };
  }, [store]);

  async function createInvite(event: FormEvent) {
    event.preventDefault();
    if (busy || !label.trim()) return;
    setBusy(true);
    setLink('');
    setNotice('');
    try {
      const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
      const data = await store.create(label.trim(), await hashInvite(token));
      const url = new URL(guestUrl ?? window.location.pathname, window.location.origin);
      url.hash = 'upload=' + token;
      setLink(url.href);
      setInvites(current => [data, ...current]);
      setLabel('');
    } catch {
      setNotice('生成邀请失败，请重试。');
    } finally {
      setBusy(false);
    }
  }

  async function revokeInvite(id: string) {
    setBusy(true);
    setNotice('');
    try {
      const data = await store.revoke(id);
      setInvites(current => current.map(invite => invite.id === id ? data : invite));
      setLink('');
      setNotice('邀请已撤销。');
    } catch {
      setNotice('撤销失败，请刷新后重试。');
    } finally {
      setBusy(false);
    }
  }

  async function copyInvitation(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(label + '已复制。');
    } catch {
      setNotice('无法自动复制，请选中内容后手动复制。');
    }
  }

  return (
    <details className="collaboration">
      <summary>邀请朋友上传</summary>
      <p>有效期 7 天</p>
      <form className="invite-form" onSubmit={createInvite}>
        <label className="field"><span>朋友备注</span>
          <input required maxLength={60} value={label} onChange={event => setLabel(event.target.value)} />
        </label>
        <button className="primary-btn" disabled={busy}>生成上传链接</button>
      </form>
      {link && <>
        <div className="invite-form">
          <label className="field"><span>邀请码</span>
            <input readOnly value={new URL(link).hash.slice(8)} onFocus={event => event.target.select()} />
          </label>
          <button type="button" className="outline-btn" onClick={()=>void copyInvitation(new URL(link).hash.slice(8), '邀请码')}>复制邀请码</button>
        </div>
        <div className="invite-form">
        <label className="field"><span>上传链接</span>
          <input readOnly value={link} onFocus={event => event.target.select()} />
        </label>
          <button type="button" className="outline-btn" onClick={()=>void copyInvitation(link, '链接')}>复制链接</button>
        </div>
      </>}
      {notice && <p role="status">{notice}</p>}
      {invites.length > 0 && <ul className="invite-list">
        {invites.map(invite => {
          const expired = Date.parse(invite.expires_at) <= Date.now();
          const closed = invite.revoked_at || expired;
          return (
            <li key={invite.id}>
              <div><strong>{invite.label}</strong>
                <span>{invite.revoked_at ? '已撤销' : expired ? '已到期' : '到期 ' + new Date(invite.expires_at).toLocaleString('zh-CN')} · {invite.uploads} 张</span>
              </div>
              {!closed && <button type="button" className="text-btn" disabled={busy} onClick={() => void revokeInvite(invite.id)}>撤销</button>}
            </li>
          );
        })}
      </ul>}
    </details>
  );
}

type UploadItem = { id: string; file: File; title: string; status?: string; done?: boolean };

type GuestUploadProps = { token: string } & (
  { endpoint: string; preview?: never } |
  { endpoint?: never; preview: { submit: (token: string, item: UploadItem) => Promise<void>; galleryHref: string } }
);

export function GuestUpload({ token, endpoint, preview }: GuestUploadProps) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = /^[0-9a-f]{64}$/.test(token) && !!(endpoint || preview);

  async function upload(event: FormEvent) {
    event.preventDefault();
    if (busy || !valid) return;
    setBusy(true);
    setNotice('');
    try {
      for (const item of items.filter(item => !item.done)) {
        try {
          if (preview) {
            await preview.submit(token, item);
          } else {
            const response = await fetch(endpoint, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/octet-stream',
                'X-Pose-Invite': token,
                'X-Pose-Id': item.id,
                'X-Pose-Title': encodeURIComponent(item.title),
              },
              body: item.file,
              credentials: 'omit',
            });
            const result = await response.json();
            if (!response.ok) {
              setItems(current => current.map(row => row.id === item.id
                ? { ...row, status: result.error || '上传失败，请重试。' } : row));
              if (response.status === 401 || response.status === 403) break;
              continue;
            }
          }
          setItems(current => current.map(row => row.id === item.id
            ? { ...row, done: true, status: '已上传，等待审核' } : row));
        } catch (error) {
          setNotice(preview && error instanceof Error ? error.message : '连接中断，保留了上传列表，可以重试。');
          break;
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page guest-page">
      <section className="collaboration">
        <h1>上传姿势参考图</h1>
        <p>每张最多 20 MB · 提交后待审核</p>
        {valid ? <form onSubmit={upload}>
          <label className="field"><span>选择图片</span>
            <input type="file" multiple accept={allowedTypes.join(',')} disabled={busy} onChange={event => {
              const files = Array.from(event.target.files ?? []);
              const accepted = files.filter(file => allowedTypes.includes(file.type) && file.size <= 20 * 1024 * 1024);
              setNotice(accepted.length !== files.length ? '已跳过格式不支持或超过 20 MB 的文件。' : '');
              setItems(accepted.map(file => ({
                id: crypto.randomUUID(), file, title: (file.name.replace(/\.[^.]+$/, '').trim() || '参考图').slice(0, 100),
              })));
            }} />
          </label>
          {items.length > 0 && <ul className="invite-list">
            {items.map(item => <li key={item.id}>
              <label className="field"><span>图片标题</span>
                <input required maxLength={100} disabled={busy || item.done} value={item.title}
                  onChange={event => setItems(current => current.map(row => row.id === item.id
                    ? { ...row, title: event.target.value } : row))} />
              </label>
              {item.status && <span role="status">{item.status}</span>}
            </li>)}
          </ul>}
          <button className="primary-btn" disabled={busy || !items.some(item => !item.done)}>
            {busy ? '正在上传…' : '提交图片'}
          </button>
          {notice && <p role="status">{notice}</p>}
        </form> : <p role="status">上传链接无效，请向摄影师索取新的链接。</p>}
        <a className="text-btn" href={preview?.galleryHref ?? window.location.pathname}>返回公开图库</a>
      </section>
    </main>
  );
}
