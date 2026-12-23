# YourPuppy

一个只给 Android 用的陪伴类小 App。主人和小狗两个角色，可以绑定、聊天、发动态、看状态、用金币兑换商店里的奖励；另外带一个网页管理后台。

前端是 React + Capacitor，后端是 Node.js + SQLite，图片和视频存在服务器本地目录。项目以 AGPL-3.0 开源，可以自己部署。

[下载 APK](https://github.com/YiDiandianBL/YourPuppy/raw/main/YourPuppy.apk) · [最新版本](https://github.com/YiDiandianBL/YourPuppy/releases) · [部署文档](docs/DEPLOY.md)

> 仓库里没有预置任何可用服务器。APK 第一次打开会让你填自己的服务器地址，账号、聊天、图片和视频都只存在那台服务器上。

## 界面

截图来自本地演示数据库和合成测试账号，不是真实用户。

| 主人端 | 小狗端 |
| --- | --- |
| <img src="docs/screenshots/owner-home.png" width="280" alt="主人首页"> | <img src="docs/screenshots/puppy-home.png" width="280" alt="小狗首页"> |

| 团体动态 | 聊天引用 |
| --- | --- |
| <img src="docs/screenshots/feed.png" width="280" alt="团体动态"> | <img src="docs/screenshots/chat-quote.png" width="280" alt="聊天引用回复"> |

| 聊天发送视频 |
| --- |
| <img src="docs/screenshots/chat-video.png" width="280" alt="聊天发送视频"> |

| 小狗商店 | 我的 |
| --- | --- |
| <img src="docs/screenshots/store.png" width="280" alt="小狗商店"> | <img src="docs/screenshots/profile.png" width="280" alt="个人资料"> |

兑换券的票夹与检票动画（先亮商品名 → 撕下票根 → 盖上狗爪印）：

| 小狗的票夹 | 检票：亮出商品名 | 检票：撕下票根 |
| --- | --- | --- |
| <img src="docs/screenshots/ticket-wallet.png" width="240" alt="小狗的票夹"> | <img src="docs/screenshots/ticket-tear-name.png" width="240" alt="检票动画：亮出商品名"> | <img src="docs/screenshots/ticket-tear-pull.png" width="240" alt="检票动画：撕下票根"> |

| 检票：盖上爪印 |
| --- |
| <img src="docs/screenshots/ticket-tear-stamp.png" width="240" alt="检票动画：盖上小狗爪印"> |

第一次打开时需要填写服务器，登录页也可以随时重新配置：

| 第一次打开：连接你的服务器 | 登录页：重新配置服务器 |
| --- | --- |
| <img src="docs/screenshots/connect-server.png" width="280" alt="连接服务器"> | <img src="docs/screenshots/login-reset-server.png" width="280" alt="登录页重新配置服务器"> |

## 功能

- 主人 / 小狗双角色注册、登录，主人可以绑定多只小狗
- 私聊和团体频道，支持文字、图片、视频（MP4 / WebM，单个不超过 50MB），2.0.1 起支持引用某条消息单独回复
- 团体动态、评论、点赞、状态
- 主人给小狗加币 / 扣币，小狗用币兑换商店奖励
- 2.0.4 起兑换券有完整闭环：待使用 / 已使用 / 已取消，主人确认使用后播撕票根 + 狗爪印动画，小狗端同步；主人取消会全额退币
- 商店支持库存和每人限兑；库存为 0 显示“已售罄”但不自动下架
- 空白包登录页可以随时“重新配置服务器”，回到填写服务器地址的页面
- 举报、拉黑、账号注销冷静期
- 管理后台：公告、账号、举报、反馈、备份
- 离线可看：打开过的会话、文字、评论、看过的图片、播放过的视频，以及首页、成员、金币、商店、我的页面上次内容
- 断网只读：加币、兑换、改资料、举报、拉黑会禁用；已读状态先记在本地，联网后同步；网络失败有横幅可重试
- 图片和视频需要登录后带 token 拉取，不提供公开 URL
- Android 端从 GitHub 检查更新（只在发布版 APK 内生效）

没有网页用户端。除了管理后台，用户只能从 Android App 进入。

## 自己部署

下面是最省事的 Docker Compose 方式。需要一台有公网 IP 的 Linux 服务器，建议 1 核 2G 内存、20G 硬盘，Ubuntu 22.04 或 24.04。

### 1. 准备域名

没有域名也能先用 IP 跑 HTTP，但聊天内容不加密，只适合自己测试。

有域名的话，到域名服务商添加一条 A 记录：

- 主机记录：`@`
- 记录类型：`A`
- 记录值：你的服务器公网 IP

等几分钟，用 `ping 你的域名` 能看到服务器 IP 就算生效。

如果域名前面套了 Cloudflare，先关掉橙色小云朵（改成 DNS only），否则 Caddy 申请证书可能失败。证书签发成功后再决定要不要开代理。

### 2. 登录服务器，装 Docker

用 SSH 登录服务器。下面的命令用 root 执行；如果是普通用户，在命令前加 `sudo`。

```bash
apt update
apt install -y git curl
curl -fsSL https://get.docker.com | sh
```

装完后确认：

```bash
docker --version
docker compose version
```

### 3. 下载项目

```bash
git clone https://github.com/YiDiandianBL/YourPuppy.git
cd YourPuppy
```

### 4. 改配置

```bash
cp .env.example .env
nano .env
```

至少要改两项：

```env
APP_DOMAIN=你的域名
ADMIN_PASSWORD=change-this-password
```

生成随机密码可以用：

```bash
openssl rand -hex 24
```

把输出复制到 `ADMIN_PASSWORD`。这个密码是管理后台的登录密码，不要用示例值。

`CLIENT_KEY` 可以先留空。它的作用只是让普通浏览器直接调接口时被挡一下，不是安全边界，也不能代替登录。

保存：`Ctrl + O`，回车，`Ctrl + X`。

### 5. 启动

```bash
docker compose up -d --build
```

第一次会下载镜像、装依赖、构建，通常要几分钟。看状态：

```bash
docker compose ps
```

两个服务都显示 `running` 后，检查健康接口：

```bash
curl http://127.0.0.1/api/health
```

看到 `{"ok":true}` 之类的返回就说明后端起来了。然后用浏览器打开：

- App 服务器地址：`https://你的域名`
- 管理后台：`https://你的域名/admin`
- 健康检查：`https://你的域名/api/health`

Caddy 会自动申请 HTTPS 证书。第一次打开可能要等十几秒。

### 6. 在 App 里连接

1. 从[仓库根目录](https://github.com/YiDiandianBL/YourPuppy/raw/main/YourPuppy.apk)或 [Releases](https://github.com/YiDiandianBL/YourPuppy/releases) 下载 APK。
2. 安装时 Android 会提示“未知来源”，允许当前浏览器或文件管理器安装。
3. 打开 App，填服务器地址。只填根地址，不要带 `/api`：
   - `https://你的域名`
   - 没有 HTTPS 时填 `http://你的服务器IP`
4. 如果填的是 `http://`，App 会显示明文传输风险，勾选确认后才能继续。
5. 注册第一个主人账号，再注册小狗账号，用账户名互相绑定。

### 只有 IP、没有域名

把 `.env` 里的 `APP_DOMAIN` 改成：

```env
APP_DOMAIN=:80
```

然后重新启动：

```bash
docker compose up -d --build
```

App 里填 `http://你的服务器IP`。管理后台是 `http://你的服务器IP/admin`。

这种方式不加密，只建议内网或临时测试。正式给多人用请配 HTTPS。

## 日常使用

### 管理后台

地址是 `https://你的域名/admin`，密码是 `.env` 里的 `ADMIN_PASSWORD`。

后台可以看账号、处理举报、看意见反馈、发公告、导出备份。忘记密码时，改 `.env` 里的 `ADMIN_PASSWORD`，然后：

```bash
docker compose up -d
```

### 备份

数据库、图片和视频都在 Docker volume `yourpuppy_puppy-data` 里。升级或迁移前先备份：

```bash
docker run --rm \
  -v yourpuppy_puppy-data:/data \
  -v "$PWD":/backup \
  alpine tar czf /backup/puppy-backup-$(date +%F).tar.gz -C /data .
```

备份文件会出现在当前目录，名字类似 `puppy-backup-2026-12-16.tar.gz`。里面是数据库、图片和视频，按敏感数据保管。

管理后台的 JSON 备份/导入也包含图片和视频，导入请求上限为 256MB；备份更大时请用上面的数据目录整体备份与恢复。

### 升级

```bash
cd YourPuppy
git pull
docker compose up -d --build
```

数据在 volume 里，不会被覆盖。数据库结构有变化时服务端会自动迁移。

### 换服务器

1. 在旧服务器按上面的命令备份。
2. 在新服务器装 Docker、拉代码、配好 `.env`。
3. 先启动一次，让 volume 创建出来。
4. 停掉 app，把备份解压进 volume，再启动。

```bash
docker compose stop app
docker run --rm \
  -v yourpuppy_puppy-data:/data \
  -v "$PWD":/backup \
  alpine sh -c "rm -rf /data/* && tar xzf /backup/puppy-backup-2026-12-16.tar.gz -C /data"
docker compose start app
```

最后在 App 的“我的 → 服务器设置”里改成新地址。旧服务器的数据不会自动删除。

## App 更新

发布版 APK 会读取仓库根目录的 `latest.json`，检查 GitHub 上有没有新版本。发现新版本时会在 App 内提示，下载后交给 Android 安装器，不能静默安装。

国内访问 GitHub 可能不稳定。如果检查更新失败，不影响正常使用，可以手动到 Releases 下载。

如果你自己重新签名打包，签名和发布版 APK 不一样，Android 不允许覆盖安装。这种情况需要先卸载旧版再装，应用内更新也会因为签名不同而安装失败。

## 不用 Docker

Docker 最省事。如果服务器上已经有 Node.js 22、Nginx 或 Caddy，也可以直接跑 Node 服务，具体步骤见 [docs/DEPLOY.md](docs/DEPLOY.md)。

## 环境变量

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `ADMIN_PASSWORD` | 是 | 管理后台密码，建议 20 位以上随机字符串；不设置会拒绝启动 |
| `APP_DOMAIN` | Compose 必填 | Caddy 使用的域名；`:80` 表示纯 HTTP |
| `CLIENT_KEY` | 否 | 客户端标识；填了以后 App 要填同样的值。只挡普通浏览器，不是安全边界 |
| `SOURCE_URL` | 否 | 管理后台页脚的开源代码地址，可以改成你自己的 fork |
| `PORT` | 否 | 服务端口，Compose 内固定 8080 |
| `DB_FILE` | 否 | SQLite 路径，默认 `/data/puppy.db` |
| `MEDIA_DIR` | 否 | 图片、视频目录，默认 `/data/media` |
| `APK_DIR` | 否 | APK 与 `version.json` 目录，默认 `/data/apk` |
| `STATIC_DIR` | 否 | 管理后台静态文件目录，默认 `/app/dist` |
| `ALLOW_IMPORT` | 否 | 是否允许导入备份，默认 `0` |
| `MIGRATE_MEDIA` | 否 | 启动时把历史 data URL 图片迁到文件，默认开启 |

## 本地开发

要求 Node.js 22+。

```bash
npm install
npm run dev          # 前端开发服务器
npm run server       # 后端，默认 23872
```

前端默认把 `/api` 代理到 `http://127.0.0.1:23872`。

```bash
npm run typecheck
npm test             # 前端 128 项
npm run test:api     # 后端 52 项
```

## 自己构建 APK

只建议需要改代码的人做。要求 JDK 21、Android SDK，并设置 `JAVA_HOME`、`ANDROID_HOME`（或在 `android/local.properties` 写 `sdk.dir`）。

先生成自己的签名：

```bash
keytool -genkeypair -v -keystore android/yourpuppy-release.keystore \
  -alias yourpuppy -keyalg RSA -keysize 2048 -validity 10000
```

创建 `android/keystore-open.properties`（不要提交）：

```properties
storeFile=../yourpuppy-release.keystore
storePassword=你的密码
keyAlias=yourpuppy
keyPassword=你的密码
```

构建：

```bash
PUPPY_KEYSTORE_PROPERTIES=android/keystore-open.properties \
node scripts/build-android.mjs yourpuppy
```

产物是 `release/YourPuppy-v2.0.1.b.apk`。构建脚本会先构建前端，再同步 Capacitor 工程，最后调用 Gradle。

## 目录

```
src/                 React 前端
server/              Node.js API、SQLite、媒体存储
android/             Capacitor Android 工程
public/admin.html    管理后台（单文件）
Dockerfile           Node 运行镜像
docker-compose.yml   App + Caddy
Caddyfile            HTTPS 反向代理
docs/DEPLOY.md       不用 Docker 的部署方式
docs/screenshots/    界面截图
```

## 安全说明

- 没有端到端加密。服务器管理员能读到聊天、图片和视频，请只部署在自己信任的机器上。
- 发布版 APK 允许 `http://`，但会显示风险提示；公网使用请配 HTTPS。
- `CLIENT_KEY` 只能挡住不会伪造请求头的普通浏览器，不能当作鉴权。
- `ADMIN_PASSWORD` 必须改成长随机密码。
- 备份文件包含数据库、图片和视频，请按敏感数据保管。
- 图片和视频通过 App 带 token 拉取，不提供公开 URL；服务器文件系统本身仍应限制访问权限。

## 反馈

App 内没有意见反馈入口。有问题到 X 私信 [@Yi_DiandianBL](https://x.com/Yi_DiandianBL)。

## 许可证

[AGPL-3.0](LICENSE)。如果你修改后作为网络服务提供，需要按 AGPL 向用户提供对应源码。
