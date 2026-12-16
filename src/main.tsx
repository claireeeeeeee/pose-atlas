import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient, type Session } from '@supabase/supabase-js';
import { Aperture, ArrowLeft, ArrowRight, Check, ChevronDown, ChevronLeft, ChevronRight, Copy, Edit3, LockKeyhole, LogIn, LogOut, Pause, Play, Search, Shuffle, Trash2, UploadCloud, X } from 'lucide-react';
import { cloudInviteStore, GuestUpload, UploadInvites } from './collaboration';
import { GuestAccess, verifyCloudInvite } from './guest-access';
import { ZoomViewer } from './zoom';
import './style.css';

type Pose = { id: string; title: string; description: string; image_path: string; image_url?: string; people: string; scene: string; mood: string; tags: string[]; published: boolean; created_at?: string; pending?: boolean };
type Draft = { title: string; description: string; people: string; scene: string; mood: string; tags: string; published: boolean };
const initialDraft: Draft = {title:'',description:'',people:'单人',scene:'室内',mood:'自然感',tags:'',published:true};
const envUrl=import.meta.env.VITE_SUPABASE_URL as string | undefined;
const envKey=import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const previewQuery = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('preview') : null;
const previewMode = previewQuery === 'gallery' || previewQuery === 'guest' || previewQuery === 'admin' ? previewQuery : null;
const cloudEnabled=!!(!previewMode&&envUrl&&envKey&&!envUrl.includes('YOUR_PROJECT'));
const supabase=cloudEnabled?createClient(envUrl!,envKey!):null;
// 首页提速：上次读到的公开姿势先显示，再在后台刷新；首页大图加载完前，先不让别的图抢网速
const CACHE_KEY='pose-atlas:poses:v1';
const cachedPoses:Pose[]|null=(()=>{if(!cloudEnabled)return null;try{const v=JSON.parse(localStorage.getItem(CACHE_KEY)||'null');return Array.isArray(v)&&v.length?v:null}catch{return null}})();
let markHeroLoaded=()=>{};
const heroLoaded=new Promise<void>(r=>{markHeroLoaded=r;window.setTimeout(r,2500)});
const inviteStore = supabase ? cloudInviteStore(supabase) : null;
const bucket='pose-images';
const seed:Pose[]=[
{id:'demo1',title:'午后窗边 · 回眸',description:'身体朝向窗户，肩膀轻轻转回来，视线看向镜头。手可以自然搭在窗台上，保留一点留白。',image_path:'',image_url:'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=900&q=85',people:'单人',scene:'室内',mood:'氛围感',tags:['窗边','回眸','半身','自然光'],published:true},
{id:'demo2',title:'街头漫步 · 侧身',description:'沿着街道慢慢向前走，身体保持侧向镜头，头微微低下，一只手自然整理头发或衣领。',image_path:'',image_url:'https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=900&q=85',people:'单人',scene:'街拍',mood:'电影感',tags:['走路','动态','街头'],published:true},
{id:'demo3',title:'靠近一点 · 双人互动',description:'两个人并肩站立，靠近的一方轻轻把手搭在对方肩膀上，另一方微微侧头看向彼此。',image_path:'',image_url:'https://images.unsplash.com/photo-1522673607200-164d1b6ce486?w=900&q=85',people:'双人',scene:'户外',mood:'甜蜜',tags:['互动','贴贴','情侣'],published:true},
{id:'demo4',title:'夜色里 · 霓虹侧影',description:'让人物站在路灯或霓虹灯旁，身体转成四分之三侧面，头微微抬起，双手自然插兜。',image_path:'',image_url:'https://images.unsplash.com/photo-1500534623283-312aade485b7?w=900&q=85',people:'单人',scene:'夜景',mood:'酷帅',tags:['逆光','侧影','夜晚'],published:true},
{id:'demo5',title:'坐姿 · 松弛的午后',description:'坐在椅子边缘，一条腿微微往前伸，另一条腿自然收回。手肘轻靠膝盖，视线避开镜头。',image_path:'',image_url:'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=900&q=85',people:'单人',scene:'室内',mood:'自然感',tags:['坐姿','慵懒','日常'],published:true},
{id:'demo6',title:'逆光拥抱 · 亲密感',description:'两人面对面靠近，一方双手环住对方的腰，另一方轻轻搭住肩膀，额头可以靠近但不必看镜头。',image_path:'',image_url:'https://images.unsplash.com/photo-1516589178581-6cd7833ae3b2?w=900&q=85',people:'双人',scene:'户外',mood:'氛围感',tags:['拥抱','逆光','情侣'],published:true},
];
const options={people:['单人','双人','团片'],scene:['室内','户外','街拍','夜景','摄影棚','咖啡馆','其他'],mood:['自然感','氛围感','电影感','甜蜜','酷帅','温柔','活泼','复古','其他']};
// 标签规则：[室内/室外, 人物/主题…, 穿搭, 氛围, 姿态]。按词表认出场景/氛围/姿态，剩下的最后一个是穿搭；其余在 CHARACTER_TAGS 里的是人物，别的是主题。
// 加了新角色名要补进 CHARACTER_TAGS。
const CHARACTER_TAGS=new Set(['涂山红红']);
type TagGroup='主题'|'人物'|'风格'|'姿态';
const CHIP_GROUPS=['主题','人物','风格','氛围','姿态','构图'] as const;type ChipGroup=typeof CHIP_GROUPS[number];
const SCENE_TAGS=new Set(['室内','室外']);const MOOD_TAGS=new Set(options.mood);const POSE_TAGS=new Set(['站姿','坐姿','躺卧','跪姿','蹲姿','走跑','倚靠','一坐一站','拍摄策划']);
function groupTags(tags:string[]):Partial<Record<TagGroup,string[]>>{const rest=tags.filter(t=>!SCENE_TAGS.has(t)&&!MOOD_TAGS.has(t)&&!POSE_TAGS.has(t));const kw=rest.slice(0,-1);return {'主题':kw.filter(t=>!CHARACTER_TAGS.has(t)),'人物':kw.filter(t=>CHARACTER_TAGS.has(t)),'风格':rest.slice(-1),'姿态':tags.filter(t=>POSE_TAGS.has(t))}}
// 本地开发时把「待上传」的新图（vite.config.ts 的 /__pending）排在最前面，线上构建里这段不会执行
async function loadPending():Promise<Pose[]>{if(!import.meta.env.DEV)return [];try{const r=await fetch('/__pending/list',{cache:'no-store'});if(!r.ok)return [];const list=await r.json() as (Omit<Pose,'id'|'image_path'|'published'>&{file:string;batch:string;published?:boolean})[];return list.map(p=>({...p,id:`pending:${p.batch}/${p.file}`,image_path:'',published:p.published??true,pending:true}))}catch{return []}}
function imgUrl(p:Pose){return p.image_url || (supabase&&p.image_path?supabase.storage.from(bucket).getPublicUrl(p.image_path).data.publicUrl:'');}
function iconBtn(label:string,onClick:()=>void,icon:React.ReactNode,cls=''){return <button type="button" title={label} aria-label={label} className={'icon-btn '+cls} onClick={onClick}>{icon}</button>}
function PoseCarousel({ poses, onSelect, onChange, pick }: { poses: Pose[]; onSelect: (pose: Pose, from?: Element | null) => void; onChange?: (pose: Pose | null) => void; pick?: { id: string; n: number } | null }) {
  const slides = useMemo(() => poses.filter(pose => pose.published && imgUrl(pose)), [poses]);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const index = slides.length ? position % slides.length : 0;
  const current = slides[index];
  const shown = useRef(index);
  const [under, setUnder] = useState<Pose | null>(null);
  useEffect(() => {
    if (shown.current === index) return;
    setUnder(slides[shown.current] ?? null);
    shown.current = index;
    const timer = window.setTimeout(() => setUnder(null), 900);
    return () => window.clearTimeout(timer);
  }, [index, slides]);
  useEffect(() => { onChange?.(current ?? null); }, [current, onChange]);
  const [ready, setReady] = useState<string | null>(null);
  useEffect(() => {
    if (!pick) return;
    const i = slides.findIndex(p => p.id === pick.id);
    if (i < 0) return;
    setPosition(i);
    setPlaying(false);
  }, [pick]);
  const markReady = (id: string) => { setReady(id); markHeroLoaded(); };
  useEffect(() => { if (slides.length > 1) { const im = new Image(); im.src = imgUrl(slides[(index + 1) % slides.length]); } }, [index, slides]);
  const tilt = (n: number) => [-2.2, 1.6, -1, 2.4, -1.8][n % 5];

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPlaying(!preference.matches);
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);


  function move(step: number) {
    setPosition(value => (value + slides.length + step) % slides.length);
  }

  return (
    <div className="viewfinder" role="region" aria-label="公开姿势轮播">
      {under&&under.id!==current?.id&&<div key={'under-'+under.id} className="hero-slide hero-under" aria-hidden="true">
        <span className="hero-photo"><img src={imgUrl(under)} alt=""/></span>
      </div>}
      {current&&<button type="button" key={current.id} className={'hero-slide'+(ready===current.id?' ready':'')} style={{'--tilt':`${tilt(index)}deg`} as React.CSSProperties} onClick={e=>onSelect(current,e.currentTarget.querySelector('.hero-photo'))} aria-label={'查看 ' + current.title}>
        <span className="hero-photo"><i className="tape tape-a" aria-hidden="true"/><i className="tape tape-b" aria-hidden="true"/><img src={imgUrl(current)} alt={current.title} fetchPriority="high" onLoad={()=>markReady(current.id)} onError={()=>markReady(current.id)} ref={el=>{if(el?.complete&&el.naturalWidth)markReady(current.id)}}/></span>
      </button>}
      {slides.length>1&&<div className="hero-progress" aria-hidden="true"><i key={index} className={playing?'':'paused'} onAnimationEnd={()=>move(1)}/></div>}
      {slides.length>1&&<div className="hero-controls">
        {iconBtn('上一张封面',()=>move(-1),<ChevronLeft size={18}/>)}
        {iconBtn(playing?'暂停轮播':'播放轮播',()=>setPlaying(value=>!value),playing?<Pause size={17}/>:<Play size={17}/>)}
        {iconBtn('下一张封面',()=>move(1),<ChevronRight size={18}/>)}
      </div>}
    </div>
  );
}

type PreviewData = typeof import('./preview-data');
function App({ preview }: { preview?: PreviewData }){
const [poses,setPoses]=useState<Pose[]>(preview?.examples ?? (cloudEnabled?(cachedPoses??[]):seed));const [loading,setLoading]=useState(cloudEnabled&&!cachedPoses);
const [tab,setTab]=useState<'gallery'|'admin'>(previewMode==='admin'||window.location.hash==='#admin'?'admin':'gallery');
const [session,setSession]=useState<Session|null>(null);const [isAdmin,setIsAdmin]=useState(!cloudEnabled);const [email,setEmail]=useState('');const [password,setPassword]=useState('');const [authError,setAuthError]=useState('');const [authBusy,setAuthBusy]=useState(false);
const [people,setPeople]=useState('全部');const [scene,setScene]=useState('全部');const [ratios,setRatios]=useState<Record<string,number>>({});const [cols,setCols]=useState(()=>window.matchMedia('(max-width: 840px)').matches?2:3);const [sel,setSel]=useState<Record<string,string[]>>({});const [q,setQ]=useState('');const onlyPublished=true;
const [selected,setSelected]=useState<Pose|null>(null);const [zoomed,setZoomed]=useState(false);useEffect(()=>setZoomed(false),[selected]);const [editing,setEditing]=useState<Pose|null>(null);const [draft,setDraft]=useState<Draft>(initialDraft);
const [queue,setQueue]=useState<{file:File;url:string;draft:Draft;status:'ready'|'uploading'|'done'|'error';error?:string}[]>([]);
const [heroPose,setHeroPose]=useState<Pose|null>(null);const [pick,setPick]=useState<{id:string,n:number}|null>(null);const drawHistory=useRef({ids:new Set<string>(),sets:[] as string[],subs:[] as string[]});const [activeQueue,setActiveQueue]=useState(0);const [uploading,setUploading]=useState(false);const [notice,setNotice]=useState('');const fileInput=useRef<HTMLInputElement|null>(null);
const [adminSearch,setAdminSearch]=useState('');
const hasFilters = people !== '全部' || scene !== '全部' || Object.values(sel).some(v=>v.length) || q !== '';
function flash(msg:string){setNotice(msg);window.setTimeout(()=>setNotice(''),3500)}
async function loadPoses(){if(!supabase)return;if(!cachedPoses)setLoading(true);const {data,error}=await supabase.from('poses').select('*').order('created_at',{ascending:false});if(error)flash('读取失败：'+error.message);else{try{localStorage.setItem(CACHE_KEY,JSON.stringify(((data||[]) as Pose[]).filter(p=>p.published)))}catch{}}if(!error)setPoses([...(await loadPending()),...((data||[]) as Pose[])]);setLoading(false)}
async function checkAdmin(){if(!supabase){setIsAdmin(true);return}const {data:{user}}=await supabase.auth.getUser();if(!user){setIsAdmin(false);return}const {data,error}=await supabase.from('admin_users').select('user_id').eq('user_id',user.id).maybeSingle();setIsAdmin(!!data&&!error)}
useEffect(()=>{if(!supabase)return;supabase.auth.getSession().then(({data})=>setSession(data.session));const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,s)=>setSession(s));return()=>subscription.unsubscribe()},[]);
useEffect(()=>{if(supabase){void checkAdmin();void loadPoses()}},[session?.user.id]);
useEffect(() => {
  if (!preview) return;
  let active = true;
  const urls: string[] = [];
  void preview.listPhotos().then(photos => {
    if (!active) return;
    const stored = photos.map(({ file, ...photo }) => {
      const image_url = URL.createObjectURL(file);
      urls.push(image_url);
      return { ...photo, image_path: '', image_url };
    });
    setPoses([...stored, ...preview.examples]);
  }).catch(() => {
    if (active) flash('无法读取本地预览图片。');
  });
  return () => { active = false; urls.forEach(url => URL.revokeObjectURL(url)); };
}, [preview]);
useEffect(()=>{if(preview)return;const handler=()=>setTab(window.location.hash==='#admin'?'admin':'gallery');window.addEventListener('hashchange',handler);return()=>window.removeEventListener('hashchange',handler)},[preview]);
useEffect(()=>{return()=>{queue.forEach(x=>{if(x.url.startsWith('blob:'))URL.revokeObjectURL(x.url)})}},[]);
useEffect(()=>{let alive=true;void heroLoaded.then(()=>{if(alive)poses.forEach(p=>{const u=imgUrl(p);if(!u||ratios[u])return;const im=new Image();im.onload=()=>{if(alive&&im.naturalHeight)setRatios(prev=>prev[u]?prev:{...prev,[u]:im.naturalWidth/im.naturalHeight})};im.src=u})});return()=>{alive=false}},[poses]);
useEffect(()=>{const mq=window.matchMedia('(max-width: 840px)');const on=()=>setCols(mq.matches?2:3);mq.addEventListener('change',on);return()=>mq.removeEventListener('change',on)},[]);
const shapeOf=(p:Pose)=>{const r=ratios[imgUrl(p)];return r===undefined?'':r>=1?'横构图':'竖构图'};
const valuesOf=(p:Pose,g:ChipGroup):string[]=>{if(g==='氛围')return p.mood?[p.mood]:[];if(g==='构图'){const x=shapeOf(p);return x?[x]:[]}return groupTags(p.tags)[g]||[]};
// 同一类里选多个=满足任一；不同类之间=都要满足。skip=算某一类的可选项时不看它自己已选的
const matches=(p:Pose,skip?:ChipGroup)=>(!onlyPublished||p.published)&&(people==='全部'||p.people===people)&&(scene==='全部'||p.scene===scene)&&(!q||[p.title,p.description,...p.tags].join(' ').toLowerCase().includes(q.toLowerCase()))&&CHIP_GROUPS.every(g=>g===skip||!sel[g]?.length||sel[g].some(v=>valuesOf(p,g).includes(v)));
const heroSlides=useMemo(()=>poses.filter(p=>p.published&&imgUrl(p)),[poses]);
const filtered=useMemo(()=>poses.filter(p=>matches(p)),[poses,onlyPublished,people,scene,ratios,sel,q]);
// 每类只列出在其他筛选条件下还有图的选项（选了双人就不出现只有单人图才有的标签）；已选的始终保留，方便取消
const chipGroups=useMemo(()=>CHIP_GROUPS.map(g=>{const count=new Map<string,number>();for(const p of poses)if(matches(p,g))for(const v of valuesOf(p,g))count.set(v,(count.get(v)||0)+1);for(const v of sel[g]||[])if(!count.has(v))count.set(v,0);const order=g==='构图'?['竖构图','横构图']:g==='氛围'?options.mood:null;return {name:g,tags:[...count.entries()].sort((x,y)=>order?order.indexOf(x[0])-order.indexOf(y[0]):y[1]-x[1]||x[0].localeCompare(y[0],'zh-CN')).map(([t])=>t)}}).filter(g=>g.tags.length),[poses,onlyPublished,people,scene,ratios,sel,q]);
const toggleChip=(g:ChipGroup,v:string)=>setSel(prev=>{const cur=prev[g]||[];return {...prev,[g]:cur.includes(v)?cur.filter(x=>x!==v):[...cur,v]}});
const reduceMotion=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const filterKey=[people,scene,q,...CHIP_GROUPS.flatMap(g=>(sel[g]||[]).map(v=>g+':'+v))].join('|');const seen=useRef<{key:string,ids:Set<string>}>({key:filterKey,ids:new Set()});if(seen.current.key!==filterKey)seen.current={key:filterKey,ids:new Set()};
const columns=useMemo(()=>{const out:Pose[][]=Array.from({length:cols},()=>[]);const h=Array(cols).fill(0);filtered.forEach(p=>{const i=h.indexOf(Math.min(...h));out[i].push(p);h[i]+=1/(ratios[imgUrl(p)]||0.75)+0.35});return out},[filtered,cols,ratios]);
const [leaving,setLeaving]=useState<Pose[][]|null>(null);const lastCols=useRef(columns);const lastKey=useRef(filterKey);
useLayoutEffect(()=>{const old=lastCols.current;lastCols.current=columns;if(lastKey.current===filterKey)return;lastKey.current=filterKey;if(old.some(c=>c.length)&&!reduceMotion())setLeaving(old)},[filterKey,columns]);
useEffect(()=>{if(!leaving)return;const t=window.setTimeout(()=>setLeaving(null),230);return()=>window.clearTimeout(t)},[leaving]);
const io=useRef<IntersectionObserver|null>(null);
function revealRef(el:HTMLElement|null){
  if(!el||el.dataset.obs||el.classList.contains('card-leave')||seen.current.ids.has(el.dataset.poseId||''))return;
  if(typeof IntersectionObserver==='undefined')return;
  if(!io.current)io.current=new IntersectionObserver(entries=>{let n=0;entries.forEach(en=>{if(!en.isIntersecting)return;const t=en.target as HTMLElement;t.style.animationDelay=`${Math.min(n++,8)*60}ms`;t.classList.add('in-view');seen.current.ids.add(t.dataset.poseId||'');io.current?.unobserve(t)})},{rootMargin:'0px 0px -30px 0px'});
  el.dataset.obs='1';el.classList.add('card-enter');io.current.observe(el);
}
// 详情弹窗：从点击的卡片位置展开，关闭时缩回去
const origin=useRef<DOMRect|null>(null);const modalRef=useRef<HTMLDivElement|null>(null);const backdropRef=useRef<HTMLDivElement|null>(null);const closing=useRef(false);
function openPose(p:Pose,from?:Element|null){origin.current=from&&!reduceMotion()?from.getBoundingClientRect():null;setSelected(p)}
function flipFrom(r:DOMRect,m:DOMRect){return `translate(${r.left-m.left}px, ${r.top-m.top}px) scale(${r.width/m.width}, ${r.height/m.height})`}
useLayoutEffect(()=>{const el=modalRef.current,r=origin.current;origin.current=null;if(!selected||!el||!r)return;
  el.classList.add('from-card');const m=el.getBoundingClientRect();
  el.animate([{transformOrigin:'0 0',transform:flipFrom(r,m),opacity:.4},{transformOrigin:'0 0',transform:'none',opacity:1}],{duration:380,easing:'cubic-bezier(.2,.8,.2,1)'});
},[selected]);
function closeDetail(){
  const el=modalRef.current;if(!selected||!el||closing.current)return;
  const card=document.querySelector(`[data-pose-id="${CSS.escape(String(selected.id))}"]`);const r=card?.getBoundingClientRect();
  if(reduceMotion()||!r||r.bottom<0||r.top>window.innerHeight){setSelected(null);return}
  closing.current=true;const m=el.getBoundingClientRect();
  backdropRef.current?.animate([{opacity:1},{opacity:0}],{duration:300,fill:'forwards'});
  const a=el.animate([{transformOrigin:'0 0',transform:'none',opacity:1},{transformOrigin:'0 0',transform:flipFrom(r,m),opacity:.3}],{duration:300,easing:'cubic-bezier(.4,0,.2,1)',fill:'forwards'});
  a.onfinish=()=>{closing.current=false;setSelected(null)};
}
const adminPoses=useMemo(()=>poses.filter(p=>[p.title,p.description,...p.tags].join(' ').toLowerCase().includes(adminSearch.toLowerCase())),[poses,adminSearch]);
function go(where:'gallery'|'admin'){if(preview)return;window.location.hash=where==='admin'?'admin':'';setTab(where);setSelected(null)}
function reset(){setPeople('全部');setScene('全部');setSel({});setQ('')}
// 随机抽一张：抽中的贴到首页大图上。优先换一套（第一个标签），各套轮流；同一套里再优先换小组（第二个标签）；抽过的这次打开网站内不重复，全部抽完再重来
function randomPose(){
  const pool=filtered.filter(p=>p.published&&imgUrl(p));
  if(!pool.length){flash('暂无可抽取的姿势');return}
  const h=drawHistory.current;const setOf=(p:Pose)=>p.tags[0]||p.image_path.split('/')[0]||'其他';const subOf=(p:Pose)=>setOf(p)+'/'+(p.tags[1]||'');
  if(heroPose&&!h.sets.length){h.sets.push(setOf(heroPose));h.subs.push(subOf(heroPose));h.ids.add(heroPose.id)}
  let left=pool.filter(p=>!h.ids.has(p.id));
  if(!left.length){h.ids.clear();left=pool.filter(p=>p.id!==heroPose?.id);if(!left.length)left=pool}
  const freshest=(keys:string[],hist:string[])=>{const age=(k:string)=>hist.lastIndexOf(k);const best=Math.min(...keys.map(age));const tied=keys.filter(k=>age(k)===best);return tied[Math.floor(Math.random()*tied.length)]};
  const set=freshest([...new Set(left.map(setOf))],h.sets);const inSet=left.filter(p=>setOf(p)===set);
  const sub=freshest([...new Set(inSet.map(subOf))],h.subs);const choices=inSet.filter(p=>subOf(p)===sub);
  const p=choices[Math.floor(Math.random()*choices.length)];
  h.ids.add(p.id);h.sets.push(set);h.subs.push(sub);
  if(!heroSlides.some(x=>x.id===p.id)){openPose(p);return}
  setPick({id:p.id,n:Date.now()});
  document.querySelector('.viewfinder')?.scrollIntoView({behavior:'smooth',block:'nearest'});
}
function openEdit(p:Pose){setEditing(p);setDraft({title:p.title,description:p.description,people:p.people,scene:p.scene,mood:p.mood,tags:p.tags.join('、'),published:p.published})}
async function saveEdit(){if(!editing)return;if(!draft.title.trim()){flash('请填写姿势标题');return}const patch={title:draft.title.trim(),description:draft.description.trim(),people:draft.people,scene:draft.scene,mood:draft.mood,tags:parseTags(draft.tags),published:draft.published};if(supabase){const {error}=await supabase.from('poses').update(patch).eq('id',editing.id);if(error){flash('保存失败：'+error.message);return}await loadPoses()}else {
  try { await preview?.updatePhoto(editing.id, patch); }
  catch { flash('本地保存失败，请重试。'); return; }
  setPoses(prev=>prev.map(p=>p.id===editing.id?{...p,...patch}:p));
}setEditing(null);flash('已保存姿势信息')}
async function deletePose(p:Pose){if(!window.confirm('确定删除「'+p.title+'」吗？'))return;if(supabase){const {error}=await supabase.from('poses').delete().eq('id',p.id);if(error){flash('删除失败：'+error.message);return}if(p.image_path)await supabase.storage.from(bucket).remove([p.image_path]);await loadPoses()}else {
  try { await preview?.deletePhoto(p.id); }
  catch { flash('本地删除失败，请重试。'); return; }
  setPoses(prev=>prev.filter(x=>x.id!==p.id));
}if(selected?.id===p.id)setSelected(null);flash('已删除')}
function filesAdded(files:FileList|null){if(!files)return;const imgs=[...files].filter(f=>f.type.startsWith('image/'));if(!imgs.length){flash('请选择图片文件');return}const next=imgs.map(f=>({file:f,url:URL.createObjectURL(f),draft:{...initialDraft,title:f.name.replace(/\.[^.]+$/,'').replace(/[-_]/g,' ')},status:'ready' as const}));setQueue(prev=>[...prev,...next]);setActiveQueue(0);flash(`已添加 ${imgs.length} 张图片`)}
function updateQueue(index:number,patch:Partial<Draft>){setQueue(prev=>prev.map((item,i)=>i===index?{...item,draft:{...item.draft,...patch}}:item))}
async function uploadAll(){if(!queue.length||uploading)return;if(supabase&&!isAdmin){flash('管理员尚未授权');return}setUploading(true);let ok=0;let fail=0;const updated=[...queue];for(let i=0;i<updated.length;i++){const item=updated[i];if(item.status==='done')continue;setActiveQueue(i);if(!item.draft.title.trim()){updated[i]={...item,status:'error',error:'请输入标题'};fail++;setQueue([...updated]);continue}updated[i]={...item,status:'uploading',error:undefined};setQueue([...updated]);try{let p:Pose;const payload={title:item.draft.title.trim(),description:item.draft.description.trim(),people:item.draft.people,scene:item.draft.scene,mood:item.draft.mood,tags:parseTags(item.draft.tags),published:item.draft.published};if(supabase){const ext=item.file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg';const path=`${crypto.randomUUID()}.${ext}`;const uploaded=await supabase.storage.from(bucket).upload(path,item.file,{contentType:item.file.type,upsert:false});if(uploaded.error)throw uploaded.error;const inserted=await supabase.from('poses').insert({...payload,image_path:path}).select().single();if(inserted.error){await supabase.storage.from(bucket).remove([path]);throw inserted.error}p=inserted.data as Pose;}else {
  const id = crypto.randomUUID();
  const saved = await preview?.savePreviewPhoto(id, item.file, payload);
  p = {...payload,id,image_path:'',image_url:item.url,created_at:saved?.created_at ?? new Date().toISOString()};
}setPoses(prev=>[p,...prev]);updated[i]={...item,status:'done'};ok++}catch(e){updated[i]={...item,status:'error',error:e instanceof Error?e.message:String(e)};fail++}setQueue([...updated])}setUploading(false);flash(`上传完成：成功 ${ok} 张，失败 ${fail} 张`)}
function clearQueue(){if(uploading)return;setQueue(prev=>{prev.filter(x=>x.status!=='done').forEach(x=>URL.revokeObjectURL(x.url));return []});setActiveQueue(0)}
async function login(e:React.FormEvent){e.preventDefault();if(!supabase)return;setAuthBusy(true);setAuthError('');const {error}=await supabase.auth.signInWithPassword({email,password});setAuthBusy(false);if(error)setAuthError(error.message);else setPassword('')}
async function logout(){await supabase?.auth.signOut();setIsAdmin(false);go('gallery')}
return (
  <div className="app">
    <header className="site-header">
      <div className="header-inner">
        {preview ? <span className="brand"><span className="brand-mark"><Aperture size={20} aria-hidden="true"/></span>Pose Atlas</span>
          : <button className="brand" onClick={()=>go('gallery')}>
            <span className="brand-mark"><Aperture size={20} aria-hidden="true"/></span>Pose Atlas
          </button>}
        <nav className="nav" aria-label="网站导航">
          {preview ? <span>{tab==='admin'?'工作台':'图库'}</span> : <>
            <button className="nav-link" aria-current={tab==='gallery'?'page':undefined} onClick={()=>go('gallery')}>图库</button>
            <a className="nav-link" href="#upload">合作上传</a>
            <button className="nav-link" aria-current={tab==='admin'?'page':undefined} onClick={()=>go('admin')}>工作台</button>
          </>}
        </nav>
      </div>
    </header>

    {tab==='gallery' ? (
      <main className="page gallery-page">
        <section className="hero">
          <div className="hero-head">
            <h1 aria-label="姿势灵感簿">{[...'姿势灵感簿'].map((c,i)=><span key={i} className="stamp" aria-hidden="true" style={{'--i':i} as React.CSSProperties}>{c}</span>)}</h1>
            <button className="primary-btn" onClick={randomPose}><Shuffle size={17}/> 随机抽一张</button>
          </div>
          <PoseCarousel poses={poses} onSelect={openPose} onChange={setHeroPose} pick={pick}/>
          {heroPose&&<button type="button" key={heroPose.id} className="hero-caption" onClick={()=>openPose(heroPose,document.querySelector('.hero-slide:not(.hero-under) .hero-photo'))}>
            <strong>{heroPose.title}</strong>
            <span className="hero-caption-meta">{heroPose.people} · {heroPose.scene} · {heroPose.mood}</span>
            {heroPose.description&&<span className="hero-caption-text">{heroPose.description}</span>}
          </button>}
        </section>

        <section className="browse" aria-label="姿势图库">
          <div className="filters">
            <div className="filter-field search-field">
              <div className="search-wrap">
                <Search size={17} aria-hidden="true"/>
                <input id="pose-search" aria-label="搜索姿势" placeholder="搜索姿势" value={q} onChange={e=>setQ(e.target.value)}/>
                {q&&iconBtn('清除搜索',()=>setQ(''),<X size={15}/>)}
              </div>
            </div>
            <div className="filter-field">
              <label htmlFor="people-filter">人数</label>
              <div className="select-wrap"><select id="people-filter" value={people} onChange={e=>setPeople(e.target.value)}>
                <option>全部</option>{options.people.map(x=><option key={x}>{x}</option>)}
              </select><ChevronDown size={15} aria-hidden="true"/></div>
            </div>
            <div className="filter-field">
              <label htmlFor="scene-filter">场景</label>
              <div className="select-wrap"><select id="scene-filter" value={scene} onChange={e=>setScene(e.target.value)}>
                <option>全部</option>{options.scene.map(x=><option key={x}>{x}</option>)}
              </select><ChevronDown size={15} aria-hidden="true"/></div>
            </div>
            <button className="text-btn reset-btn" hidden={!hasFilters} onClick={reset}>清除筛选</button>
          </div>

          {chipGroups.length>0&&<div className="tag-groups">
            {chipGroups.map(g=><div className="tag-group" key={g.name} role="group" aria-label={g.name+'筛选'}>
              <span className="tag-group-name">{g.name}</span>
              <div className="tag-list">{g.tags.map(tag=><button key={tag} className="tag-chip" aria-pressed={!!sel[g.name]?.includes(tag)}
                onClick={()=>toggleChip(g.name,tag)}>{tag}</button>)}</div>
            </div>)}
          </div>}

          {loading ? <div className="empty-state" role="status">正在加载…</div> :
            (leaving||filtered.length) ? <div className="gallery-grid" key={leaving?'leaving':filterKey} style={{gridTemplateColumns:`repeat(${cols}, minmax(0, 1fr))`}}>
              {(leaving??columns).map((col,ci)=><div className="gallery-col" key={ci}>{col.map(p=><button className={'pose-card'+(leaving?' card-leave':'')} data-pose-id={String(p.id)} ref={revealRef} key={p.id} onClick={e=>{if(!leaving)openPose(p,e.currentTarget)}}>
                <div className="card-image" style={{aspectRatio:String(ratios[imgUrl(p)]||0.75)}}><img src={imgUrl(p)} loading="lazy" alt=""/>{p.pending&&<span className="pending-badge">待上传</span>}</div>
                <div className="card-copy"><h2>{p.title}</h2><p>{p.people} · {p.scene} · {p.mood}</p></div>
              </button>)}</div>)}
            </div> : <div className="empty-state" role="status">{hasFilters?'没有符合条件的姿势':'暂无公开姿势'}</div>}
        </section>
        <footer className="site-note">图片版权归原作者，本站仅作姿势参考整理，不作商用。如需删除请联系小红书 陆汐曦（日常版）642581171</footer>
      </main>
    ) : (
      <main className="page admin-page">
        <div className="admin-head">
          <h1>摄影师工作台</h1>
          {session&&<button className="outline-btn" onClick={logout}><LogOut size={16}/> 退出</button>}
        </div>
        {cloudEnabled&&!session ? (
          <section className="login-panel">
            <form onSubmit={login}>
              <label className="field">邮箱<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
              <label className="field">密码<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label>
              {authError&&<p className="error-text" role="alert">{authError}</p>}
              <button className="primary-btn" disabled={authBusy}><LogIn size={16}/>{authBusy?'正在登录…':'登录'}</button>
            </form>
          </section>
        ) : cloudEnabled&&!isAdmin ? (
          <div className="empty-state"><LockKeyhole size={22} aria-hidden="true"/> 此账号暂未获得管理员权限</div>
        ) : (
          <>
            {preview ? <UploadInvites store={preview.inviteStore} guestUrl="?preview=guest"/>
              : inviteStore&&session&&isAdmin&&<UploadInvites store={inviteStore}/>}
            {!cloudEnabled&&!preview&&<p className="demo-notice">演示模式，刷新后上传内容会清除。</p>}
            <div className="admin-toolbar"><h2>上传图片</h2></div>
            <input ref={fileInput} type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,image/avif" hidden
              onChange={e=>{filesAdded(e.target.files);e.target.value=''}}/>
            <button type="button" className="upload-zone" onClick={()=>fileInput.current?.click()} onDragOver={e=>e.preventDefault()}
              onDrop={e=>{e.preventDefault();filesAdded(e.dataTransfer.files)}}>
              <UploadCloud size={24}/> 选择或拖入图片
            </button>

            {queue.length>0&&<section className="queue-section">
              <div className="queue-head">
                <h3>待处理图片（{queue.length}）</h3>
                <button className="text-btn" disabled={uploading} onClick={clearQueue}>清空列表</button>
              </div>
              <div className="queue-layout">
                <div className="queue-list">
                  {queue.map((item,i)=><button key={item.url} className="queue-item" aria-pressed={i===activeQueue} onClick={()=>setActiveQueue(i)}>
                    <img src={item.url} alt=""/>
                    <span><strong>{item.draft.title||item.file.name}</strong><small>{item.status==='done'?'已上传':item.status==='uploading'?'正在上传…':item.status==='error'?'上传失败':'待上传'}</small></span>
                  </button>)}
                </div>
                <div className="queue-editor">
                  {queue[activeQueue]&&<>
                    <div className="queue-photo"><img src={queue[activeQueue].url} alt="当前待上传图片"/></div>
                    <PoseForm value={queue[activeQueue].draft} onChange={patch=>updateQueue(activeQueue,patch)}/>
                    {queue[activeQueue].error&&<p className="error-text" role="alert">{queue[activeQueue].error}</p>}
                    <div className="queue-nav">
                      <button className="outline-btn" disabled={activeQueue===0} onClick={()=>setActiveQueue(x=>x-1)}><ArrowLeft size={15}/> 上一张</button>
                      <span>{activeQueue+1} / {queue.length}</span>
                      <button className="outline-btn" disabled={activeQueue===queue.length-1} onClick={()=>setActiveQueue(x=>x+1)}>下一张 <ArrowRight size={15}/></button>
                    </div>
                  </>}
                </div>
              </div>
              <div className="queue-footer">
                <button className="primary-btn" disabled={uploading||queue.every(x=>x.status==='done')} onClick={uploadAll}>
                  <UploadCloud size={16}/>{uploading?'正在上传…':'保存并上传全部'}
                </button>
              </div>
            </section>}

            <div className="admin-toolbar library-heading">
              <h2>图库管理</h2>
              <div className="search-wrap"><Search size={17} aria-hidden="true"/>
                <input aria-label="搜索图库" value={adminSearch} onChange={e=>setAdminSearch(e.target.value)} placeholder="搜索图库"/>
              </div>
            </div>
            <div className="admin-library">
              {adminPoses.map(p=><div className="library-item" key={p.id}>
                <img src={imgUrl(p)} alt=""/>
                <div className="library-body">
                  <strong>{p.title}</strong>
                  <span className={p.published?'published':'hidden-status'}>{p.published?'公开':'草稿'}</span>
                </div>
                <div className="library-actions">
                  {iconBtn('编辑 '+p.title,()=>openEdit(p),<Edit3 size={17}/>)}
                  {iconBtn('删除 '+p.title,()=>void deletePose(p),<Trash2 size={17}/>,'danger')}
                </div>
              </div>)}
              {!adminPoses.length&&<div className="empty-state">{adminSearch?'没有匹配的图片':'暂无图片'}</div>}
            </div>
          </>
        )}
      </main>
    )}

    {notice&&<div role="status" className="toast">{notice}</div>}
    {selected&&zoomed&&<ZoomViewer src={imgUrl(selected)} alt={selected.title} onClose={()=>setZoomed(false)}/>}
    {selected&&<div className="modal-backdrop" ref={backdropRef} onMouseDown={e=>{if(e.target===e.currentTarget)closeDetail()}}>
      <div role="dialog" aria-modal="true" aria-labelledby="pose-title" className="pose-modal" ref={modalRef}>
        <button className="modal-close icon-btn" onClick={closeDetail} aria-label="关闭"><X size={21}/></button>
        <button type="button" className="modal-photo" onClick={()=>setZoomed(true)} aria-label="放大查看"><img src={imgUrl(selected)} alt={selected.title}/></button>
        <div className="modal-detail">
          <h2 id="pose-title">{selected.title}</h2>
          <p className="modal-metadata">{selected.people} · {selected.scene} · {selected.mood}</p>
          {selected.description&&<p className="detail-description">{selected.description}</p>}
          {selected.tags.length>0&&<div className="tag-list">{selected.tags.map(t=><span className="tag-chip" key={t}>{t}</span>)}</div>}
          <div className="modal-buttons">
            <button className="primary-btn" onClick={()=>{
              const other=filtered.filter(p=>p.id!==selected.id);
              if(other.length)setSelected(other[Math.floor(Math.random()*other.length)]);
              else flash('当前没有其他姿势');
            }}><Shuffle size={17}/> 再来一张</button>
            <button className="outline-btn" onClick={()=>{
              const copyText=[selected.title,selected.description,selected.tags.map(t=>'#'+t).join(' ')].filter(Boolean).join('\n');
              void navigator.clipboard.writeText(copyText).then(()=>flash('已复制')).catch(()=>flash('复制失败，请检查浏览器权限'));
            }}><Copy size={16}/> 复制描述</button>
          </div>
        </div>
      </div>
    </div>}
    {editing&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setEditing(null)}}>
      <div role="dialog" aria-modal="true" aria-labelledby="edit-title" className="edit-modal">
        <div className="edit-head">
          <h2 id="edit-title">编辑姿势</h2>
          {iconBtn('关闭',()=>setEditing(null),<X size={20}/>)}
        </div>
        <img className="edit-preview" src={imgUrl(editing)} alt={editing.title}/>
        <PoseForm value={draft} onChange={patch=>setDraft(v=>({...v,...patch}))}/>
        <div className="edit-actions">
          <button className="outline-btn" onClick={()=>setEditing(null)}>取消</button>
          <button className="primary-btn" onClick={()=>void saveEdit()}><Check size={17}/> 保存</button>
        </div>
      </div>
    </div>}
  </div>
)}
function parseTags(input:string){return [...new Set(input.split(/[,，、\n#]+/).map(t=>t.trim()).filter(Boolean))]}
function PoseForm({value,onChange}:{value:Draft;onChange:(patch:Partial<Draft>)=>void}){return <div className="pose-form"><label className="field full"><span>姿势标题 <b>*</b></span><input maxLength={100} value={value.title} onChange={e=>onChange({title:e.target.value})}/></label><div className="form-grid"><label className="field"><span>人数</span><select value={value.people} onChange={e=>onChange({people:e.target.value})}>{options.people.map(x=><option key={x}>{x}</option>)}</select></label><label className="field"><span>场景</span><select value={value.scene} onChange={e=>onChange({scene:e.target.value})}>{options.scene.map(x=><option key={x}>{x}</option>)}</select></label><label className="field"><span>氛围</span><select value={value.mood} onChange={e=>onChange({mood:e.target.value})}>{options.mood.map(x=><option key={x}>{x}</option>)}</select></label><label className="field"><span>显示状态</span><select value={value.published?'yes':'no'} onChange={e=>onChange({published:e.target.value==='yes'})}><option value="yes">公开</option><option value="no">草稿</option></select></label></div><label className="field full"><span>姿势动作描述</span><textarea rows={4} value={value.description} onChange={e=>onChange({description:e.target.value})}/></label><label className="field full"><span>自定义标签 </span><input value={value.tags} onChange={e=>onChange({tags:e.target.value})} placeholder="用逗号或顿号分隔"/></label></div>}

function Site() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);

  if (hash === '#upload' || hash.startsWith('#upload=')) {
    const endpoint = envUrl ? new URL('/functions/v1/pose-invite-upload', envUrl).href : '';
    return (
      <GuestAccess key={hash} initialCode={hash.slice(8)} galleryHref={window.location.pathname}
        verify={code=>verifyCloudInvite(endpoint, code)}>
        {token=><GuestUpload token={token} endpoint={endpoint}/>}
      </GuestAccess>
    );
  }
  return <App/>;
}

const root = createRoot(document.getElementById('root')!);

async function start() {
  if (import.meta.env.DEV && previewMode) {
    if (previewMode === 'guest') {
      const { PreviewGuest } = await import('./preview-guest');
      const hash = window.location.hash;
      root.render(<React.StrictMode><PreviewGuest initialCode={hash.startsWith('#upload=') ? hash.slice(8) : ''}/></React.StrictMode>);
    } else {
      const preview = await import('./preview-data');
      root.render(<React.StrictMode><App preview={preview}/></React.StrictMode>);
    }
    return;
  }

  root.render(<React.StrictMode><Site/></React.StrictMode>);
}

void start();
