import { hashInvite, type Invite, type InviteStore } from './collaboration';

const sampleToken = '1'.repeat(64);
export const sampleCode = 'POSE-DEMO';
const databaseName = 'pose-atlas-local-preview';

type LocalInvite = Invite & { tokenHash: string };
type PoseFields = {
  title: string;
  description: string;
  people: string;
  scene: string;
  mood: string;
  tags: string[];
  published: boolean;
};
type PreviewPhoto = PoseFields & { id: string; created_at: string; file: Blob };

let connection: Promise<IDBDatabase> | undefined;
function openPreview() {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('invites', { keyPath: 'id' }).createIndex('hash', 'tokenHash', { unique: true });
      request.result.createObjectStore('photos', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return connection;
}

function result<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function completion(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('本地预览存储失败。'));
  });
}

export const inviteStore: InviteStore = {
  async list() {
    const db = await openPreview();
    const rows: LocalInvite[] = await result(db.transaction('invites').objectStore('invites').getAll());
    return rows.reverse();
  },
  async create(label, tokenHash) {
    const invite: LocalInvite = {
      id: crypto.randomUUID(),
      label,
      tokenHash,
      expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
      revoked_at: null,
      uploads: 0,
    };
    const db = await openPreview();
    const transaction = db.transaction('invites', 'readwrite');
    const done = completion(transaction);
    transaction.objectStore('invites').add(invite);
    await done;
    return invite;
  },
  async revoke(id) {
    const db = await openPreview();
    const transaction = db.transaction('invites', 'readwrite');
    const store = transaction.objectStore('invites');
    const invite: LocalInvite | undefined = await result(store.get(id));
    if (!invite) throw new Error('找不到邀请。');
    const revoked = { ...invite, revoked_at: new Date().toISOString() };
    const done = completion(transaction);
    store.put(revoked);
    await done;
    return revoked;
  },
};

export async function savePreviewPhoto(id: string, file: Blob, fields: PoseFields) {
  const db = await openPreview();
  const transaction = db.transaction('photos', 'readwrite');
  const done = completion(transaction);
  const photo = { ...fields, id, file, created_at: new Date().toISOString() };
  transaction.objectStore('photos').put(photo);
  await done;
  return photo;
}

async function findInvite(store: IDBObjectStore, tokenHash: string) {
  const invite: LocalInvite | undefined = await result(store.index('hash').get(tokenHash));
  if (!invite || invite.revoked_at || Date.parse(invite.expires_at) <= Date.now()) return undefined;
  return invite;
}

export async function verifyCode(input: string) {
  const code = input.trim();
  if (code.toUpperCase() === sampleCode) return sampleToken;
  if (!/^[0-9a-f]{64}$/.test(code)) return undefined;

  const hash = await hashInvite(code);
  const db = await openPreview();
  const store = db.transaction('invites').objectStore('invites');
  return await findInvite(store, hash) ? code : undefined;
}

export async function submit(token: string, item: { id: string; title: string; file: File }) {
  const title = item.title.trim();
  if (!title) throw new Error('请输入图片标题。');

  const fields = { title, description: '', people: '单人', scene: '室内', mood: '自然感', tags: [], published: false };
  if (token === sampleToken) {
    await savePreviewPhoto(item.id, item.file, fields);
    return;
  }

  const hash = await hashInvite(token);
  const db = await openPreview();
  const transaction = db.transaction(['invites', 'photos'], 'readwrite');
  const invites = transaction.objectStore('invites');
  const invite = await findInvite(invites, hash);
  if (!invite) {
    throw new Error('本地邀请无效、已过期或已撤销。');
  }
  const photos = transaction.objectStore('photos');
  if (await result(photos.getKey(item.id))) return;

  const done = completion(transaction);
  photos.add({ ...fields, id: item.id, file: item.file, created_at: new Date().toISOString() });
  invites.put({ ...invite, uploads: invite.uploads + 1 });
  await done;
}

export async function listPhotos(): Promise<PreviewPhoto[]> {
  const db = await openPreview();
  const rows: PreviewPhoto[] = await result(db.transaction('photos').objectStore('photos').getAll());
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function updatePhoto(id: string, fields: PoseFields) {
  const db = await openPreview();
  const transaction = db.transaction('photos', 'readwrite');
  const photos = transaction.objectStore('photos');
  const photo: PreviewPhoto | undefined = await result(photos.get(id));
  if (!photo) return;
  const done = completion(transaction);
  photos.put({ ...photo, ...fields });
  await done;
}

export async function deletePhoto(id: string) {
  const db = await openPreview();
  const transaction = db.transaction('photos', 'readwrite');
  const done = completion(transaction);
  transaction.objectStore('photos').delete(id);
  await done;
}

const classroom = new URL('../preview-assets/01.webp', import.meta.url).href;
const field = new URL('../preview-assets/02.webp', import.meta.url).href;
const sunset = new URL('../preview-assets/06.webp', import.meta.url).href;

export const examples = [
  {
    id: 'preview-example-1', title: '教室课桌 · 交换视角', description: '一人趴在课桌上，另一人侧过身看对方。从课桌两侧各拍一张。',
    image_path: '', image_url: classroom, people: '双人', scene: '室内', mood: '电影感', tags: ['情侣毕业照', '教室'], published: true,
  },
  {
    id: 'preview-example-2', title: '操场并坐 · 看镜头再对视', description: '并肩坐在操场上，手自然相牵。先看镜头，再转头看对方。',
    image_path: '', image_url: field, people: '双人', scene: '户外', mood: '甜蜜', tags: ['情侣毕业照', '操场'], published: true,
  },
  {
    id: 'preview-example-3', title: '操场逆光 · 背靠背看天空', description: '在操场上背靠背坐下，肩膀放松，微微抬头看天空。',
    image_path: '', image_url: sunset, people: '双人', scene: '户外', mood: '氛围感', tags: ['情侣毕业照', '逆光'], published: true,
  },
];
