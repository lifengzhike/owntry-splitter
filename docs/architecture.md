# 小程序 + 本地 Playwright Agent 架构

## 目标

构建一个内部使用的自动填表工具：微信小程序作为控制台，本地 Node Agent 作为执行端，用 Playwright 打开腾讯文档、金山文档/WPS 等在线收集表，按小红书达人资料自动填写。

## 边界

- 小程序不直接控制第三方网页 DOM。
- 本地 Agent 默认只填写不提交。
- 身份证号、手机号、微信号等隐私字段必须经过授权。
- 登录、验证码、权限、截止日期、字段歧义会暂停。

## 模块

- `src/core/planner.js`：字段归一化和填写计划生成。
- `src/agent/task.js`：任务报告生成。
- `src/agent/platform.js`：平台识别。
- `src/agent/fieldExtractor.js`：浏览器页面字段抽取。
- `src/agent/formFiller.js`：Playwright 填写执行器。
- `src/server.js`：本地 HTTP API。
- `src/cli.js`：命令行入口。
- `miniprogram/`：微信小程序控制台。

## API

- `GET /api/health`
- `POST /api/tasks/dry-run`
- `POST /api/tasks/run`

## 当前实现说明

当前版本优先打通 MVP：字段计划、隐私拦截、预算规则、小程序到本地 Agent 通信、CLI dry-run、Playwright 执行入口。复杂自定义控件的点击策略后续按真实表单样本继续增强。
