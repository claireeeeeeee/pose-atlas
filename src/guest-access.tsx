import { useState, type FormEvent, type ReactNode } from 'react';

type GuestAccessProps = {
  initialCode?: string;
  sampleCode?: string;
  galleryHref: string;
  verify: (code: string) => Promise<string | undefined>;
  children: (token: string) => ReactNode;
};

export function GuestAccess({ initialCode = '', sampleCode, galleryHref, verify, children }: GuestAccessProps) {
  const [code, setCode] = useState(initialCode);
  const [verifiedToken, setVerifiedToken] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function enter(event: FormEvent) {
    event.preventDefault();
    if (busy || !code.trim()) return;
    setBusy(true);
    setError('');
    try {
      const token = await verify(code);
      if (token) setVerifiedToken(token);
      else setError('邀请码无效、已过期或已撤销。');
    } catch {
      setError('暂时无法验证邀请码，请重试。');
    } finally {
      setBusy(false);
    }
  }

  if (verifiedToken) return children(verifiedToken);

  return (
    <main className="page guest-page">
      <section className="collaboration">
        <h1>输入邀请码</h1>
        <form onSubmit={enter}>
          <label className="field">邀请码
            <input autoComplete="off" autoCapitalize="none" spellCheck={false}
              value={code} onChange={event=>{setCode(event.target.value);setError('');}}
              aria-invalid={!!error}
              aria-describedby={error ? 'invite-error' : sampleCode ? 'sample-code' : undefined} required/>
          </label>
          {sampleCode&&<div id="sample-code">本地测试码 <code>{sampleCode}</code></div>}
          {error&&<div id="invite-error" role="alert" className="error-text">{error}</div>}
          <button className="primary-btn" disabled={busy||!code.trim()}>{busy?'正在验证…':'进入上传页'}</button>
        </form>
        <a className="text-btn" href={galleryHref}>返回公开图库</a>
      </section>
    </main>
  );
}

export async function verifyCloudInvite(endpoint: string, input: string) {
  const code = input.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(code)) return undefined;
  if (!endpoint) throw new Error('Invitation endpoint unavailable.');
  const response = await fetch(endpoint, {
    method: 'GET',
    headers: { 'X-Pose-Invite': code },
    credentials: 'omit',
    cache: 'no-store',
  });
  if (response.status === 401 || response.status === 403) return undefined;
  if (!response.ok || (await response.json()).ok !== true) throw new Error('Invitation check failed.');
  return code;
}
