import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const maxBytes = 20 * 1024 * 1024;
const allowedOrigins = new Set(['https://claireeeeeeee.github.io']);
const bucket = 'pose-images';
const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
const serverKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? secretKeys.default;
const supabase = createClient(Deno.env.get('SUPABASE_URL')!, serverKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');

async function readImage(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(new Uint8Array(value));
  }
  return new Blob(chunks);
}

function imageFormat(bytes: Uint8Array) {
  const hexBytes = hex(bytes);
  const text = new TextDecoder().decode(bytes);
  if (hexBytes.startsWith('ffd8ff')) return { extension: 'jpg', type: 'image/jpeg' };
  if (hexBytes.startsWith('89504e470d0a1a0a')) return { extension: 'png', type: 'image/png' };
  if (text.startsWith('GIF87a') || text.startsWith('GIF89a')) return { extension: 'gif', type: 'image/gif' };
  if (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP') return { extension: 'webp', type: 'image/webp' };
  if (text.slice(4, 8) === 'ftyp' && /avif|avis/.test(text.slice(8))) return { extension: 'avif', type: 'image/avif' };
  return null;
}

Deno.serve(async request => {
  const origin = request.headers.get('origin');
  const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' });
  if (origin && allowedOrigins.has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'content-type, x-pose-invite, x-pose-id, x-pose-title');
  }
  const reply = (status: number, error?: string) => Response.json(error ? { error } : { ok: true }, { headers, status });
  if (origin && !allowedOrigins.has(origin)) return reply(403, '请求来源不受支持。');
  if (request.method === 'OPTIONS') return new Response(null, { headers, status: 204 });
  if (request.method !== 'GET' && request.method !== 'POST') return reply(405, '请求方式不受支持。');

  const token = request.headers.get('x-pose-invite') ?? '';
  if (!/^[0-9a-f]{64}$/.test(token)) return reply(401, '上传邀请无效。');

  const tokenHash = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))));
  const { data: invite, error: inviteError } = await supabase.from('pose_upload_invites')
    .select('id, expires_at, revoked_at').eq('token_hash', tokenHash).maybeSingle();
  if (inviteError) return reply(503, '暂时无法验证邀请，请稍后再试。');
  if (!invite) return reply(401, '上传邀请无效。');

  const closed = '邀请已过期或已撤销。';
  const inactive = invite.revoked_at || Date.parse(invite.expires_at) <= Date.now();
  if (request.method === 'GET') return inactive ? reply(403, closed) : reply(200);

  const poseId = request.headers.get('x-pose-id') ?? '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(poseId)) {
    return reply(400, '上传编号无效。');
  }
  let title: string;
  try {
    title = decodeURIComponent(request.headers.get('x-pose-title') ?? '').trim();
  } catch {
    return reply(400, '图片标题格式不正确。');
  }
  if (!title || title.length > 100 || title.includes('\0')) return reply(400, '请输入 1–100 个字符的图片标题。');

  const { data: previous, error: previousError } = await supabase.from('poses')
    .select('id').eq('id', poseId).eq('upload_invite_id', invite.id).maybeSingle();
  if (previousError) return reply(503, '暂时无法确认上传状态，请重试。');
  if (previous) return reply(200);
  if (inactive) return reply(403, closed);

  if (Number(request.headers.get('content-length')) > maxBytes) return reply(413, '每张图片不能超过 20 MB。');
  const image = await readImage(request);
  if (!image) return reply(413, '每张图片不能超过 20 MB。');
  const format = imageFormat(new Uint8Array(await image.slice(0, 32).arrayBuffer()));
  if (!format) return reply(415, '请选择 JPG、PNG、WebP、GIF 或 AVIF 图片。');

  const path = `${crypto.randomUUID()}.${format.extension}`;
  const storage = supabase.storage.from(bucket);
  const uploaded = await storage.upload(path, await image.arrayBuffer(), { contentType: format.type, upsert: false });
  if (uploaded.error) {
    console.error('Pose image storage upload failed', uploaded.error.name, uploaded.error.message);
    return reply(503, '图片写入失败，请重试。');
  }

  const saved = await supabase.rpc('save_pose_invite_upload', {
    invite_key: invite.id, pose_key: poseId, pose_title: title, object_path: path,
  });
  if (saved.data === 'saved') return reply(200);
  if (saved.error) {
    // A lost database response can follow a successful commit. Check before cleanup.
    const check = await supabase.from('poses').select('image_path').eq('id', poseId).maybeSingle();
    if (check.error) return reply(503, '暂时无法确认上传状态，请重试。');
    if (check.data?.image_path === path) return reply(200);
  }

  const cleanup = await storage.remove([path]);
  if (cleanup.error) console.error('Failed to remove an unlinked pose image.');
  if (saved.data === 'duplicate') return reply(200);
  if (saved.data === 'closed') return reply(403, closed);
  return reply(503, '图片登记失败，请重试。');
});
