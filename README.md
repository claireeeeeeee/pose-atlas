# Pose Atlas · 摄影姿势灵感簿

一个可部署的摄影参考图库。**公开客妹页面**可以按人数、场景、氛围、自由标签和搜索文字筛选，也可以随机抽姿势；**摄影师后台**支持管理员登录、一次上传多张参考图、逐张编辑标签/标题/描述、公开/隐藏、后续修改及删除。

## 两种运行模式

- **演示模式**：没有填写 Supabase 环境变量时，默认显示几张*示意素材（并非你的实际摄影作品）*；在后台可以尝试上传和编辑，但上传图片仅保存在当前页面内存，**刷新就消失**。
- **正式云端模式**：设置正确的 Supabase 配置后，读取数据库和云端 Storage；**不会加载演示图**；公开页只会显示 `published = true` 的作品。

## 1. 本地启动

需要 Node.js 22 或更高版本，在项目目录运行：

```bash
npm ci
npm run dev
```

要连接云端，在首次配置时将 `.env.example` 复制为 `.env.local` 并填写公开客户端配置。没有配置时会启动演示模式。

### 三个本地预览版本

运行 `npm run dev -- --host 127.0.0.1` 后，打开终端显示的本地地址并加上 `/preview.html`。

- 三个版本都连线上 Supabase，显示真实图库（读取 `.env.local`）。
- 客妹版 = `./`，合作版 = `./#upload`（要输入真实邀请码），管理版 = `./#admin`（管理员登录后，编辑、删除、上传都会直接改线上）。
- 旧的离线沙盒仍可用 `/?preview=gallery|guest|admin` 打开（示例图，测试码 `POSE-DEMO`，不写线上）。
- 三个版本都支持电脑、平板和手机尺寸。预览页只在开发服务器打开。

## 2. 创建云端服务

1. 已使用现有 Supabase 项目 `qegkgtkknxyzvqewxviv`，无需重新创建项目。
2. 这套 SQL 已应用到现有项目，数据库表、图片存储桶和权限政策已完成配置。不要重复运行初始化 SQL。
3. 打开 **Authentication → Users**，使用 Dashboard 的 **Add user** 新增你的管理员邮箱与密码，确保邮箱已确认（或者用正常邀请流程）。复制该用户的 **UUID**。
4. 在 SQL Editor 运行下面命令，把 UUID 换成你自己的（不要使用你的邮箱做 UUID）：

   ```sql
   insert into public.admin_users (user_id) values ('你的-Auth-User-UUID');
   ```

5. 在 **Project Settings → API**（新界面也可能是 **Connect / API Keys**）中找到 Project URL 和 **publishable / anon key**。填入 `.env.local`：

   ```env
   VITE_SUPABASE_URL=https://你的项目.supabase.co
   VITE_SUPABASE_ANON_KEY=你的-publishable-或-anon-key
   ```

6. 重启 `npm run dev`，打开 `/#admin` 并使用管理员邮箱和密码登录，然后上传图片。

**安全提示：**前端只能使用 Supabase 的 publishable/anon key，**绝对不能**使用 `service_role` 或 secret key。管理权限由 SQL 中的 RLS 限制给 `admin_users` 表中的用户。协作者凭邀请链接只能提交草稿。公开 bucket 里的图片 URL 可以被任何知道 URL 的人访问，因此**“隐藏”只是不显示在图库，不代表真正私密**。请勿在该 bucket 上传隐私照片或未获授权的图片。

## 3. 使用 GitHub Pages 发布（正式选用方案）

本站的 GitHub 仓库是 [claireeeeeeee/pose-atlas](https://github.com/claireeeeeeee/pose-atlas)。公开图库和管理后台分别位于 [网站首页](https://claireeeeeeee.github.io/pose-atlas/) 和 [管理后台](https://claireeeeeeee.github.io/pose-atlas/#admin)。

项目已包含 `.github/workflows/deploy-pages.yml`，会在 `main` 分支推送后构建 Vite 网站并发布。当前仓库已启用 GitHub Actions 发布，并配置 Supabase 的公开客户端变量。朋友可以从 [合作上传](https://claireeeeeeee.github.io/pose-atlas/#upload) 输入邀请码。下列步骤供在另一个仓库首次部署时参考。

1. 使用**你自己的 GitHub 账号**新建公开仓库，名字必须是 `pose-atlas`（不要选择课程组织的仓库）。
2. 将本项目的**文件内容**上传到仓库根目录；不要把外层 `pose-atlas/` 文件夹当成仓库根目录，也不要上传 `.env.local`。可使用 GitHub 网页的 **Add file → Upload files**。
3. 仓库 `Settings → Pages → Build and deployment → Source` 选择 **GitHub Actions**。
4. 仓库 `Settings → Secrets and variables → Actions → Variables` 创建：
   - `VITE_SUPABASE_URL` = `https://你的项目.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = Supabase **publishable/anon key**（不是 secret/service_role key）
5. 到 `Actions` 中查看 **Deploy Pose Atlas to GitHub Pages** 工作流；如果在添加变量之前已触发首次部署，请通过 **Run workflow** 重新部署，确保静态页面内嵌最新的公开配置。
6. 成功后把 `https://你的用户名.github.io/pose-atlas/` 发给客妹。你自己的管理后台链接是 `https://你的用户名.github.io/pose-atlas/#admin`。

注意：GitHub Pages 不运行服务器代码。网站前端直接调用 Supabase（Auth、Database、Storage）。变量不配置时只会显示演示模式，上传不会持久保存。GitHub Pages 公开仓库和部署权限受 GitHub 账号套餐与组织政策影响。

GitHub Pages 的部署须先建立仓库且设置 Pages 来源。GitHub 和 Supabase 是两个独立服务：**提交代码不会自动创建 Supabase 项目**。

## 4. 日常操作

- 后台登录 → 点击图片上传框或拖拽图片 → 左侧切换每张缩略图 → 右侧分别填写人数、场景、氛围、动作描述与标签 → 点击「保存并上传全部」。
- 已上传的图片可以在「图库管理」逐张编辑或删除。
- 关闭「公开给客妹」后，图片不会出现在公开图库；管理员仍能在后台编辑。
- 客妹无需注册，也不能访问修改功能。
- 支持移动端浏览；可以直接分享公开链接。
- 在后台展开「邀请朋友上传」，填写备注并生成邀请。可以复制邀请码给朋友，由她在「合作上传」入口填写；也可以复制链接，打开后自动填入邀请码。邀请有效 7 天，可以随时撤销。通过验证后可上传，管理员在「图库管理」中审核并公开图片。
- 邀请码和链接只在生成时显示。请私下分享，因为拿到有效邀请码的人可以提交图片。

## 已实现 / 尚待增强

已实现：批量上传、逐图标签、管理员登录、公开和隐藏、分类筛选、多标签组合、关键词搜索、随机姿势、动作细节、响应式布局、数据库安全策略。

后续可增强：批量给多张图片套同一组标签、拖拽排序、多个姿势收藏夹、图片自动压缩、HEIC/HEIF 转换、内容审核、参考图来源署名、客妹收藏清单、图片分组与更多随机抽选规则。当前没有完成这些功能。

## 隐私与图片版权

仅上传自己拍摄的或已获得在线展示许可的图片；从网络找的参考图需要确认是否允许转载。你的客妹能看到公开照片，也可能保存图片。针对私人客片，使用单独的私有存储桶和签名链接而不是当前公开图库方案。

## 当前云端连接状态（2026-12-06）

- 已复用项目：`qegkgtkknxyzvqewxviv`，未创建额外收费项目。
- `public.poses`、`public.admin_users` 及 `pose-images` 已创建并通过 SQL 查询核验。
- 管理员已配置。邀请上传使用 `supabase/migrations/` 中的邀请表和 `pose-invite-upload` Edge Function；在新项目部署时需先应用基础 SQL，再应用邀请迁移并部署该函数。
- GitHub 仓库的 Actions Variables 已设置现有项目的公开 URL 和 **publishable** API key。
