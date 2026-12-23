# 不用 Docker 的部署方式

这条路适合已经有一台 Linux 服务器、也熟悉 Node.js 的人。如果服务器上还没有 Node，直接用 README 里的 Docker Compose 方式，少踩很多环境问题。

下面以 Debian/Ubuntu、Node.js 22、域名 `puppy.example.com` 为例。把域名、路径和密码换成你自己的。

## 1. 准备运行用户和目录

```bash
sudo useradd --system --create-home --shell /usr/sbin/nologin puppy
sudo mkdir -p /opt/puppy /opt/puppy/data/media /opt/puppy/apk /opt/puppy/public
sudo chown -R puppy:puppy /opt/puppy
```

## 2. 放代码

```bash
sudo -u puppy git clone https://github.com/YiDiandianBL/YourPuppy.git /opt/puppy/app
cd /opt/puppy/app
sudo -u puppy npm ci --omit=dev
sudo -u puppy cp public/admin.html public/icons.svg /opt/puppy/public/
```

服务端只依赖 `server/`、`public/admin.html` 和 `node_modules`，不需要构建前端网页。

## 3. 配置环境变量

```bash
sudo -u puppy cp .env.example /opt/puppy/app/.env
sudo -u puppy nano /opt/puppy/app/.env
```

至少设置：

```env
ADMIN_PASSWORD=change-this-to-a-long-random-password
SOURCE_URL=https://github.com/YiDiandianBL/YourPuppy
```

`CLIENT_KEY` 可留空；留空时服务端不校验客户端标识。意见反馈只写入当前实例的数据库，不需要额外的回传密钥。

## 4. systemd

创建 `/etc/systemd/system/puppy.service`：

```ini
[Unit]
Description=YourPuppy API
After=network.target

[Service]
Type=simple
User=puppy
Group=puppy
WorkingDirectory=/opt/puppy/app
EnvironmentFile=/opt/puppy/app/.env
Environment=NODE_ENV=production
Environment=PORT=23872
Environment=DB_FILE=/opt/puppy/data/puppy.db
Environment=MEDIA_DIR=/opt/puppy/data/media
Environment=APK_DIR=/opt/puppy/apk
Environment=STATIC_DIR=/opt/puppy/public
Environment=ALLOW_IMPORT=0
Environment=MIGRATE_MEDIA=1
ExecStart=/usr/bin/node server/index.mjs
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/opt/puppy/data /opt/puppy/apk

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now puppy
sudo systemctl status puppy
curl http://127.0.0.1:23872/api/health
```

## 5. 反向代理

### Caddy

```caddyfile
puppy.example.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:23872
}
```

### Nginx

```nginx
server {
    listen 80;
    server_name puppy.example.com;

    client_max_body_size 64m;

    location / {
        proxy_pass http://127.0.0.1:23872;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 300s;
    }
}
```

用 certbot 申请证书：

```bash
sudo certbot --nginx -d puppy.example.com
```

## 6. 首次使用

1. 浏览器打开 `https://puppy.example.com/admin`，用 `ADMIN_PASSWORD` 登录。
2. 手机安装 APK，首次启动填写 `https://puppy.example.com`。
3. 注册第一个账号。第一个账号通常是主人，再注册小狗账号并绑定。

## 7. 备份与恢复

备份：

```bash
sudo systemctl stop puppy
sudo tar czf /root/puppy-backup-$(date +%F).tar.gz -C /opt/puppy data apk
sudo systemctl start puppy
```

恢复：

```bash
sudo systemctl stop puppy
sudo rm -rf /opt/puppy/data /opt/puppy/apk
sudo tar xzf /root/puppy-backup-YYYY-MM-DD.tar.gz -C /opt/puppy
sudo chown -R puppy:puppy /opt/puppy/data /opt/puppy/apk
sudo systemctl start puppy
```

数据库、图片和视频都是敏感数据，备份文件不要放到公开目录。

## 8. 升级

```bash
cd /opt/puppy/app
sudo -u puppy git pull
sudo -u puppy npm ci --omit=dev
sudo -u puppy cp public/admin.html public/icons.svg /opt/puppy/public/
sudo systemctl restart puppy
```

升级前先备份。数据库结构由服务端启动时自动迁移，迁移是向前兼容的；不要用旧代码打开新数据库。

## 9. 常见问题

**启动时报“缺少 ADMIN_PASSWORD”**  
`.env` 没有被 systemd 读到，或 `ADMIN_PASSWORD` 为空。检查 `EnvironmentFile` 路径和文件权限。

**App 提示 403“请升级到最新版”**  
服务端设置了 `CLIENT_KEY`，但 App 的“服务器设置”里没有填同样的值。

**图片或视频上传 413**

Nginx `client_max_body_size` 太小；视频最大 50MB，建议调到 64m 或更大。

**管理后台打不开**  
确认 `STATIC_DIR` 指向包含 `admin.html` 的目录，并且进程用户有读权限。
