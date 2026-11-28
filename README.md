# 3DbannerPro

轻量、零依赖的原生 ES6 3D 视差卡片（Apple TV Parallax Poster）效果库与交互式演示工作台。

![3DbannerPro 演示预览](./preview.png)

## 特性亮点

- **零依赖原生 ES6**：移除旧版 jQuery 依赖，单文件 `ParallaxPoster` 支持多实例独立运行。
- **物理级丝滑交互**：基于局部坐标归一化、`requestAnimationFrame` + LERP 阻尼插值与 GPU 合成属性（`translate3d` / `rotateX` / `rotateY`），指针移出自动平滑回正。
- **柔和镜面高光与动态投影**：径向 `soft-light` 镜面反光（上限锁定防过曝）搭配随倾角联动的双层物理阴影。
- **完全离线可用**：内置 3 套 5 层 SVG 矢量视差海报（星际冰雪 / 赛博都市 / 山海插画），无任何外部图床依赖。
- **实时调试与 3D 拆解**：支持倾斜深度、透视距离、高光强度实时调节、深/浅双主题切换、自动巡航与 **3D 图层 Z 轴爆炸拆解视图**。
- **全端与无障碍适配**：桌面/平板/移动端三档响应式布局、Pointer Events 单指触控、移动端陀螺仪体感模式、键盘方向键微调及 `prefers-reduced-motion` 自动降级。

## 快速预览

- **本地打开**：直接用浏览器打开根目录 [`index.html`](./index.html) 或 [`3DbannerPro/3DbannerPro.html`](./3DbannerPro/3DbannerPro.html)。
- **GitHub Pages**：开启仓库根目录 GitHub Pages 后即可通过 `index.html` 自动跳转演示页。

## 目录结构

```text
.
├── index.html                          # 根目录入口（自动跳转至演示页）
├── preview.png                         # 演示效果预览图
├── README.md
└── 3DbannerPro/
    ├── 3DbannerPro.html                # 交互式展示与参数调试工作台
    ├── 3DbannerPro.css                 # 深/浅双主题 Token、卡片与响应式样式
    ├── 3DbannerPro.js                  # 零依赖 ES6 ParallaxPoster 引擎与调试面板逻辑
    └── assets/posters/
        ├── interstellar/layer-{1..5}.svg
        ├── cyberpunk/layer-{1..5}.svg
        └── shanhai/layer-{1..5}.svg
```

## 图层结构与用法

在舞台容器 `.stage-viewport`（挂载 `perspective`）内放置 `.poster` 卡片与 5 层 `.poster__layer`（兼容旧版 `.layer-1` ~ `.layer-5` 类名），通过 `data-offset` 控制各层视差深度（负值为远景反向位移，正值为前景同向位移）：

```html
<div class="stage-viewport">
  <div class="poster" data-offset="15" tabindex="0" role="region" aria-label="3D 视差海报">
    <div class="shine poster__shine"></div>
    <div class="poster__layer layer-1" data-offset="-2"></div>
    <div class="poster__layer layer-2" data-offset="0"></div>
    <div class="poster__layer layer-3" data-offset="1"></div>
    <div class="poster__layer layer-4" data-offset="3"></div>
    <div class="poster__layer layer-5" data-offset="10"></div>
  </div>
</div>

<script src="3DbannerPro/3DbannerPro.js"></script>
<script>
  const poster = new ParallaxPoster('.poster', {
    maxTilt: 15,         // 最大倾角（默认读取 data-offset 或 15）
    perspective: 1000,   // 舞台透视景深（px）
    maxShine: 0.28,      // 高光最大透明度（0 ~ 0.45）
    dynamicShadow: true, // 动态投影联动
    exploded: false,     // 是否开启 3D 图层拆解视图
    autoCruise: true     // 是否开启初始轻柔巡航演示
  });

  // 批量初始化多张卡片：ParallaxPoster.initAll('.poster', { autoCruise: false });
</script>
```

### 实例方法

| 方法 | 说明 |
| --- | --- |
| `poster.setOptions(patch)` | 动态更新 `maxTilt`、`perspective`、`maxShine`、`dynamicShadow`、`exploded` 等配置 |
| `poster.setAutoCruise(enabled)` | 开启或暂停 8 字轨迹自动巡航演示 |
| `poster.reset()` | 将卡片平滑复位至中心水平状态 |
| `poster.enableGyroscope()` / `disableGyroscope()` | 开启/关闭移动端陀螺仪体感控制（兼容 iOS 权限请求） |
| `poster.destroy()` | 清理事件监听与 `requestAnimationFrame` 循环 |
