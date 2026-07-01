# 小红书达人表单自动填写 Agent

这是一个“微信小程序控制台 + 本地 Playwright Agent”的原型项目，用于填写腾讯文档、金山文档/WPS 等在线收集表里的小红书达人报名字段。

## 能做什么

- 小程序负责录入达人资料、表单链接、隐私授权和任务状态查看。
- 本地 Agent 负责识别字段、生成填写计划、打开浏览器并填写页面。
- 默认只填写不提交，遇到隐私、身份证、预算超出、字段缺失会暂停。

## 运行核心测试

```bash
npm test
```

如果你的系统没有全局 Node，可使用 Codex 内置 Node：

```bash
/Users/guichuyang/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node --test tests/*.test.js
```

## Dry-run 计划

```bash
npm run cli -- --task examples/task.sample.json
```

Dry-run 不需要 Playwright，也不会打开浏览器。

## 启动本地 Agent

```bash
npm install
npm run start
```

服务地址：

```text
http://127.0.0.1:8787
```

如果要用微信开发者工具或真机访问电脑上的 Agent，可以监听局域网地址：

```bash
HOST=0.0.0.0 PORT=8787 npm run start
```

然后在小程序的“本地 Agent”里填写电脑局域网 IP，例如：

```text
http://192.168.1.20:8787
```

接口：

- `GET /api/health`
- `POST /api/tasks/dry-run`
- `POST /api/tasks/run`

## 真实填写

```bash
npm run cli -- --task examples/task.sample.json --run
```

真实填写需要 Playwright。默认 `headless: false`，浏览器会打开，且默认不会提交。

## 登录态

真实填写会使用持久化浏览器用户目录：

```text
work/playwright-profile/default
```

第一次启动填写时，如果腾讯文档或金山文档要求登录，请在弹出的浏览器里手动完成登录。登录后的 cookie 会保存在这个目录里，后续再次点击“启动填写”会复用同一个登录态。

同一个 Agent 服务进程会复用已经打开的浏览器窗口。请不要反复关闭浏览器；登录完成后回到小程序再点“启动填写”即可。

如果要换账号，可以关闭浏览器、停止 Agent，删除 `work/playwright-profile/default`，再重新启动填写并登录新账号。

## 小程序目录

小程序代码在 `miniprogram/`。开发者工具里导入该目录即可调试。真机环境访问本地 Agent 时，通常需要通过局域网 IP、HTTPS 代理或调试白名单处理。

## 百度云部署

云端部署建议使用“HTTPS 域名 + Nginx 反向代理 + Node Agent + Playwright Chromium”的结构：

```text
微信小程序 -> HTTPS 域名 -> Nginx -> 127.0.0.1:8787 -> Node Agent -> Playwright
```

### 1. 安装运行环境

在百度云服务器上安装 Node.js 20+，然后部署项目：

```bash
git clone <你的仓库地址>
cd owntry-splitter
npm install
npx playwright install chromium
```

如果服务器是最小化 Linux，还需要安装 Chromium 依赖，可先尝试：

```bash
npx playwright install-deps chromium
```

### 2. 配置安全环境变量

云端必须配置 `AGENT_TOKEN`，小程序请求时会通过 `Authorization: Bearer <token>` 传给后端。

```bash
export HOST=127.0.0.1
export PORT=8787
export CLOUD_MODE=1
export AGENT_TOKEN="换成一段足够长的随机密钥"
npm run start
```

`CLOUD_MODE=1` 会启用云端保护：

- 忽略前端传入的 `userDataDir`
- 将非法 `profileName` 归一为 `default`
- 默认使用 headless 浏览器
- 只允许访问白名单表单域名

默认允许的表单域名：

```text
docs.qq.com
f.wps.cn
kdocs.cn
www.kdocs.cn
wps.cn
www.wps.cn
jinshuju.net
www.jinshuju.net
```

如需覆盖：

```bash
export ALLOWED_FORM_HOSTS="docs.qq.com,f.wps.cn,kdocs.cn"
```

### 3. Nginx 反向代理

小程序正式环境不能请求 `http://127.0.0.1:8787`，需要 HTTPS 域名。Nginx 示例：

```nginx
server {
  listen 443 ssl;
  server_name api.example.com;

  ssl_certificate /etc/nginx/ssl/api.example.com.pem;
  ssl_certificate_key /etc/nginx/ssl/api.example.com.key;

  location / {
    proxy_pass http://127.0.0.1:8787;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

然后在微信公众平台后台把 `https://api.example.com` 加到小程序 request 合法域名。

### 4. systemd 常驻运行

可以创建 `/etc/systemd/system/xhs-form-agent.service`：

```ini
[Unit]
Description=Xiaohongshu Form Agent
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/owntry-splitter
Environment=HOST=127.0.0.1
Environment=PORT=8787
Environment=CLOUD_MODE=1
Environment=AGENT_TOKEN=换成一段足够长的随机密钥
ExecStart=/usr/bin/npm run start
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

启动：

```bash
sudo systemctl daemon-reload
sudo systemctl enable xhs-form-agent
sudo systemctl start xhs-form-agent
sudo systemctl status xhs-form-agent
```

### 5. 云端登录态

腾讯文档、金山文档可能要求登录。云服务器上有三种方式：

1. 在服务器安装桌面/VNC/noVNC，第一次由人工打开 Playwright 浏览器完成登录。
2. 在本地登录后，把 `work/playwright-profile/default` 上传到服务器相同目录。
3. 仅 dry-run 不需要登录，但真实填写通常需要可用登录态。

不要把 QQ/微信密码写入代码或环境变量；遇到验证码、扫码、权限校验时应人工处理。

### 6. 小程序配置

小程序页面的“Agent 服务”填写：

```text
https://api.example.com
```

“Agent Token”填写服务器上的 `AGENT_TOKEN`。本地调试没有配置 `AGENT_TOKEN` 时可以留空。
