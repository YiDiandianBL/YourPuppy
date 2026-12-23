# Material 3 Expressive · Puppy Pop

YourPuppy 的界面使用 Material 3 Expressive 的设计语言：夸张但清晰的字号层级、高饱和的 tonal 色块、大圆角、胶囊形按钮，以及有弹性的按压与导航反馈。主题名为 **Puppy Pop**，围绕「橘猫主人 × 小柴」的轻松陪伴感展开。

## 色彩

主题从橘色种子生成，同时保留紫丁香与青柠作为表达型辅助色。所有正文与按钮组合均按 WCAG AA 检查。

| 角色 | 色值 | 用法 |
| --- | --- | --- |
| primary / on-primary | `#A63A0C` / `#FFFFFF` | 主按钮、选中导航、钱包等主视觉 |
| primary-container / on-primary-container | `#FFDBCB` / `#3A0B00` | 主色浅底、加币操作、提示块 |
| secondary / secondary-foreground | `#E9DDFF` / `#23124E` | 绑定、状态、发布卡片等紫丁香表达块 |
| tertiary-container / on-tertiary-container | `#D6F2A3` / `#142100` | 待处理、奖励、成功状态 |
| brand-orange / on-brand-orange | `#FF6B35` / `#2B0C01` | 品牌强调、太阳放射、选中点 |
| surface / on-surface | `#FFF8F4` / `#231A16` | 页面底色与主文字 |
| surface-container-* | `#FFF2EB` … `#F0DFD5` | 卡片、输入框、悬浮导航等层级 |
| error / error-container | `#BA1A1A` / `#FFDAD6` | 危险操作、失败状态与未读数字 |

额外的 `sky`、`blush`、`lemon`、`mint` 容器色用于快捷入口、票根与状态分布，避免整个界面只靠同一种橘色区分层级。颜色都定义为 `src/tailwind-theme.css` 中的语义变量，可直接使用 `bg-primary-container`、`text-on-surface-variant` 等 Tailwind 工具类。

## 字体

- 拉丁字母与数字：自托管 **Outfit Variable**（SIL OFL 1.1，文件位于 `public/fonts/outfit-*-wght-normal.woff2`，许可文件 `public/fonts/OFL-Outfit.txt`）。大数字（余额、票价、数量）使用 800 weight 与紧字距。
- 中文：回退到系统字体（Noto Sans CJK / PingFang SC / Microsoft YaHei），保证 Android 安装包不增加中文字体体积。
- 旧的手写体 `Xiaolai Cute` 不再作为界面字体使用，只保留文件以兼容旧缓存。
- 标题用 34–40px 的 extrabold；正文 14–15px、行高 1.6；辅助说明 11–13px 加粗；避免低对比灰字。

## 形状与动效

- 卡片 28–36px 圆角，列表行 24–28px，按钮、芯片、徽标全部使用胶囊形。图标常放在 16–20px 圆角的彩色容器里。
- 装饰使用大圆形、不规则 blob 和低对比太阳放射纹（`.m3-sunburst`）。它们只做背景，不承载信息。
- 按压使用 `.tap` 的弹簧缩放（约 0.95）；页面进入、弹出和底部导航选中项使用 `--m3-spring` 曲线；装饰缓慢旋转或漂浮。
- `prefers-reduced-motion: reduce` 下关闭位移、旋转、弹跳与公告跑马灯，只保留内容本身；跑马灯在减动效模式下只显示一份文本。
- 交互目标最小 44×44px，保留 `:focus-visible` 3px 焦点环，所有输入框都有可见标签，不仅依赖 placeholder。

## 组件约定

- **按钮**：`primary` 为实色胶囊；`secondary` 为紫丁香 tonal 胶囊；`outline` 是描边胶囊；`ghost` 用于低优先级操作。危险操作用 `destructive`/error 色，不用颜色或透明度单独的模糊区分。
- **表单**：统一 52px 高度、20px 圆角、1.5px outline-variant 描边，聚焦时 primary 描边与 3px 光晕。输入框圆角不要通过普通 Tailwind 类覆盖，统一在 `src/m3-expressive.css` 中维护。
- **对话框与菜单**：32px 圆角白色容器、2rem 内边距、深色暖调遮罩；菜单项为胶囊形高亮。
- **卡片**：浅色底 + 24–28px 内边距 + 轻边框；主视觉使用实色 primary / secondary，避免玻璃模糊与多层投影。
- **底部导航**：悬浮胶囊 dock、六项以内、选中项使用实色胶囊指示并带轻微回弹，未读使用 error 色数字徽标。
- **空状态**：共享 `EmptyState`，图标放在彩色容器中，配一句下一步操作说明；不展示无意义的插画堆叠。

## 实现位置

| 文件 | 作用 |
| --- | --- |
| `src/tailwind-theme.css` | 三层语义色、字体、圆角与阴影 token |
| `src/m3-expressive.css` | 字体、app 画布、动效、旧玻璃类名兼容、表单/弹层覆盖规则 |
| `src/components/ui/button.tsx`、`badge.tsx` | M3 按钮与芯片变体 |
| `src/components/nav/AppHeader.tsx`、`BottomNav.tsx` | 顶栏与悬浮导航 |
| `src/components/common/PageHeader.tsx`、`AuthShell.tsx`、`EmptyState.tsx` | 页面标题、登录外壳、空状态 |
| `src/pages/**` 与 `src/components/{chat,feed,store,coins,profile,pairs,safety,server}` | 各业务页面从玻璃旧样式迁移到 tonal 组件 |
| `src/index.css` 末尾 | 旧票券/金币自定义动效在新配色下的覆盖段（保留撕票动画） |

旧的 liquid-glass 文件保留在仓库中供历史参考，但界面已不再引用 `GlassLayer` 或 `GlassCard`。`ReadableGlassLayer` 目前是一个无害的 no-op，等后续清理时再删除。

## 验证范围

- 390×844 的 Chromium 逐屏检查：登录、注册、双首页、成员、主人/小狗商店、票夹与撕票动画、聊天列表/私聊、动态、双方资料、搜索、缓存、服务器设置。
- 自动化：`npm run typecheck`、`npm run lint:eslint`、`npm test`、`npm run test:api`、`npm run check:secrets`、`npm run build`。
- 截图与说明：见 [docs/screenshots/README.md](screenshots/README.md)。
