/* ==========================================================================
   Shoes Shore · 独立客户端 UI 原型（三版共用数据与视图渲染）
   板块与 vertexidea.com/app/* 一一对应，内容为演示数据
   ========================================================================== */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* ---------------- 图标（1.5 描边，24 网格） ---------------- */
  const I = {
    desk: '<path d="M4 5h7v6H4zM13 5h7v4h-7zM13 11h7v8h-7zM4 13h7v6H4z"/>',
    box: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5"/>',
    film: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M8 5v14M16 5v14M3.5 12h17"/>',
    layers: '<path d="M12 4l8 4.5-8 4.5-8-4.5z"/><path d="M4 13l8 4.5 8-4.5"/>',
    list: '<path d="M4.5 7h15M4.5 12h15M4.5 17h10"/>',
    folder: '<path d="M3.5 7.5A2 2 0 015.5 5.5h3.2l2 2.2h7.8a2 2 0 012 2v8a2 2 0 01-2 2H5.5a2 2 0 01-2-2z"/>',
    user: '<circle cx="12" cy="9" r="3.4"/><path d="M5.5 19.5c1.2-3.2 3.6-4.6 6.5-4.6s5.3 1.4 6.5 4.6"/>',
    help: '<circle cx="12" cy="12" r="8.2"/><path d="M9.6 9.4a2.5 2.5 0 114.4 1.6c-.9.8-2 .9-2 2.4"/><circle cx="12" cy="16.6" r=".9" fill="currentColor" stroke="none"/>',
    search: '<circle cx="11" cy="11" r="6.2"/><path d="M15.6 15.6L20 20"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    upload: '<path d="M12 16V4.5M8 8l4-3.5 4 3.5"/><path d="M4.5 15v3.5a1.5 1.5 0 001.5 1.5h12a1.5 1.5 0 001.5-1.5V15"/>',
    grid: '<rect x="4.5" y="4.5" width="6" height="6" rx="1.2"/><rect x="13.5" y="4.5" width="6" height="6" rx="1.2"/><rect x="4.5" y="13.5" width="6" height="6" rx="1.2"/><rect x="13.5" y="13.5" width="6" height="6" rx="1.2"/>',
    big: '<rect x="4.5" y="4.5" width="15" height="15" rx="2"/>',
    candle: '<path d="M5 6h14M5 12h14M5 18h14"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    spark: '<path d="M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z"/>',
    coins: '<ellipse cx="12" cy="7.5" rx="7" ry="3"/><path d="M5 7.5v9c0 1.7 3.1 3 7 3s7-1.3 7-3v-9"/><path d="M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>',
    download: '<path d="M12 4.5V15M8 11l4 4 4-4"/><path d="M4.5 18.5h15"/>',
    arrow: '<path d="M5 12h13M13 7l5 5-5 5"/>',
    clone: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 5.5h-9a2 2 0 00-2 2v9"/>',
    lock: '<rect x="5.5" y="10.5" width="13" height="9" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 017 0v2.5"/>',
    play: '<circle cx="12" cy="12" r="8.2"/><path d="M10.4 9.2l5 2.8-5 2.8z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 4.2v1.8M12 18v1.8M4.2 12H6M18 12h1.8M6.5 6.5l1.3 1.3M16.2 16.2l1.3 1.3M17.5 6.5l-1.3 1.3M7.8 16.2l-1.3 1.3"/>',
    mic: '<rect x="9" y="3.8" width="6" height="9.6" rx="3"/><path d="M5.6 11.6a6.4 6.4 0 0012.8 0M12 18v2.2"/>',
    bolt: '<path d="M13.2 3L5.5 13.6h5.6l-.9 7.4 8.3-11.2h-5.6z"/>',
    chev: '<path d="M6.5 9.5l5.5 5.5 5.5-5.5"/>',
    trash: '<path d="M4.5 7h15M9.5 7V5.3a1 1 0 011-1h3a1 1 0 011 1V7M7 7l.8 12.1a1 1 0 001 .9h6.4a1 1 0 001-.9L17 7"/><path d="M10.5 11v5M13.5 11v5"/>',
    zip: '<path d="M6 4.5h9l4 4v11a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 015 19.5v-13A2 2 0 017 4.5z"/><path d="M10 4.5v5M10 12v2M10 16.5h.01"/>'
  };
  const ic = (n, cls) => `<svg class="i ${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n] || ''}</svg>`;

  /* ---------------- 板块 ---------------- */
  const NAV = [
    { id: 'workbench', label: '工作台', icon: 'desk', group: '' },
    { id: 'replicate', label: '商品复刻', icon: 'clone', group: '' },
    { id: 'imagegen', label: '生图', icon: 'image', group: '生成' },
    { id: 'videogen', label: '视频生成', icon: 'film', group: '生成' },
    { id: 'products', label: '商品库', icon: 'box', group: '资产' },
    { id: 'models', label: '模板中心', icon: 'layers', group: '资产' },
    { id: 'assets', label: '素材库', icon: 'folder', group: '资产' },
    { id: 'jobs', label: '任务中心', icon: 'list', group: '系统' },
    { id: 'profile', label: '个人中心', icon: 'user', group: '系统' },
    { id: 'help', label: '帮助', icon: 'help', group: '系统' }
  ];

  /* ---------------- 演示数据 ---------------- */
  const TINT = ['#efedea', '#eceae7', '#f2f0ed', '#e9e7e4', '#f4f2ef', '#ecebe9'];
  /* 侧视短靴剪影：鞋口 → 筒 → 后跟 → 鞋底 → 脚尖 → 前帮 */
  const SHOE = `
    <path d="M50 26H72V70L78 74V80H24V74Q24 64 34 60L46 56Q50 54 50 48Z" fill="#cbc6be"/>
    <path d="M50 26H72V33H50Z" fill="#bfb9b0"/>
    <rect x="22" y="80" width="58" height="6" rx="3" fill="#b3ada4"/>
    <path d="M36 60L47 56" stroke="#aaa39a" stroke-width="1.1" stroke-linecap="round"/>`;
  const thumb = (i, tall) => {
    const H = tall ? 130 : 100;
    const s = tall ? 1.18 : 1.0;
    const cy = tall ? Math.round(H * 0.5) : Math.round(H * 0.48);
    return `<svg viewBox="0 0 100 ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="100" height="${H}" fill="${TINT[i % TINT.length]}"/>
      <ellipse cx="50" cy="${cy + 26 * s}" rx="${26 * s}" ry="3.6" fill="#000" opacity=".05"/>
      <g transform="translate(50 ${cy}) scale(${s}) translate(-51 -55)">${SHOE}</g></svg>`;
  };

  const DATA = {
    points: 1000000,
    products: [
      ['短靴 秋冬通勤 7538R', 'HB-7538R', '南帝鞋厂', 18, '11-05 09:12'],
      ['乐福鞋 软底 6621', 'HB-6621', '南帝鞋厂', 12, '11-04 18:40'],
      ['马丁靴 厚底 7712', 'HB-7712', '柏林工坊', 24, '11-04 11:05'],
      ['切尔西靴 磨砂 7402', 'HB-7402', '南帝鞋厂', 9, '11-03 21:33'],
      ['雪地靴 短筒 8105', 'HB-8105', '暖冬实业', 16, '11-03 16:20'],
      ['细跟短靴 尖头 7311', 'HB-7311', '简线女鞋', 21, '11-02 10:48'],
      ['粗跟踝靴 方头 7250', 'HB-7250', '简线女鞋', 14, '11-02 09:02'],
      ['童靴 加绒 9502', 'HB-9502', '暖冬实业', 7, '11-01 15:37'],
      ['雨靴 中筒 8802', 'HB-8802', '南帝鞋厂', 5, '10-31 14:16'],
      ['玛丽珍 单鞋 6120', 'HB-6120', '简线女鞋', 11, '10-30 17:59'],
      ['长筒靴 显腿长 7901', 'HB-7901', '柏林工坊', 19, '10-29 12:24'],
      ['厚底拖鞋 7280', 'HB-7280', '暖冬实业', 6, '10-28 09:41']
    ],
    templates: [
      ['靴子手持踩椅坐姿快切', '产品展示', '9:14', '4.2 万'],
      ['靴子展示（细节）', '产品展示', '0:12', '3.8 万'],
      ['短靴展示 三视角', '产品展示', '0:15', '3.1 万'],
      ['皮料细节和工艺', '产品展示', '0:18', '2.6 万'],
      ['上脚试穿 走两步', '单人展示', '0:22', '2.2 万'],
      ['开箱 拆盒手感', '剧情演绎', '0:26', '1.9 万'],
      ['通勤换装 一天三套', '穿搭', '0:30', '1.7 万'],
      ['雨雪天防滑实测', '剧情演绎', '0:24', '1.4 万'],
      ['口播 卖点三条', '口播', '0:35', '1.2 万'],
      ['平铺摆拍 极简', '产品展示', '0:10', '1.1 万'],
      ['双人同框 情侣款', '穿搭', '0:28', '0.9 万'],
      ['细节微距 拉链五金', '产品展示', '0:14', '0.8 万']
    ],
    jobs: [
      ['HB-7538R 短靴 · 效果图套图', '图片', '执行中', 62, '11-05 09:20', 18],
      ['HB-7538R 短靴 · 商品视频', '视频', '执行中', 24, '11-05 09:22', 6],
      ['HB-7712 马丁靴 · 白底补图', '图片', '已完成', 100, '11-04 18:41', 24],
      ['HB-6621 乐福鞋 · 场景图', '图片', '部分完成', 78, '11-04 11:10', 12],
      ['HB-7311 细跟短靴 · 视频', '视频', '执行中断', 40, '11-03 16:05', 4],
      ['HB-7402 切尔西 · 效果图', '图片', '已完成', 100, '11-03 09:33', 9],
      ['HB-8105 雪地靴 · 平铺图', '图片', '已归档', 100, '11-02 14:20', 16],
      ['HB-7250 粗跟踝靴 · 视频', '视频', '已完成', 100, '11-01 10:02', 5]
    ],
    materials: [
      ['白底图', 'HB-7538R_白底_01.jpg', '800×800', '11-05 09:31'],
      ['效果图', 'HB-7538R_场景_01.jpg', '2K', '11-05 09:33'],
      ['效果图', 'HB-7538R_场景_02.jpg', '2K', '11-05 09:34'],
      ['白底图', 'HB-7712_白底_01.jpg', '800×800', '11-04 18:50'],
      ['效果图', 'HB-7712_场景_01.jpg', '2K', '11-04 18:52'],
      ['白底图', 'HB-6621_白底_01.jpg', '800×800', '11-04 11:20'],
      ['效果图', 'HB-7402_场景_01.jpg', '2K', '11-03 09:40'],
      ['白底图', 'HB-8105_白底_01.jpg', '800×800', '11-02 14:31'],
      ['效果图', 'HB-7250_场景_01.jpg', '2K', '11-01 10:12']
    ],
    ledger: [
      { t: 'HB-7538R 效果图 18 张', cat: '图片生成', amt: -1800, at: '11-05 09:20', day: '2026-11-05' },
      { t: 'HB-7538R 商品视频 3 条', cat: '视频生成', amt: -4500, at: '11-05 09:22', day: '2026-11-05' },
      { t: 'HB-7712 白底补图 24 张', cat: '图片生成', amt: -2400, at: '11-04 18:41', day: '2026-11-04' },
      { t: 'HB-7712 卖点解说视频 2 条', cat: '视频生成', amt: -3000, at: '11-04 19:02', day: '2026-11-04' },
      { t: 'HB-6621 场景图 12 张', cat: '图片生成', amt: -1200, at: '11-04 11:10', day: '2026-11-04' },
      { t: 'HB-7311 视频重生成 4 条', cat: '视频生成', amt: -6000, at: '11-03 16:05', day: '2026-11-03' },
      { t: 'HB-7402 效果图 9 张', cat: '图片生成', amt: -900, at: '11-03 09:33', day: '2026-11-03' },
      { t: 'HB-8105 平铺图 16 张', cat: '图片生成', amt: -1600, at: '11-02 14:20', day: '2026-11-02' },
      { t: 'HB-7402 展示视频 1 条', cat: '视频生成', amt: -1500, at: '11-02 09:40', day: '2026-11-02' },
      { t: 'HB-7250 试穿视频 5 条', cat: '视频生成', amt: -7500, at: '11-01 10:02', day: '2026-11-01' },
      { t: '套餐续费 · 年度企业版', cat: '充值', amt: 1000000, at: '11-01 00:00', day: '2026-11-01' },
      { t: 'HB-7538R 主图套图 5 张', cat: '图片生成', amt: -500, at: '10-31 15:12', day: '2026-10-31' },
      { t: 'HB-6120 单鞋效果图 8 张', cat: '图片生成', amt: -800, at: '10-30 11:25', day: '2026-10-30' },
      { t: 'HB-7901 长筒靴视频 2 条', cat: '视频生成', amt: -3000, at: '10-29 17:40', day: '2026-10-29' },
      { t: 'HB-8802 雨靴白底 6 张', cat: '图片生成', amt: -600, at: '10-28 09:18', day: '2026-10-28' },
      { t: '充值 · 积分加油包 50 万', cat: '充值', amt: 500000, at: '10-25 20:04', day: '2026-10-25' },
      { t: 'HB-9502 童靴平铺 7 张', cat: '图片生成', amt: -700, at: '10-24 14:33', day: '2026-10-24' },
      { t: 'HB-7280 厚底拖鞋 5 张', cat: '图片生成', amt: -500, at: '10-22 10:07', day: '2026-10-22' },
      { t: 'HB-7538R 视频改文案重跑 2 条', cat: '视频生成', amt: -3000, at: '10-18 16:52', day: '2026-10-18' },
      { t: '充值 · 积分加油包 20 万', cat: '充值', amt: 200000, at: '10-12 09:30', day: '2026-10-12' },
      { t: 'HB-7712 主图套图 5 张', cat: '图片生成', amt: -500, at: '10-09 13:44', day: '2026-10-09' },
      { t: 'HB-6621 场景图 6 张', cat: '图片生成', amt: -600, at: '09-28 11:02', day: '2026-09-28' }
    ],
    packs: [
      ['女鞋-秋冬通勤-数据包.zip', 5, 12, 6, '11-03 18:22'],
      ['乐福鞋-抖音渠道-数据包.zip', 4, 9, 4, '11-02 09:41'],
      ['马丁靴-淘宝-数据包.zip', 6, 15, 11, '10-30 21:07']
    ]
  };

  /* 商品库：只放「商品复刻」跑完入库的成品文件夹，名字 = 品牌名 + 货号
     元数据存本机 localStorage（刷新不丢），缩略图仍是示意线框 */
  const LIB_KEY = 'shore.productlib.v1';
  function libLoad() {
    try { return JSON.parse(localStorage.getItem(LIB_KEY) || '[]') || []; } catch (e) { return []; }
  }
  function libStore() {
    try { localStorage.setItem(LIB_KEY, JSON.stringify(LIB)); } catch (e) {}
  }
  const LIB = libLoad();

  /* 素材库：生成好的图片 / 视频自动进来（带文件名与货号，可按时间或体积排序）
     首次进入用这 12 条演示数据，之后存本机 localStorage，删了刷新不会回来 */
  const MAT_KEY = 'shore.materials.v1';
  const MAT_SEED = [
    { kind: '图片', name: 'HB-7538R_主图_01.jpg', sku: 'HB-7538R', size: 1.8, at: '11-05 14:52', seed: 0 },
    { kind: '图片', name: 'HB-7538R_主图_02.jpg', sku: 'HB-7538R', size: 2.1, at: '11-05 14:52', seed: 1 },
    { kind: '图片', name: 'HB-7538R_详情_01.jpg', sku: 'HB-7538R', size: 3.4, at: '11-05 14:53', seed: 2 },
    { kind: '视频', name: 'HB-7538R_商品视频_01.mp4', sku: 'HB-7538R', size: 12.4, at: '11-05 14:58', dur: '0:15', seed: 3 },
    { kind: '图片', name: 'HB-7712_白底_01.jpg', sku: 'HB-7712', size: 1.2, at: '11-04 18:41', seed: 4 },
    { kind: '图片', name: 'HB-7712_场景_01.jpg', sku: 'HB-7712', size: 2.6, at: '11-04 18:44', seed: 5 },
    { kind: '视频', name: 'HB-7712_卖点解说_01.mp4', sku: 'HB-7712', size: 18.9, at: '11-04 19:02', dur: '0:22', seed: 6 },
    { kind: '图片', name: 'HB-6621_效果图_01.jpg', sku: 'HB-6621', size: 2.2, at: '11-03 11:10', seed: 7 },
    { kind: '图片', name: 'HB-7402_效果图_01.jpg', sku: 'HB-7402', size: 2.0, at: '11-02 09:33', seed: 8 },
    { kind: '视频', name: 'HB-7402_展示视频_01.mp4', sku: 'HB-7402', size: 9.7, at: '11-02 09:40', dur: '0:12', seed: 9 },
    { kind: '图片', name: 'HB-8105_平铺_01.jpg', sku: 'HB-8105', size: 1.6, at: '11-01 14:20', seed: 10 },
    { kind: '视频', name: 'HB-7250_试穿视频_01.mp4', sku: 'HB-7250', size: 24.3, at: '10-31 10:02', dur: '0:19', seed: 11 }
  ];
  function matLoad() {
    try {
      const raw = localStorage.getItem(MAT_KEY);
      if (raw) return JSON.parse(raw) || [];
    } catch (e) {}
    return MAT_SEED.map((m) => ({ ...m }));
  }
  const MAT = matLoad();
  function matStore() {
    try { localStorage.setItem(MAT_KEY, JSON.stringify(MAT)); } catch (e) {}
  }

  /* 个人资料（昵称 / 头像可改，存本机） */
  const PROF_KEY = 'shore.profile.v1';
  function profLoad() {
    const base = { nick: '测试账号 04', email: 'test04@shore.local', avatar: '' };
    try {
      const raw = localStorage.getItem(PROF_KEY);
      if (raw) return Object.assign(base, JSON.parse(raw));
    } catch (e) {}
    return base;
  }
  const PROF = profLoad();
  function profStore() {
    try { localStorage.setItem(PROF_KEY, JSON.stringify(PROF)); } catch (e) {}
  }
  function profAvatar(size) {
    const h = size || 64;
    if (PROF.avatar) {
      return `<img src="${PROF.avatar}" alt="头像" style="width:${h}px;height:${h}px;border-radius:999px;object-fit:cover;display:block">`;
    }
    return `<span class="avatar-lg" style="width:${h}px;height:${h}px;font-size:${Math.round(h * 0.4)}px">${(PROF.nick || '测').slice(0, 1)}</span>`;
  }
  function profPickAvatar() {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.onchange = () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      const fr = new FileReader();
      fr.onload = () => {
        PROF.avatar = String(fr.result);
        profStore();
        pkToast('头像已更新');
        renderSide(window.__SHORE_VER__);
        renderView(window.__SHORE_VER__);
      };
      fr.readAsDataURL(f);
    };
    inp.click();
  }

  /* ---------------- 小组件 ---------------- */
  const btn = (label, kind = '', icon = '') =>
    `<button class="btn ${kind}" type="button">${icon ? ic(icon) : ''}<span>${label}</span></button>`;
  const chip = (label, on) => `<button class="chip${on ? ' on' : ''}" type="button">${label}</button>`;
  const emptyBox = (t, s) => `<div class="empty"><b>${t}</b><span>${s}</span></div>`;

  const pageHead = (title, sub, actions) => `
    <div class="page-head">
      <div class="page-title"><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>
      <div class="page-actions">${actions || ''}</div>
    </div>`;

  /* ---------------- 各板块视图 ---------------- */
  const VIEWS = {};

  /* 官方通知 */
  const NOTICES = [
    {
      id: 'n1', tag: '活动', title: '双 11 生图包 5 折，11-05 ~ 11-11', at: '11-05', unread: true,
      body: '活动期间购买生图包享 5 折，积分即时到账；企业版客户额外赠送 5 万积分，可在个人中心查看明细。'
    },
    {
      id: 'n2', tag: '更新', title: 'v1.2 上线：复刻产物按「品牌-货号」自动归档', at: '11-04', unread: true,
      body: '商品复刻第 5 步新增「存入商品库」，打包好的文件夹按品牌名 + 货号命名，自动出现在商品库与素材库，不用再手动上传。'
    },
    {
      id: 'n3', tag: '维护', title: '11-08 02:00–04:00 图片生成可能排队延迟', at: '11-03', unread: false,
      body: '为升级出图集群，该时段提交的任务可能排队 5–10 分钟；视频生成与素材下载不受影响。'
    }
  ];

  VIEWS.workbench = () => `
    <div class="page page-workbench">
      <section class="wb-hero">
        <div class="wb-copy">
          <span class="wb-tag">女鞋 AI 生图中台</span>
          <h1>上传女鞋商品图<br>快速生成可商用的图片和视频</h1>
          <p>白底精修、商业场景、模特上脚、一键套图与商品展示运镜 —— 从数据包复刻到成品素材，全在同一个工作台里完成。</p>
          <div class="wb-acts">
            <a class="btn btn-primary" href="#imagegen">${ic('image')}<span>开始生图</span></a>
            <a class="btn" href="#videogen">${ic('film')}<span>生成视频</span></a>
            <a class="btn btn-ghost" href="#replicate">${ic('clone')}<span>商品复刻</span></a>
          </div>
        </div>
        <div class="wb-art">${[0, 1, 2].map((i) => `<div class="wb-shot">${thumb(i, true)}</div>`).join('')}</div>
      </section>

      <section class="wb-caps">
        ${[
          ['clone', '商品复刻', '传一个卖家的数据包，学会它怎么拍，换你的新品出同结构的一套图', '#replicate'],
          ['image', '智能生图', '白底 / 场景 / 商品套图 / 卖点合图，四个栏目一套出完', '#imagegen'],
          ['film', 'AI 视频', '选商品鞋加模板，分钟级生成商品展示、解说与口播视频', '#videogen'],
          ['folder', '素材归档', '生成即入库，图片视频分门别类，按货号一组一组管', '#assets']
        ].map(([icon, t, d, href]) => `
          <a class="wb-cap" href="${href}">
            <span class="wb-cap-ico">${ic(icon)}</span>
            <b>${t}</b>
            <em>${d}</em>
            <span class="wb-cap-more">去看看 ${ic('arrow')}</span>
          </a>`).join('')}
      </section>

      <div class="stat-row">
        <div class="stat card"><span class="stat-ico">${ic('coins')}</span><span class="stat-k">可用积分</span><b class="stat-v">1,000,000</b><span class="stat-s">年度企业版</span></div>
        <div class="stat card"><span class="stat-ico">${ic('image')}</span><span class="stat-k">本周生成</span><b class="stat-v">128</b><span class="stat-s">图片 104 · 视频 24</span></div>
        <div class="stat card"><span class="stat-ico">${ic('list')}</span><span class="stat-k">任务进行中</span><b class="stat-v">2</b><span class="stat-s">平均 3 分 20 秒</span></div>
        <div class="stat card"><span class="stat-ico">${ic('folder')}</span><span class="stat-k">素材总量</span><b class="stat-v">${MAT.length}</b><span class="stat-s">占用 6.4 GB</span></div>
      </div>

      <div class="wb-cols">
        <div class="wb-col">
          <section class="card">
            <header class="card-h"><h3>进行中的任务</h3><a class="link" href="#jobs">全部任务 →</a></header>
            <div class="card-b list-lite">
              ${DATA.jobs.slice(0, 3).map((j) => `
                <a class="job-row wb-job" href="#jobs">
                  <span class="job-ico">${ic(j[1] === '视频' ? 'film' : 'image')}</span>
                  <div class="job-main"><b>${j[0]}</b><span>${j[4]} · ${j[5]} 张</span></div>
                  <div class="job-prog"><i style="width:${j[3]}%"></i></div>
                  <span class="job-pct">${j[3]}%</span>
                </a>`).join('')}
            </div>
          </section>
          <section class="card">
            <header class="card-h"><h3>最近生成</h3><a class="link" href="#assets">进入素材库 →</a></header>
            <div class="card-b">
              <div class="mini-grid wb-mini">${MAT.slice(0, 6).map((m) => `<a class="mini" href="#assets" title="${m.name}">${thumb(m.seed, m.kind === '视频')}</a>`).join('')}</div>
            </div>
          </section>
        </div>

        <aside class="wb-side">
          <section class="card wb-notice">
            <header class="card-h">
              <h3>官方通知</h3>
              <button class="link" type="button" data-notice-all>全部已读</button>
            </header>
            <div class="card-b">
              ${NOTICES.map((n) => `
                <button class="notice${n.unread ? ' unread' : ''}" type="button" data-notice="${n.id}">
                  <span class="notice-tag t-${n.tag}">${n.tag}</span>
                  <b>${n.title}</b>
                  <em>${n.at}${n.unread ? ' · 未读' : ''}</em>
                  <p>${n.body}</p>
                </button>`).join('')}
            </div>
            <footer class="card-f"><button class="link" type="button">查看全部通知 ›</button></footer>
          </section>

          <section class="card wb-help">
            <header class="card-h"><h3>不会用？</h3></header>
            <div class="card-b">
              <p class="wb-help-txt">第一次用建议按这个顺序：<br>① 商品复刻传数据包 → ② 生图选商品套图 → ③ 素材库挑图下载。</p>
              <a class="btn btn-sm" href="#help">${ic('help')}<span>查看使用说明</span></a>
            </div>
          </section>
        </aside>
      </div>
    </div>`;


  /* ---------------- 商品复刻（数据包复刻 · 五步） ---------------- */
  let rstep = 1;
  const RSTEPS = ['数据包', '新产品', '模板', '复刻生成', '打包导出'];
  const RNEED = { 1: '数据包', 2: '新产品照片', 3: '模板（默认沿用数据包）', 4: '审片通过', 5: '—' };

  function rBar() {
    return `<div class="stepper rsteps">${RSTEPS.map((t, i) => {
      const n = i + 1;
      const cls = n === rstep ? ' on' : n < rstep ? ' done' : '';
      return `<button class="step${cls}" data-rstep="${n}" type="button"><span class="n">${n}</span>${t}</button>`;
    }).join('')}</div>`;
  }

  function rStep1() {
    return `
      <section class="card">
        <header class="card-h"><h3>上传数据包</h3><span class="dim">选完自动开始学习，不用再点任何按钮</span></header>
        <div class="card-b">
          <div class="rdrop">${ic('zip')}
            <b>把数据包拖到这里</b>
            <span>ZIP 数据包，或整个文件夹。包里的主图 / 详情图 / 相机原图 / 产品参数.txt 会被分别识别，缺哪类下一步会提示。</span>
            <div class="rdrop-btns">${btn('上传数据包', 'btn-primary', 'upload')}${btn('上传文件夹', '', 'folder')}</div>
          </div>
        </div>
      </section>
      <section class="card">
        <header class="card-h"><h3>最近打开过的数据包</h3><span class="dim">保存在本机 · 点「重新学习」直接复用</span></header>
        <table class="table tight">
          <thead><tr><th>数据包</th><th>主图</th><th>详情图</th><th>相机原图</th><th>学习时间</th><th></th></tr></thead>
          <tbody>${DATA.packs.map((p, i) => `<tr class="${i === 0 ? 'on' : ''}">
            <td class="td-main"><b>${p[0]}</b></td>
            <td class="mono">${p[1]}</td><td class="mono">${p[2]}</td><td class="mono">${p[3]}</td>
            <td class="dim mono">${p[4]}</td>
            <td style="text-align:right">${btn('重新学习', 'btn-sm')}</td></tr>`).join('')}</tbody>
        </table>
      </section>`;
  }

  function rStep2() {
    return `
      <section class="card">
        <header class="card-h"><h3>新产品照片</h3><span class="dim">必选 · 1–6 张 · 任意背景</span></header>
        <div class="card-b">
          <div class="rthumbs">
            ${[0, 1, 2].map((i) => `<div class="rthumb">${thumb(i)}<span class="rtag">白底就绪</span></div>`).join('')}
            <div class="rthumb add">${ic('plus')}<span>添加照片</span></div>
          </div>
          <div class="note">处理顺序：主体识别 → 抠图去背景 → 换纯白底 800×800 → 清晰化。原图不会被覆盖。</div>
        </div>
      </section>
      <section class="card">
        <header class="card-h"><h3>产品参数 12 项</h3><span class="dim">货号 / 价格每次自己填，其余选一次就记住</span></header>
        <div class="card-b">
          <dl class="kv"><dt>品牌</dt><dd>${R_BRAND || '南帝鞋厂'}</dd><dt>货号</dt><dd>HB-7538R</dd><dt>价格</dt><dd>329</dd>
            <dt>帮面材质</dt><dd>头层牛皮</dd><dt>内里材质</dt><dd>猪皮内里</dd>
            <dt>鞋垫材质</dt><dd>猪皮鞋垫</dd><dt>鞋底材质</dt><dd>牛筋底</dd></dl>
        </div>
      </section>`;
  }

  function rStep3() {
    const items = [['服装', '无模特 · 单品陈列'], ['场景', '浅灰无缝纸台面'], ['风格', '韩版简约 · 低饱和米咖调']];
    return `<section class="card">
      <header class="card-h"><h3>模板三项</h3><span class="dim">默认全部沿用数据包，想改才动</span></header>
      <div class="card-b rpacks">${items.map(([k, val], i) => `
        <div class="rpack"><div class="rpack-img">${thumb(i, true)}</div>
          <b>${k}</b><em>${val}</em><span class="chip on">沿用数据包</span></div>`).join('')}</div>
    </section>`;
  }

  function rStep4() {
    return `<section class="card">
      <header class="card-h"><h3>复刻生成</h3><span class="dim">张数与来源数据包一致：主图 5 + 详情图 12 = 17 张</span></header>
      <div class="card-b">
        <div class="rsub">主图 5 张 · 1:1 800×800（白底图固定末位）</div>
        <div class="rgrid5">${[0, 1, 2, 3, 4].map((i) => `<div class="rmini">${thumb(i)}</div>`).join('')}</div>
        <div class="rsub">详情图 12 张 · 宽 750 长图（按 01 → 12 拼接）</div>
        <div class="rgrid5 tall">${[0, 1, 2, 3, 4, 5].map((i) => `<div class="rmini">${thumb(i, true)}</div>`).join('')}</div>
      </div>
    </section>`;
  }

  const R_BRAND = '南帝鞋厂';
  const R_SKU = 'HB-7538R';

  function rStep5() {
    const inLib = LIB.some((p) => p.name === `${R_BRAND}-${R_SKU}`);
    return `<section class="card">
      <header class="card-h"><h3>导出方式</h3><span class="dim">三选一 · 选「发布」会走卖家后台</span></header>
      <div class="card-b">
        <div class="rexp">
          <div class="rexp-item on">${ic('check')}<span>与原包同结构 ZIP</span></div>
          <div class="rexp-item"><span>导出为文件夹</span></div>
          <div class="rexp-item"><span>一键发布到我的店铺</span></div>
        </div>
        <div class="note">原型演示：点下载得到的是 manifest.json，不是真 ZIP。</div>
      </div>
    </section>
    <section class="card">
      <header class="card-h"><h3>存入商品库</h3><span class="dim">入库后可以直接在「生图」里当素材选</span></header>
      <div class="card-b">
        <div class="lib-save">
          <div class="lib-path">
            ${ic('folder')}
            <div><b>${R_BRAND}-${R_SKU}</b><span>品牌名 + 货号 · 主图 5 / 详情 12 / 原图 6 / 参数 1 · 约 46 MB</span></div>
          </div>
          <button class="btn ${inLib ? '' : 'btn-primary'}" type="button" data-lib-save ${inLib ? 'disabled' : ''}>
            ${ic(inLib ? 'check' : 'folder')}<span>${inLib ? '已在商品库' : '存入商品库'}</span></button>
        </div>
        <div class="note">文件夹按「品牌名-货号」命名，商品库和素材选择器都按这个名字索引。</div>
      </div>
    </section>
    <section class="card">
      <header class="card-h"><h3>结构对照</h3><span class="chip on">3 项一致 · 2 项改动 · 1 项新增</span></header>
      <table class="table tight"><tbody>
        ${[['主图/', '5 张 · 800×800', '一致'],
           ['详情图/', '12 张 · 宽 750', '文案重写'],
           ['相机原图/', '6 张 · 原样带过', '一致'],
           ['产品参数.txt', '12 项新值', '有改动'],
           ['manifest.json', '新增 1 个', '新增']].map(([a, b, c]) => `
          <tr><td class="td-main"><b>${a}</b></td><td class="dim">${b}</td>
          <td><span class="state s-${c === '一致' ? '已完成' : c === '新增' ? '执行中' : '部分完成'}">${c}</span></td></tr>`).join('')}
      </tbody></table>
    </section>`;
  }

  function rSide() {
    const titles = { 1: '原包样例', 2: '新品白底', 3: '模板效果', 4: '成品预览', 5: '成品预览' };
    let body = '';
    if (rstep === 1) {
      body = `<dl class="kv"><dt>数据包</dt><dd>女鞋-秋冬通勤</dd><dt>主图</dt><dd>5 张</dd>
          <dt>详情图</dt><dd>12 张</dd><dt>相机原图</dt><dd>6 张</dd><dt>合计</dt><dd>17 张</dd></dl>
        <div class="mini-grid" style="margin-top:10px">${[0, 1, 2, 3].map((i) => `<div class="mini">${thumb(i)}</div>`).join('')}</div>
        <div class="note">会学这七项：风格 / 角度 / 光线 / 场景 / 模特 / 服装搭配 / 色调。</div>`;
    } else if (rstep === 2) {
      body = `<div class="mini-grid">${[0, 1].map((i) => `<div class="mini">${thumb(i)}</div>`).join('')}</div>
        <div class="note">左：手机原图（任意背景）；右：纯白底 800×800（清晰化去噪）。</div>`;
    } else if (rstep === 3) {
      body = `<div class="mini-grid">${[0, 1, 2].map((i) => `<div class="mini">${thumb(i, true)}</div>`).join('')}</div>
        <div class="note">服装 · 场景 · 风格 三项都沿用数据包；改任何一项，这次生成的所有图都按新组合重做。</div>`;
    } else {
      body = `<div class="mini-grid">${[0, 1, 2, 3, 4, 5].map((i) => `<div class="mini">${thumb(i)}</div>`).join('')}</div>
        <div class="note">主图 5 张 + 详情图 12 张，按原包图位顺序与命名写回。</div>`;
    }
    return `<section class="card side-card">
      <header class="card-h"><h3>${titles[rstep]}</h3><span class="dim">第 ${rstep} 步</span></header>
      <div class="card-b">${body}</div>
    </section>`;
  }

  VIEWS.replicate = () => `
    <div class="page page-split">
      <div class="pane pane-main">
        ${rBar()}
        <div class="rbody">${[rStep1, rStep2, rStep3, rStep4, rStep5][rstep - 1]()}</div>
        <div class="rfoot">
          <span class="need${rstep === 5 ? ' ok' : ''}">${rstep === 5 ? '已就绪：17 / 17 张已审片通过，结构对照 3 项一致' : '还差：<b>' + RNEED[rstep] + '</b>'}</span>
          ${rstep > 1 ? btn('上一步') : ''}
          ${btn(rstep < 5 ? '下一步：' + RSTEPS[rstep] : '下载数据包', 'btn-primary', rstep < 5 ? '' : 'download')}
        </div>
      </div>
      <aside class="pane pane-side">${rSide()}</aside>
    </div>`;

  VIEWS.products = (v) => `    <div class="page">
      <div class="toolbar">
        <label class="search">${ic('search')}<input placeholder="搜索文件夹名（品牌-货号）"></label>
        <div class="toolbar-right">
          <span class="dim">共 ${LIB.length} 个复刻包 · 文件夹名 = 品牌名 + 货号</span>
          <div class="seg viewtoggle">${['大', '中', '小', '详'].map((t, i) => `<button class="vt${i === 0 ? ' on' : ''}" type="button">${t}</button>`).join('')}</div>
          ${delBar('lib')}
          <a class="btn btn-primary" href="#replicate">${ic('clone')}<span>去商品复刻</span></a>
        </div>
      </div>
      ${LIB.length ? `
      <div class="prod-grid grid-size" data-size="lg">
        ${LIB.map((p, i) => `
          <article class="prod lib-card${libSel.has(p.name) ? ' on' : ''}" data-lib="${i}" data-lib-name="${p.name}">
            <div class="prod-thumb">${thumb(p.seed)}
              <button class="card-tick" type="button" data-lib-tick="${p.name}">${ic('check')}</button>
              <button class="card-del" type="button" data-lib-del="${p.name}" title="删除">${ic('trash')}</button>
              <span class="lib-flag">${ic('folder')}${p.name}</span>
              <span class="prod-badge">主图 ${p.main} · 详情 ${p.detail}</span>
            </div>
            <div class="prod-meta">
              <b>${p.name}</b>
              <span class="mono">${p.files} 个文件 · ${p.size}</span>
              <span class="dim">${p.at} 从复刻台入库</span>
            </div>
          </article>`).join('')}
      </div>` : `
      <div class="lib-empty">
        ${ic('folder')}
        <b>商品库还是空的</b>
        <span>商品库只收「商品复刻」跑完的成品：去商品复刻把五步走完，在第 5 步点「存入商品库」，打包好的文件夹就会出现在这里，文件夹名用「品牌名 + 货号」。</span>
        <a class="btn btn-primary" href="#replicate">去商品复刻</a>
      </div>`}
    </div>`;

  /* ---------------- 生图（对齐千牛「素材创作」的顶栏方式） ---------------- */
  let igenTab = 'taotu';
  const QK_TABS = [
    ['creative', '创意生图'],
    ['taotu', '商品套图'],
    ['scene', '背景替换'],
    ['selling', '卖点合图']
  ];
  const QK_HERO = {
    creative: { t: '创意生图', d: '基于商品信息，一键生成创意商品图' },
    taotu: { t: '商品套图', d: '上传一张商品图，一键生成商品套图' },
    scene: {
      t: '背景替换',
      d: '上传商品图，即可快速更换场景，提供丰富的背景并可自定义场景',
      tip: ['小技巧', '1. 文生图可自由描述场景内容；图生图分别上传「布局」和「风格」参考图生成背景。']
    }
  };

  const qkFoot = (label) => `
    <div class="qk-foot">
      <span class="qk-grow">本周剩余 <b style="color:#2b6bf0">8</b> 次试用，升级后次数畅享</span>
      <button class="qk-pill sm" type="button">升级新版</button>
      <button class="qk-go" type="button">${label || '开始生成'}</button>
    </div>`;

  const qkBar = () => `
    <div class="qk-bar">
      ${QK_TABS.map(([id, t]) => `<button class="qk-tab${igenTab === id ? ' on' : ''}" data-igen="${id}" type="button">${t}</button>`).join('')}
      <div class="qk-bar-right">
        <button class="qk-ghost" type="button">创作历史</button>
        <span class="qk-count">♡ 0</span>
        <button class="qk-ghost" type="button">订阅</button>
      </div>
    </div>`;

  const qkHero = () => {
    const h = QK_HERO[igenTab];
    return `<div class="qk-hero">
      <h2><em>智图</em> · ${h.t}</h2>
      <p>${h.d}</p>
      <div class="qk-heor-art">
        <div class="thumb">${thumb(0, true)}</div>
        <span class="plus">＋</span>
        <div class="thumb">${thumb(1, true)}</div>
        <span class="arrow">↗</span>
        <div class="big">${thumb(2, true)}</div>
      </div>
      ${h.tip ? `<div class="qk-tips"><b>${h.tip[0]}</b>${h.tip[1]}</div>` : ''}
    </div>`;
  };

  function qkCreative() {
    return `<div class="qk-form">
      <div class="qk-field">
        <div class="qk-seg" style="margin-bottom:10px">
          <button class="on" type="button">参考生图</button><button type="button">文生图</button>
        </div>
        <div class="qk-hint">${ic('help')}<span>请上传 1~2 张包含商品/人物/场景的参考图，通过创意文案区的描述对参考图画面进行调整</span></div>
        <div class="qk-drop tall">
          <button class="qk-btn" type="button" data-pick="ref">${ic('upload')}上传图片</button>
          <span>点击 或 拖拽上传图片</span>
        </div>
      </div>
      <div class="qk-field">
        <div class="qk-label">创意描述<i>*</i></div>
        <div class="qk-area-wrap">
          <textarea class="qk-area" placeholder="请描述您基于参考图想调整的图片内容，例如“将 @图1 商品放置于 @图2 的场景中，构图使用主体居中结构”"></textarea>
          <span class="ai">AI优化</span>
        </div>
      </div>
      ${qkFoot()}
    </div>`;
  }

  function qkTaotu() {
    return `<div class="qk-form">
      <div class="qk-field">
        <div class="qk-label">选择套图对象<i>*</i></div>
        <div class="qk-hint">${ic('help')}<span>选择一个商品，或 1~5 张多角度拍摄的原始素材</span></div>
        <div class="qk-seg" style="margin-bottom:10px">
          <button class="on" type="button">基于商品制作</button><button type="button">基于原始素材制作</button>
        </div>
        <div class="qk-drop"><button class="qk-btn" type="button" data-pick="product">${ic('box')}选择商品</button></div>
      </div>
      <div class="qk-field">
        <div class="qk-label">参考素材<span>（非必填）</span></div>
        <div class="qk-add">${ic('plus')}</div>
      </div>
      <div class="qk-field">
        <div class="qk-label">套图模式</div>
        <div class="qk-pills"><button class="qk-pill on" type="button">平台推荐</button><button class="qk-pill" type="button">姿势套图</button></div>
      </div>
      <div class="qk-field">
        <div class="qk-label">选择目标素材类型<i>*</i><span>（可多选）</span></div>
        <div class="qk-pills"><button class="qk-pill on" type="button">1:1 主图套图</button><button class="qk-pill" type="button">3:4 主图套图</button></div>
      </div>
      <div class="qk-field">
        <div class="qk-label">补充描述</div>
        <textarea class="qk-area" style="min-height:78px" placeholder="支持调整该商品的核心卖点"></textarea>
      </div>
      <div class="qk-field">
        <div class="qk-label">提供商</div>
        <div class="qk-pills"><button class="qk-pill on" type="button">生意管家</button><button class="qk-pill" type="button">均衡</button></div>
      </div>
      ${qkFoot()}
    </div>`;
  }

  function qkScene() {
    return `<div class="qk-form">
      <div class="qk-field">
        <div class="qk-label">上传原图<i>*</i></div>
        <div class="qk-drop tall">
          <button class="qk-btn" type="button" data-pick="origin">上传原图</button>
          <span>点击或拖拽上传图片</span>
        </div>
        <div class="qk-pills" style="margin-top:10px">
          <button class="qk-pill solid" type="button">通用场景</button>
          <button class="qk-pill" type="button">更多场景 1</button>
        </div>
      </div>
      <div class="qk-field">
        <div class="qk-seg"><button class="on" type="button">文生图</button><button type="button">图生图</button></div>
      </div>
      <div class="qk-field">
        <div class="qk-label">选类目</div>
        <select class="qk-select"><option>女鞋</option><option>男鞋</option><option>箱包</option></select>
      </div>
      <div class="qk-field">
        <div class="qk-label">选尺寸<i>*</i></div>
        <div class="qk-pills">
          <button class="qk-pill on" type="button">原图比例</button>
          <button class="qk-pill lock" type="button">${ic('lock')}1:1</button>
          <button class="qk-pill lock" type="button">${ic('lock')}3:4</button>
          <button class="qk-pill lock" type="button">${ic('lock')}2:3</button>
        </div>
      </div>
      <div class="qk-field">
        <div class="qk-label">快速设置<i>*</i><span class="more">查看更多 ›</span></div>
        <div class="qk-pills">
          <button class="qk-pill sm" type="button">纯色背景</button>
          <button class="qk-pill sm" type="button">影棚光影</button>
          <button class="qk-pill sm" type="button">街景外拍</button>
        </div>
      </div>
      ${qkFoot()}
    </div>`;
  }

  function qkSelling() {
    const tpls = [
      ['01', '杨酸祛痘精华液', '舒缓成分'], ['02', '室内氛围香薰蜡烛', '呼吸友好'],
      ['03', '天然植萃香薰蜡烛', '安神家用'], ['04', '北欧香薰蜡烛', '持久留香'],
      ['05', '儿童果味防晒霜', '安全配方'], ['06', '家中常备 温和不刺激', '限时特惠'],
      ['07', '东方木质调 静心', '植物萃取'], ['08', '官方旗舰店 正品保障', '售后无忧'],
      ['09', '轻盈柔韧 透气不闷', '久穿舒适'], ['10', '深度滋养 水润不干', '回购首选']
    ];
    return `<div class="qk-full">
      <div class="qk-drop primary tall">
        <button class="qk-btn" type="button" data-pick="selling">${ic('upload')}选择图片</button>
        <span>点击或拖拽上传图片，选择要合成卖点的商品图</span>
      </div>
      <div>
        <div class="qk-tpl-head">
          <h3>选择模板</h3><span>根据商品图片的类目及特征，为您智能推荐以下卖点主图模版</span>
          <div class="sel">
            <select class="qk-select" style="width:104px"><option>全部</option><option>女鞋</option><option>通用</option></select>
            <select class="qk-select" style="width:120px"><option>综合排序</option><option>最新</option><option>最热</option></select>
          </div>
        </div>
        <div class="qk-tpl-grid" style="margin-top:12px">
          ${tpls.map(([n, t, tag], i) => `
            <div class="qk-tpl">${thumb(i, true)}<b>${n}</b><em>${t} · ${tag}</em></div>`).join('')}
        </div>
      </div>
    </div>`;
  }

  const QK_FORMS = { creative: qkCreative, taotu: qkTaotu, scene: qkScene };

  VIEWS.imagegen = () => `
    <div class="page">
      ${qkBar()}
      <section class="card">
        <div class="card-b" style="padding:16px">
          ${igenTab === 'selling'
            ? qkSelling()
            : `<div class="qk-cols">${QK_FORMS[igenTab]()}${qkHero()}</div>`}
        </div>
      </section>
    </div>`;

  /* ---------------- 视频生成（对齐千牛「智影」创作页） ---------------- */
  const ZY_TPL = [
    ['短靴·复古室内·多角度动态特写', '0:15'],
    ['雪地靴·户外雪景·防滑实测', '0:18'],
    ['乐福鞋·极简白底棚·多角度上身', '0:12'],
    ['马丁靴·街头夜景·氛围感扫街', '0:20'],
    ['切尔西靴·木质地台·材质特写', '0:14'],
    ['细跟短靴·复古洋房·电影感实拍', '0:22'],
    ['粗跟踝靴·纯色背景·卖点演示', '0:16'],
    ['长筒靴·城市街拍·秋冬 OOTD', '0:19']
  ];
  VIEWS.videogen = () => `
    <div class="page page-zy">
      <div class="zy-segrow">
        <div class="zy-seg">
          <button class="on" type="button">生成</button>
          <button type="button">编辑</button>
          <button type="button">结果</button>
        </div>
        <span class="zy-sub">♥ 0 订阅</span>
      </div>

      <div class="zy-wrap">
        <div class="zy-card">
          <div class="zy-card-top">
            <button class="zy-asset" type="button" data-pick="asset">${ic('image')}<span>素材</span><i>*</i></button>
            <button class="zy-plus" type="button" title="更多素材">${ic('plus')}</button>
          </div>
          <textarea class="zy-input" placeholder="输入素材与想法，即刻成片"></textarea>
          <div class="zy-card-foot">
            <button class="zy-chip" type="button">${ic('play')}<span>展示视频</span>${ic('chev')}</button>
            <span class="zy-meta">${ic('gear')}0s · 3:4</span>
            <div class="zy-right">
              <button class="zy-model" type="button">经济${ic('chev')}</button>
              <button class="zy-go" type="button">${ic('spark')}<span>0</span><span class="sep"></span><span>立即生成</span></button>
            </div>
          </div>
        </div>

        <div class="zy-quick">
          <button class="zy-q" type="button">${ic('play')}商品展示视频</button>
          <button class="zy-q" type="button">${ic('user')}卖点解说视频</button>
          <button class="zy-q" type="button">${ic('mic')}真人口播视频<span class="badge">内测</span></button>
          <button class="zy-q" type="button">${ic('bolt')}爆款视频复刻</button>
          <button class="zy-q" type="button">${ic('plus')}商品视频批量制作</button>
        </div>
      </div>

      <div class="zy-tabs">
        ${['精选', '真人实景视频', '产品特写视频', '解说配音视频', '品牌创意片', '我的收藏'].map((t, i) => `<button class="zy-tab${i === 0 ? ' on' : ''}" type="button">${t}</button>`).join('')}
        <div class="zy-tools">
          <select class="zy-select"><option>全部类目</option><option>女鞋</option><option>服饰</option><option>家居</option></select>
          <label class="zy-search">${ic('search')}<input placeholder="搜索模板名称"></label>
        </div>
      </div>

      <div class="zy-grid">
        ${ZY_TPL.map(([t, d], i) => `
          <article class="zy-cardv">
            <div class="ph">${thumb(i, true)}<span class="dur">${d}</span></div>
            <div class="cap"><span>${t}</span><em>做同款</em></div>
          </article>`).join('')}
      </div>
    </div>`;

  VIEWS.models = (v) => `
    <div class="page">
      <div class="toolbar">
        <label class="search">${ic('search')}<input placeholder="搜索名称 / 分类…"></label>
        <div class="toolbar-right"><div class="seg">${['全部', '产品展示', '剧情演绎', '口播', '穿搭', '场景'].map((c, i) => chip(c, i === 0)).join('')}</div>
        <div class="seg viewtoggle">${['大', '中', '小', '详'].map((t, i) => `<button class="vt${i === 0 ? ' on' : ''}" type="button">${t}</button>`).join('')}</div>
        ${btn('AI 生成', '', 'spark')}${btn('上传', 'btn-primary', 'upload')}${delBar('tpl')}</div>
      </div>
      <div class="tpl-wall grid-size" data-size="lg">
        ${DATA.templates.map((t, i) => `
          <article class="wall-item${tplSel.has(t[0]) ? ' on' : ''}" data-tpl-name="${t[0]}">
            <div class="wall-thumb">${thumb(i, true)}
              <button class="card-tick" type="button" data-tpl-tick="${t[0]}">${ic('check')}</button>
              <button class="card-del" type="button" data-tpl-del="${t[0]}" title="删除">${ic('trash')}</button>
              <span class="wall-time">${t[2]}</span>
            </div>
            <b>${t[0]}</b><em>${t[1]} · 用过 ${t[3]} 次</em></article>`).join('')}
      </div>
    </div>`;

  /* ---------------- 任务中心：缩略图 + 灌水进度 ---------------- */
  let jobKind = 'all';
  let jobState = 'all';
  let jobKw = '';

  function jobThumbs(j, idx) {
    const total = j[5];
    const pct = j[3];
    const doneExact = total * pct / 100;
    const done = Math.floor(doneExact);
    const partial = Math.round((doneExact - done) * 100);
    const kind = j[1];
    return Array.from({ length: total }, (_, i) => {
      const isDone = i < done;
      const p = isDone ? 100 : (i === done ? Math.max(partial, 6) : 0);
      const seed = (idx + 1) * 7 + i;
      return `<div class="jt${isDone ? ' done' : ''}" data-jt data-done="${isDone ? 1 : 0}">
        <div class="jt-img">${thumb(seed, kind === '视频')}</div>
        ${isDone
          ? `<button class="jt-check" type="button" data-jt-check>${ic('check')}</button>
             <button class="jt-dl" type="button" title="下载这一张">${ic('download')}</button>
             ${kind === '视频' ? `<span class="jt-kind">${ic('play')}</span>` : ''}`
          : `<div class="jt-water" style="height:${p}%"></div>
             <span class="jt-pct">${p ? p + '%' : '排队中'}</span>`}
      </div>`;
    }).join('');
  }

  function jobCard(j, idx) {
    const total = j[5];
    const done = Math.floor(total * j[3] / 100);
    return `<article class="job-card${jobSel.has(j[0]) ? ' on' : ''}" data-job-name="${j[0]}">
      <header>
        <button class="card-tick jc-tick" type="button" data-job-tick="${j[0]}">${ic('check')}</button>
        <div class="jc-title">${ic(j[1] === '视频' ? 'film' : 'image')}<b>${j[0]}</b></div>
        <div class="jc-meta">
          <span class="state s-${j[2]}">${j[2]}</span>
          <div class="jc-prog"><i style="width:${j[3]}%"></i></div>
          <span class="mono">${done}/${total}</span>
          <span class="dim mono">${j[4]}</span>
        </div>
        <button class="job-del" type="button" data-job-del="${j[0]}" title="删除这个任务">${ic('trash')}</button>
      </header>
      <div class="jc-thumbs">${jobThumbs(j, idx)}</div>
      <footer>
        <span class="jc-sel">已选 <b>0</b> / ${done} 张</span>
        <span class="sp"></span>
        <button class="btn btn-sm" type="button" data-jt-all>全选已生成</button>
        <button class="btn btn-sm" type="button">${ic('download')}<span>下载所选</span></button>
      </footer>
    </article>`;
  }

  function jobListHtml() {
    const kw = jobKw.trim().toLowerCase();
    const rows = DATA.jobs
      .map((j, i) => ({ j, i }))
      .filter(({ j }) => (jobKind === 'all' || j[1] === jobKind)
        && (jobState === 'all' || j[2] === jobState)
        && (!kw || j[0].toLowerCase().includes(kw)));
    return rows.length
      ? rows.map(({ j, i }) => jobCard(j, i)).join('')
      : `<div class="mat-empty">没有符合条件的任务</div>`;
  }

  function paintJobs() {
    const box = $('[data-job-list]');
    if (box) box.innerHTML = jobListHtml();
  }

  function updJobSel(card) {
    if (!card) return;
    const n = card.querySelectorAll('.jt.on').length;
    const el = card.querySelector('.jc-sel b');
    if (el) el.textContent = n;
  }

  VIEWS.jobs = () => {
    const counts = (k) => (k === 'all' ? DATA.jobs.length : DATA.jobs.filter((j) => j[2] === k).length);
    const kindCount = (k) => (k === 'all' ? DATA.jobs.length : DATA.jobs.filter((j) => j[1] === k).length);

    return `
    <div class="page">
      <div class="toolbar">
        <div class="seg">
          ${[['all', '全部'], ['图片', '图片'], ['视频', '视频']].map(([k, t]) => `
            <button class="chip${jobKind === k ? ' on' : ''}" type="button" data-job-kind="${k}">${t} ${kindCount(k)}</button>`).join('')}
        </div>
        <label class="search small-search">${ic('search')}<input placeholder="输入名称 / 货号搜索" data-job-kw value="${jobKw}"></label>
        <div class="toolbar-right">
          <span class="dim">缩略图里的水位 = 生成进度，灌满即完成</span>
          ${delBar('job')}
          ${btn('创建新任务', 'btn-primary', 'plus')}
        </div>
      </div>

      <div class="stat-strip">
        ${[['all', '全部'], ['执行中', '执行中'], ['部分完成', '部分完成'], ['执行中断', '执行中断'], ['已完成', '已完成'], ['已归档', '已归档']].map(([k, t]) => `
          <button class="strip-item${jobState === k ? ' on' : ''}" type="button" data-job-state="${k}"><b>${counts(k)}</b><span>${t}</span></button>`).join('')}
      </div>

      <div data-job-list>${jobListHtml()}</div>
    </div>`;
  };

  /* ---------------- 素材库：生成结果自动入库，可分类 / 搜索 / 排序 ---------------- */
  let matKind = 'all';
  let matKw = '';
  let matSort = 'new';
  let matView = 'grid';

  const matCount = (k) => (k === 'all' ? MAT.length : MAT.filter((m) => m.kind === k).length);
  const matTotal = () => MAT.reduce((s, m) => s + m.size, 0).toFixed(1);

  function matRows() {
    const kw = matKw.trim().toLowerCase();
    const rows = MAT.filter((m) => (matKind === 'all' || m.kind === matKind)
      && (!kw || m.name.toLowerCase().includes(kw) || m.sku.toLowerCase().includes(kw)));
    const cmp = {
      new: (a, b) => b.at.localeCompare(a.at),
      old: (a, b) => a.at.localeCompare(b.at),
      big: (a, b) => b.size - a.size,
      small: (a, b) => a.size - b.size
    }[matSort] || ((a, b) => b.at.localeCompare(a.at));
    return rows.slice().sort(cmp);
  }

  function matCard(m) {
    return `
      <article class="mat${m.kind === '视频' ? ' is-video' : ''}${matSel.has(m.name) ? ' on' : ''}" data-mat-name="${m.name}">
        <div class="mat-thumb">${thumb(m.seed, true)}
          <button class="card-tick" type="button" data-mat-tick="${m.name}">${ic('check')}</button>
          <button class="card-del" type="button" data-mat-del="${m.name}" title="删除">${ic('trash')}</button>
          <span class="mat-tag">${m.kind}</span>
          ${m.kind === '视频' ? `<span class="mat-play">${ic('play')}</span><span class="mat-dur">${m.dur}</span>` : ''}
        </div>
        <b title="${m.name}">${m.name}</b>
        <em>${m.sku} · ${m.size.toFixed(1)} MB</em>
        <em class="dim">${m.at}</em>
      </article>`;
  }

  function matGridHtml() {
    const rows = matRows();
    if (!rows.length) {
      return `<div class="mat-empty">没有符合条件的素材${matKw ? `：<b>${matKw}</b>` : ''}<br>换个文件名或货号试试</div>`;
    }
    if (matView === 'group') {
      const groups = new Map();
      rows.forEach((m) => {
        if (!groups.has(m.sku)) groups.set(m.sku, []);
        groups.get(m.sku).push(m);
      });
      return [...groups.entries()].map(([sku, list]) => {
        const size = list.reduce((s, x) => s + x.size, 0).toFixed(1);
        const imgs = list.filter((x) => x.kind === '图片').length;
        const vids = list.length - imgs;
        const names = list.map((x) => x.name).join('|');
        return `<section class="mat-group">
          <header>
            <b>${sku}</b>
            <span>${list.length} 个素材 · 图片 ${imgs} · 视频 ${vids} · ${size} MB</span>
            <em>最新 ${list[0].at}</em>
            <div class="grp-acts">
              <button class="btn btn-sm" type="button" data-grp-dl="${names}">${ic('download')}<span>整组下载</span></button>
              <button class="btn btn-sm" type="button" data-grp-del="${names}">${ic('trash')}<span>整组删除</span></button>
            </div>
          </header>
          <div class="mat-row">${list.map(matCard).join('')}</div>
        </section>`;
      }).join('');
    }
    return rows.map(matCard).join('');
  }

  function paintMat() {
    const box = $('[data-mat-grid]');
    if (!box) return;
    box.innerHTML = matGridHtml();
  }

  /* 素材预览（支持 ← → 在同一列表里翻页） */
  let pvMask = null;
  let pvList = [];
  let pvIdx = 0;

  function openPv(name) {
    pvList = matRows().map((x) => x.name);
    pvIdx = Math.max(0, pvList.indexOf(name));
    showPv();
  }

  function pvStep(d) {
    const n = pvIdx + d;
    if (n < 0 || n >= pvList.length) return;
    pvIdx = n;
    showPv();
  }

  function showPv() {
    const m = MAT.find((x) => x.name === pvList[pvIdx]);
    if (!m) return;
    if (!pvMask) {
      pvMask = document.createElement('div');
      pvMask.className = 'pv-mask';
      pvMask.hidden = true;
      pvMask.innerHTML = `
        <div class="pv-box">
          <header class="pv-head"><b data-pv-name></b><button class="pv-close" type="button" data-pv-close>×</button></header>
          <div class="pv-stage" data-pv-stage></div>
          <footer class="pv-foot">
            <span data-pv-meta></span>
            <span class="sp"></span>
            <div class="pv-nav">
              <button type="button" data-pv-prev title="上一张">‹</button>
              <span data-pv-count></span>
              <button type="button" data-pv-next title="下一张">›</button>
            </div>
            <button class="btn btn-sm" type="button" data-pv-copy>复制文件名</button>
            <button class="btn btn-sm" type="button">${ic('download')}<span>下载</span></button>
            <button class="btn btn-sm" type="button" data-pv-del>${ic('trash')}<span>删除</span></button>
          </footer>
        </div>`;
      document.body.appendChild(pvMask);
      pvMask.addEventListener('click', (e) => {
        if (e.target.closest('[data-pv-close]') || e.target === pvMask) { pvMask.hidden = true; return; }
        if (e.target.closest('[data-pv-prev]')) { pvStep(-1); return; }
        if (e.target.closest('[data-pv-next]')) { pvStep(1); return; }
        if (e.target.closest('[data-pv-copy]')) {
          const t = pvMask.querySelector('[data-pv-name]').textContent;
          navigator.clipboard?.writeText(t).then(() => pkToast('文件名已复制'), () => pkToast('复制失败'));
          return;
        }
        if (e.target.closest('[data-pv-del]')) {
          const name = pvList[pvIdx];
          askConfirm('删除这个素材？', name, () => {
            const rest = pvList.filter((n) => n !== name);
            matDelete([name]);
            if (rest.length) { pvList = rest; pvIdx = Math.min(pvIdx, rest.length - 1); showPv(); }
            else { pvMask.hidden = true; }
          });
        }
      });
    }
    pvMask.querySelector('[data-pv-name]').textContent = m.name;
    pvMask.querySelector('[data-pv-meta]').textContent = `${m.kind} · ${m.sku} · ${m.size.toFixed(1)} MB · ${m.at}`;
    pvMask.querySelector('[data-pv-stage]').innerHTML = m.kind === '视频'
      ? `<div class="pv-video">${thumb(m.seed, true)}<span class="pv-play">${ic('play')}</span>
           <span class="pv-note">原型演示：这里没有真实视频文件，只是播放器示意</span></div>`
      : `<div class="pv-image">${thumb(m.seed, true)}</div>`;
    pvMask.querySelector('[data-pv-count]').textContent = `${pvIdx + 1} / ${pvList.length}`;
    const prev = pvMask.querySelector('[data-pv-prev]');
    const next = pvMask.querySelector('[data-pv-next]');
    prev.disabled = pvIdx <= 0;
    next.disabled = pvIdx >= pvList.length - 1;
    pvMask.hidden = false;
  }

  const MAT_SORTS = [['new', '创作时间 · 最新'], ['old', '创作时间 · 最早'], ['big', '文件大小 · 从大到小'], ['small', '文件大小 · 从小到大']];

  VIEWS.assets = (v) => `
    <div class="page">
      <div class="toolbar">
        <div class="seg" data-mat-seg>
          ${[['all', '全部'], ['图片', '图片'], ['视频', '视频']].map(([k, t]) => `
            <button class="chip${matKind === k ? ' on' : ''}" type="button" data-mat-kind="${k}">${t} ${matCount(k)}</button>`).join('')}
        </div>
        <label class="search mat-search">${ic('search')}<input placeholder="搜索文件名 / 货号" data-mat-kw value="${matKw}"></label>
        <div class="toolbar-right">
          <span class="dim">共 ${MAT.length} 个 · ${matTotal()} MB · 生成后自动入库</span>
          <label class="mat-sortwrap">${ic('list')}
            <select class="mat-sort" data-mat-sort>
              ${MAT_SORTS.map(([v2, t]) => `<option value="${v2}"${matSort === v2 ? ' selected' : ''}>${t}</option>`).join('')}
            </select>
          </label>
          <div class="seg viewtoggle mat-viewtoggle">
            <button class="vt${matView === 'grid' ? ' on' : ''}" type="button" data-mat-view="grid">网格</button>
            <button class="vt${matView === 'group' ? ' on' : ''}" type="button" data-mat-view="group">按货号</button>
          </div>
          <div class="seg viewtoggle">${['大', '中', '小', '详'].map((t, i) => `<button class="vt${i === 0 ? ' on' : ''}" type="button">${t}</button>`).join('')}</div>
          ${delBar('mat')}
          <button class="btn" type="button">${ic('download')}<span>批量下载</span></button>
        </div>
      </div>
      <div class="mat-grid grid-size${matView === 'group' ? ' is-group' : ''}" data-size="lg" data-mat-grid>${matGridHtml()}</div>
    </div>`;

  /* 积分明细：筛选 / 分页 / 导出 CSV */
  let ledKind = 'all';
  let ledRange = 'all';
  let ledPage = 1;
  const LED_PAGE_SIZE = 8;
  const TODAY = '2026-11-05';

  const fmtAmt = (n) => (n > 0 ? '+' : '-') + Math.abs(n).toLocaleString('en-US');

  function ledRows() {
    const today = new Date(`${TODAY}T00:00:00`);
    return DATA.ledger.filter((l) => {
      if (ledKind === 'in' && l.amt < 0) return false;
      if (ledKind === 'out' && l.amt > 0) return false;
      if (ledRange !== 'all') {
        const d = new Date(`${l.day}T00:00:00`);
        const diff = Math.round((today - d) / 86400000);
        if (diff > Number(ledRange)) return false;
      }
      return true;
    });
  }

  function ledPageRows() {
    const all = ledRows();
    const total = Math.max(1, Math.ceil(all.length / LED_PAGE_SIZE));
    ledPage = Math.min(Math.max(1, ledPage), total);
    return { all, total, rows: all.slice((ledPage - 1) * LED_PAGE_SIZE, ledPage * LED_PAGE_SIZE) };
  }

  function exportLedger() {
    const rows = ledRows();
    const head = ['项目', '类型', '金额', '时间'];
    const body = rows.map((l) => [l.t, l.cat, String(l.amt), l.at]);
    const csv = '\ufeff' + [head, ...body]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `积分明细-${TODAY}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    pkToast(`已导出 ${rows.length} 条明细（CSV）`);
  }

  VIEWS.profile = () => {
    const led = ledPageRows();
    return `
    <div class="page">
      <section class="card">
        <header class="card-h"><h3>账号信息</h3><span class="dim">昵称和头像可以自己改</span></header>
        <div class="card-b">
          <div class="prof-head">
            <button class="prof-avatar" type="button" data-prof-avatar title="更换头像">
              ${profAvatar(64)}
              <span class="prof-cam">${ic('image')}</span>
            </button>
            <div class="prof-id">
              <div class="prof-nick" data-prof-nickrow>
                <b data-prof-nicktext>${PROF.nick}</b>
                <button class="btn btn-sm" type="button" data-prof-edit>修改昵称</button>
              </div>
              <span class="prof-mail">${PROF.email}</span>
            </div>
            <div class="prof-actions">
              <button class="btn btn-sm" type="button" data-acc="phone">换绑手机</button>
              <button class="btn btn-sm" type="button" data-acc="pwd">修改密码</button>
              <button class="btn btn-sm" type="button" data-acc="logout">退出登录</button>
            </div>
          </div>
          <div class="prof-grid">
            <div class="prof-cell"><span>套餐</span><b>年度企业版</b></div>
            <div class="prof-cell"><span>剩余积分</span><b class="hl">1,000,000</b></div>
            <div class="prof-cell"><span>有效期</span><b>2027-11-01</b></div>
            <div class="prof-cell"><span>并发</span><b>图片 4 · 视频 2</b></div>
          </div>
        </div>
      </section>

      <section class="card">
        <header class="card-h">
          <h3>积分明细</h3>
          <div class="led-tools">
            <div class="seg">
              ${[['all', '全部'], ['in', '充值'], ['out', '消耗']].map(([k, t]) => `
                <button class="chip${ledKind === k ? ' on' : ''}" type="button" data-led-kind="${k}">${t}</button>`).join('')}
            </div>
            <select class="mat-sort led-range" data-led-range>
              ${[['all', '全部时间'], ['7', '近 7 天'], ['30', '近 30 天']].map(([v, t]) => `
                <option value="${v}"${ledRange === v ? ' selected' : ''}>${t}</option>`).join('')}
            </select>
            <button class="btn btn-sm" type="button" data-led-export>${ic('download')}<span>导出账单</span></button>
          </div>
        </header>
        <div class="card-b">
          <table class="table tight prof-ledger"><tbody>
            ${led.rows.length ? led.rows.map((l) => `<tr>
              <td class="td-main"><b>${l.t}</b><em class="dim">${l.cat} · ${l.at}</em></td>
              <td class="num ${l.amt > 0 ? 'up' : ''}">${fmtAmt(l.amt)}</td></tr>`).join('')
              : `<tr><td class="dim" style="padding:24px 12px;text-align:center">这个条件下没有记录</td></tr>`}
          </tbody></table>
          <div class="led-pager">
            <span>共 ${led.all.length} 条 · 第 ${ledPage} / ${led.total} 页</span>
            <div class="pager-btns">
              <button type="button" data-led-page="prev" ${ledPage <= 1 ? 'disabled' : ''}>‹</button>
              <button type="button" class="on">${ledPage}</button>
              <button type="button" data-led-page="next" ${ledPage >= led.total ? 'disabled' : ''}>›</button>
            </div>
          </div>
        </div>
      </section>
    </div>`;
  };

  VIEWS.help = (v) => `
    <div class="page page-narrow">
      <section class="card">
        <div class="card-b faq">
          ${[
            ['怎么从一组商品图出全套素材？', '在「生图」里选商品套图，选商品 → 选目标素材类型（1:1 / 3:4）→ 开始生成，任务会出现在任务中心。'],
            ['视频生成的三步是什么？', '① 选商品鞋与视频模板 → ② 选穿搭 → ③ 出片。模板可多选，点选聚焦后可改提示词。'],
            ['积分怎么算？', '图片按张、视频按条计费，提交前在右侧「生成概览」会预估扣费，明细见个人中心。'],
            ['生成的素材在哪下载？', '素材库按白底图 / 效果图筛选，勾选后批量下载；任务详情里也能直接导出。']
          ].map(([q, a]) => `<details class="faq-item"><summary>${q}</summary><p>${a}</p></details>`).join('')}
        </div>
      </section>
    </div>`;

  /* ---------------- v2 专用的左侧二级栏 ---------------- */
  const SUBS = {
    workbench: ['今日概览', '快捷入口', '进行中的任务'],
    replicate: ['数据包', '新产品', '模板', '复刻生成', '打包导出'],
    products: ['全部商品', '本周新增', '已出图', '待出图', '按品牌分'],
    imagegen: ['白底图', '效果图', 'Logo 图', '批量任务'],
    videogen: ['电商成片', '图生视频', '图片生成', '我的模板'],
    models: ['全部模板', '产品展示', '剧情演绎', '口播', '穿搭', '场景模板'],
    jobs: ['全部任务', '执行中', '部分完成', '执行中断', '已完成', '已归档'],
    assets: ['全部素材', '白底图', '效果图', '视频', '回收站'],
    profile: ['账号信息', '积分明细', '用量统计'],
    help: ['快速开始', '常见问题', '联系支持']
  };

  /* ---------------- 通用：确认框 + 多选删除 ---------------- */
  let cfMask = null;
  function askConfirm(title, desc, onOk, okText) {
    if (!cfMask) {
      cfMask = document.createElement('div');
      cfMask.className = 'pk-mask';
      cfMask.hidden = true;
      cfMask.innerHTML = `<div class="cf-box">
        <div class="cf-head"><h3 data-cf-title></h3></div>
        <div class="cf-body" data-cf-desc></div>
        <div class="cf-foot">
          <button class="pk-btn" type="button" data-cf-no>取消</button>
          <button class="pk-btn danger" type="button" data-cf-yes>删除</button>
        </div>
      </div>`;
      document.body.appendChild(cfMask);
      cfMask.addEventListener('click', (e) => {
        if (e.target.closest('[data-cf-no]') || e.target === cfMask) { cfMask.hidden = true; cfMask._ok = null; return; }
        if (e.target.closest('[data-cf-yes]')) {
          const fn = cfMask._ok;
          cfMask.hidden = true;
          cfMask._ok = null;
          if (fn) fn();
        }
      });
    }
    cfMask.querySelector('[data-cf-title]').textContent = title;
    cfMask.querySelector('[data-cf-desc]').textContent = desc;
    cfMask.querySelector('[data-cf-yes]').textContent = okText || '删除';
    cfMask._ok = onOk;
    cfMask.hidden = false;
  }

  /* 通用表单弹层（换绑手机 / 改密码） */
  let formMask = null;
  function openForm(title, desc, fields, onSubmit) {
    if (!formMask) {
      formMask = document.createElement('div');
      formMask.className = 'pk-mask';
      formMask.hidden = true;
      formMask.innerHTML = `<div class="pk-dialog form-dialog">
        <div class="pk-head"><h3 data-fm-title></h3><button class="pk-close" type="button" data-fm-close>×</button></div>
        <div class="pk-body" data-fm-body></div>
        <div class="pk-foot"><span data-fm-desc></span><span class="sp"></span>
          <button class="pk-btn" type="button" data-fm-close>取消</button>
          <button class="pk-btn primary" type="button" data-fm-ok>确定</button></div>
      </div>`;
      document.body.appendChild(formMask);
      formMask.addEventListener('click', (e) => {
        if (e.target.closest('[data-fm-close]') || e.target === formMask) { formMask.hidden = true; return; }
        if (e.target.closest('[data-fm-ok]')) {
          const vals = {};
          formMask.querySelectorAll('[data-fm-field]').forEach((inp) => { vals[inp.dataset.fmField] = inp.value.trim(); });
          const fn = formMask._ok;
          formMask.hidden = true;
          if (fn) fn(vals);
          return;
        }
        const codeBtn = e.target.closest('[data-fm-code]');
        if (codeBtn) {
          pkToast('原型演示：不会真的发送短信');
          let n = 60;
          codeBtn.disabled = true;
          codeBtn.textContent = `${n}s 后重发`;
          const t = setInterval(() => {
            n -= 1;
            if (n <= 0) { clearInterval(t); codeBtn.disabled = false; codeBtn.textContent = '获取验证码'; }
            else codeBtn.textContent = `${n}s 后重发`;
          }, 1000);
        }
      });
    }
    formMask.querySelector('[data-fm-title]').textContent = title;
    formMask.querySelector('[data-fm-desc]').textContent = desc || '';
    formMask.querySelector('[data-fm-body]').innerHTML = fields.map((f) => `
      <div class="fm-field">
        <label>${f.label}</label>
        <div class="fm-line">
          <input class="inp" data-fm-field="${f.name}" type="${f.type || 'text'}"
                 placeholder="${f.placeholder || ''}" value="${f.value || ''}">
          ${f.code ? `<button class="btn btn-sm" type="button" data-fm-code>获取验证码</button>` : ''}
        </div>
      </div>`).join('');
    formMask._ok = onSubmit;
    formMask.hidden = false;
    const first = formMask.querySelector('input');
    if (first) first.focus();
  }

  const matSel = new Set();
  const libSel = new Set();
  const tplSel = new Set();
  const jobSel = new Set();

  function matDelete(names) {
    if (!names.length) return;
    const set = new Set(names);
    for (let i = MAT.length - 1; i >= 0; i--) if (set.has(MAT[i].name)) MAT.splice(i, 1);
    names.forEach((n) => matSel.delete(n));
    matStore();
    pkToast(`已删除 ${names.length} 个素材`);
    renderView(window.__SHORE_VER__);
  }

  function libDelete(names) {
    if (!names.length) return;
    const set = new Set(names);
    for (let i = LIB.length - 1; i >= 0; i--) if (set.has(LIB[i].name)) LIB.splice(i, 1);
    names.forEach((n) => libSel.delete(n));
    libStore();
    pkToast(`已删除 ${names.length} 个复刻包`);
    renderSide(window.__SHORE_VER__);
    renderView(window.__SHORE_VER__);
  }

  function tplDelete(names) {
    if (!names.length) return;
    const set = new Set(names);
    DATA.templates = DATA.templates.filter((t) => !set.has(t[0]));
    names.forEach((n) => tplSel.delete(n));
    pkToast(`已删除 ${names.length} 个模板`);
    renderView(window.__SHORE_VER__);
  }

  function jobDelete(names) {
    if (!names.length) return;
    const set = new Set(names);
    DATA.jobs = DATA.jobs.filter((j) => !set.has(j[0]));
    names.forEach((n) => jobSel.delete(n));
    pkToast(`已删除 ${names.length} 个任务`);
    renderView(window.__SHORE_VER__);
  }

  const DEL_MAP = {
    mat: { sel: matSel, fn: matDelete, word: '素材' },
    lib: { sel: libSel, fn: libDelete, word: '复刻包' },
    tpl: { sel: tplSel, fn: tplDelete, word: '模板' },
    job: { sel: jobSel, fn: jobDelete, word: '任务' }
  };

  const delBar = (scope) => {
    const cfg = DEL_MAP[scope];
    const n = cfg.sel.size;
    return `<button class="btn btn-sm${n ? ' btn-danger' : ''}" type="button" data-sel-del="${scope}" ${n ? '' : 'disabled'}>
      ${ic('trash')}<span>删除所选${n ? ' ' + n : ''}</span></button>`;
  };

  function refreshDelBar(scope) {
    const btn = document.querySelector(`[data-sel-del="${scope}"]`);
    if (!btn) return;
    const n = DEL_MAP[scope].sel.size;
    const span = btn.querySelector('span');
    if (span) span.textContent = n ? `删除所选 ${n}` : '删除所选';
    btn.classList.toggle('btn-danger', n > 0);
    btn.disabled = !n;
  }

  /* ---------------- 素材来源选择（上传本地图片 / 从商品库选择） ---------------- */
  const PK = { mask: null, trigger: null, mode: 'local', local: [], lib: [], keyword: '' };

  function pkToast(msg) {
    let t = document.getElementById('pkToast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'pkToast';
      t.className = 'pk-toast';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(pkToast._t);
    pkToast._t = setTimeout(() => t.classList.remove('on'), 1900);
  }

  function ensurePk() {
    if (PK.mask) return PK.mask;
    const m = document.createElement('div');
    m.className = 'pk-mask';
    m.hidden = true;
    m.innerHTML = `
      <div class="pk-dialog">
        <div class="pk-head">
          <h3>选择素材</h3>
          <span class="sub">本地图片 / 商品库，两种来源都支持</span>
          <button class="pk-close" type="button" data-pk-act="close">×</button>
        </div>
        <div class="pk-tabs">
          <button class="pk-tab on" type="button" data-pk-mode="local">上传本地图片</button>
          <button class="pk-tab" type="button" data-pk-mode="lib">从商品库选择</button>
        </div>
        <div class="pk-body">
          <div class="pk-pane" data-pane="local">
            <label class="pk-drop">
              <b>点击或拖拽上传图片</b>
              <span>支持 JPG / PNG / WEBP，可多选</span>
              <input type="file" accept="image/*" multiple hidden data-pk-file>
            </label>
            <div class="pk-thumbs" data-pk-thumbs></div>
          </div>
          <div class="pk-pane" data-pane="lib" hidden>
            <label class="pk-search">${ic('search')}<input placeholder="搜索文件夹名（品牌-货号）" data-pk-kw></label>
            <div class="pk-grid" data-pk-grid></div>
          </div>
        </div>
        <div class="pk-foot">
          <span data-pk-count>已选 0 张</span>
          <span class="sp"></span>
          <button class="pk-btn" type="button" data-pk-act="close">取消</button>
          <button class="pk-btn primary" type="button" data-pk-act="ok">确定</button>
        </div>
      </div>`;
    document.body.appendChild(m);
    m.addEventListener('click', onPkClick);
    m.addEventListener('change', onPkFile);
    m.addEventListener('input', (e) => {
      if (e.target.matches('[data-pk-kw]')) { PK.keyword = e.target.value.trim(); renderPkGrid(); }
    });
    PK.mask = m;
    return m;
  }

  function pkCount() { return PK.local.length + PK.lib.length; }

  /* ---- 商品库（复刻成品库） ---- */
  function nowStr() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function addToLib() {
    const name = `${R_BRAND}-${R_SKU}`;
    if (LIB.some((p) => p.name === name)) { pkToast('商品库里已经有这个文件夹了'); return; }
    LIB.unshift({
      name, brand: R_BRAND, sku: R_SKU,
      main: 5, detail: 12, files: 18, size: '46 MB',
      at: nowStr(), seed: LIB.length + 3
    });
    pkToast(`已存入商品库：${name}`);
    // 复刻产物同时自动进素材库
    const at = nowStr();
    for (let i = 5; i >= 1; i--) {
      MAT.unshift({ kind: '图片', name: `${R_SKU}_主图_0${i}.jpg`, sku: R_SKU, size: 1.6 + i * 0.1, at, seed: i });
    }
    for (let i = 12; i >= 1; i--) {
      MAT.unshift({ kind: '图片', name: `${R_SKU}_详情_${String(i).padStart(2, '0')}.jpg`, sku: R_SKU, size: 2.8 + i * 0.12, at, seed: i });
    }
    libStore();
    matStore();
    renderSide(window.__SHORE_VER__);
    renderView(window.__SHORE_VER__);
  }

  function renderPkGrid() {
    const box = PK.mask.querySelector('[data-pk-grid]');
    const kw = PK.keyword.toLowerCase();
    const rows = LIB
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => !kw || p.name.toLowerCase().includes(kw));
    box.innerHTML = rows.length
      ? rows.map(({ p, i }) => `
        <article class="pk-prod${PK.lib.includes(i) ? ' on' : ''}" data-pk-prod="${i}">
          <div class="im">${thumb(p.seed)}</div>
          <b>${p.name}</b><em>主图 ${p.main} · 详情 ${p.detail}</em>
        </article>`).join('')
      : `<div class="pk-empty">商品库还没有复刻包。<br>去「商品复刻」把五步走完，在第 5 步点「存入商品库」，这里就能选到了。</div>`;
  }

  function renderPk() {
    const m = PK.mask;
    m.querySelectorAll('[data-pk-mode]').forEach((b) => b.classList.toggle('on', b.dataset.pkMode === PK.mode));
    m.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== PK.mode; });
    m.querySelector('[data-pk-thumbs]').innerHTML = PK.local
      .map((u, i) => `<div class="pk-thumb"><img src="${u}" alt=""><i data-pk-del="${i}">×</i></div>`)
      .join('');
    renderPkGrid();
    m.querySelector('[data-pk-count]').textContent = `已选 ${pkCount()} 张`;
  }

  function onPkClick(e) {
    const modeBtn = e.target.closest('[data-pk-mode]');
    if (modeBtn) { PK.mode = modeBtn.dataset.pkMode; renderPk(); return; }

    const del = e.target.closest('[data-pk-del]');
    if (del) { PK.local.splice(Number(del.dataset.pkDel), 1); renderPk(); return; }

    const prod = e.target.closest('[data-pk-prod]');
    if (prod) {
      const i = Number(prod.dataset.pkProd);
      PK.lib = PK.lib.includes(i) ? PK.lib.filter((x) => x !== i) : [...PK.lib, i];
      renderPk();
      return;
    }

    const act = e.target.closest('[data-pk-act]');
    if (!act) return;
    if (act.dataset.pkAct === 'close') { closePk(); return; }
    if (act.dataset.pkAct === 'ok') { commitPk(); }
  }

  function onPkFile(e) {
    const input = e.target.closest('[data-pk-file]');
    if (!input || !input.files || !input.files.length) return;
    Array.from(input.files).slice(0, 9).forEach((f) => {
      if (!f.type.startsWith('image/')) return;
      PK.local.push(URL.createObjectURL(f));
    });
    input.value = '';
    renderPk();
  }

  function closePk() { if (PK.mask) PK.mask.hidden = true; PK.trigger = null; }

  function commitPk() {
    const trigger = PK.trigger;
    const items = [
      ...PK.local.map((u) => ({ kind: 'local', src: u })),
      ...PK.lib.map((i) => ({ kind: 'lib', src: LIB[i].name, svg: thumb(LIB[i].seed) }))
    ];
    if (!items.length) { pkToast('还没选素材'); return; }
    const holder = trigger ? trigger.closest('.qk-drop, .zy-card-top, .pk-slot, .qk-field') : null;
    if (holder) {
      let box = holder.querySelector('.pk-picked');
      if (!box) { box = document.createElement('div'); box.className = 'pk-picked'; holder.appendChild(box); }
      box.innerHTML = items.map((it) => `
        <div class="it">${it.kind === 'lib' ? it.svg : `<img src="${it.src}" alt="">`}
          <em>${it.kind === 'lib' ? it.src : '本地图片'}</em></div>`).join('');
    }
    pkToast(`已选入 ${items.length} 张素材`);
    closePk();
  }

  function openPk(trigger) {
    const m = ensurePk();
    PK.trigger = trigger;
    PK.local = [];
    PK.lib = [];
    PK.mode = 'local';
    PK.keyword = '';
    const kw = m.querySelector('[data-pk-kw]');
    if (kw) kw.value = '';
    renderPk();
    m.hidden = false;
  }

  /* ---------------- 渲染 ---------------- */
  let cur = 'workbench';

  function renderSide(ver) {
    let html = '';
    let lastGroup = null;
    NAV.forEach((n) => {
      if (n.group && n.group !== lastGroup) {
        html += `<div class="nav-group">${n.group}</div>`;
        lastGroup = n.group;
      }
      html += `<button class="nav-item" data-nav="${n.id}" type="button" title="${n.label}">${ic(n.icon)}<span>${n.label}</span>${n.id === 'products' && LIB.length ? `<em class="nav-badge">${LIB.length}</em>` : ''}</button>`;
    });
    const side = $('[data-slot="nav"]');
    if (side) side.innerHTML = html;
    const top = $('[data-slot="topnav"]');
    if (top) top.innerHTML = NAV.map((n) => `<button class="topnav-item" data-nav="${n.id}" type="button">${n.label}</button>`).join('');
    const acc = $('[data-slot="account"]');
    if (acc) {
      acc.innerHTML = `${PROF.avatar
        ? `<img class="avatar" src="${PROF.avatar}" alt="头像" style="object-fit:cover">`
        : `<span class="avatar">${(PROF.nick || '测').slice(0, 1)}</span>`}
        <div><b>${PROF.nick}</b><span class="dim" style="font-size:10.5px">年度企业版</span></div>`;
    }
  }

  function renderView(ver) {
    const view = $('[data-slot="view"]');
    if (!view) return;
    const body = (VIEWS[cur] || VIEWS.workbench)(ver);
    const sub = SUBS[cur] || [];
    const subnav = ver === 'v2' ? `
      <aside class="subnav">
        <div class="subnav-title">${(NAV.find((n) => n.id === cur) || {}).label}</div>
        ${sub.map((s, i) => `<button class="subnav-item${i === 0 ? ' on' : ''}" type="button">${s}</button>`).join('')}
      </aside>` : '';
    view.innerHTML = `<div class="view-inner">${subnav}${body}</div>`;
    syncActive();
  }

  function syncActive() {
    $$('[data-nav]').forEach((b) => b.classList.toggle('on', b.dataset.nav === cur));
    const title = (NAV.find((n) => n.id === cur) || {}).label || '';
    document.title = `Shoes Shore · ${title}`;
    const crumb = $('[data-slot="crumb"]');
    if (crumb) crumb.textContent = title;
    const sw = $('[data-slot="switcher"]');
    if (sw) {
      const ver = window.__SHORE_VER__ || 'v1';
      sw.innerHTML = ['v1', 'v2', 'v3']
        .map((v) => `<a class="vs${v === ver ? ' on' : ''}" href="${v}.html#${cur}" title="切到${v.toUpperCase()}">${v.slice(1).toUpperCase()}</a>`)
        .join('');
    }
    location.hash = cur;
  }

  function go(id) {
    if (!VIEWS[id]) return;
    cur = id;
    renderView(window.__SHORE_VER__);
    const vp = $('[data-slot="view"]');
    if (vp) vp.scrollTop = 0;
  }

  /* 大 / 中 / 小 / 详 四档展示密度：只改网格的 data-size，尺寸全交给 CSS */
  const SIZE_MAP = { 大: 'lg', 中: 'md', 小: 'sm', 详: 'detail' };
  function setTileSize(vt) {
    const box = vt.closest('.viewtoggle');
    if (box) $$('.vt', box).forEach((b) => b.classList.toggle('on', b === vt));
    const size = SIZE_MAP[vt.textContent.trim()] || 'lg';
    const scope = vt.closest('.page') || document;
    $$('.grid-size', scope).forEach((g) => { g.dataset.size = size; });
  }

  function boot(ver) {
    window.__SHORE_VER__ = ver;
    document.body.classList.add(ver);
    renderSide(ver);
    const fromHash = (location.hash || '').replace('#', '');
    cur = VIEWS[fromHash] ? fromHash : 'workbench';
    renderView(ver);
    document.addEventListener('click', (e) => {
      /* 删除与多选（放在最前，避免被卡片点击吃掉） */
      const tick = e.target.closest('[data-mat-tick],[data-lib-tick],[data-tpl-tick],[data-job-tick]');
      if (tick) {
        const map = [
          ['matTick', matSel, 'mat'], ['libTick', libSel, 'lib'],
          ['tplTick', tplSel, 'tpl'], ['jobTick', jobSel, 'job']
        ];
        for (const [k, set, scope] of map) {
          if (tick.dataset[k] !== undefined) {
            const name = tick.dataset[k];
            set.has(name) ? set.delete(name) : set.add(name);
            tick.closest('.mat, .prod, .wall-item, .job-card')?.classList.toggle('on', set.has(name));
            refreshDelBar(scope);
            return;
          }
        }
      }
      const one = e.target.closest('[data-mat-del],[data-lib-del],[data-tpl-del],[data-job-del]');
      if (one) {
        const d = one.dataset;
        if (d.matDel) { askConfirm('删除这个素材？', d.matDel, () => matDelete([d.matDel])); return; }
        if (d.libDel) { askConfirm('删除这个复刻包？', d.libDel, () => libDelete([d.libDel])); return; }
        if (d.tplDel) { askConfirm('删除这个模板？', d.tplDel, () => tplDelete([d.tplDel])); return; }
        if (d.jobDel) { askConfirm('删除这个任务？', d.jobDel, () => jobDelete([d.jobDel])); return; }
      }
      const sd = e.target.closest('[data-sel-del]');
      if (sd) {
        const cfg = DEL_MAP[sd.dataset.selDel];
        const names = [...cfg.sel];
        if (!names.length) return;
        askConfirm(`删除选中的 ${names.length} 个${cfg.word}？`, '删除后不可恢复（原型演示，只影响当前页面数据）', () => cfg.fn(names));
        return;
      }
      const gdel = e.target.closest('[data-grp-del]');
      if (gdel) {
        const names = gdel.dataset.grpDel.split('|');
        askConfirm(`删除整个货号的 ${names.length} 个素材？`, gdel.closest('.mat-group')?.querySelector('b')?.textContent || '', () => matDelete(names));
        return;
      }
      const gdl = e.target.closest('[data-grp-dl]');
      if (gdl) {
        pkToast(`整组下载 ${gdl.dataset.grpDl.split('|').length} 个文件（原型示意）`);
        return;
      }

      /* 个人中心：改昵称 / 换头像 */
      if (e.target.closest('[data-prof-avatar]')) { profPickAvatar(); return; }
      if (e.target.closest('[data-prof-edit]')) {
        const row = document.querySelector('[data-prof-nickrow]');
        if (row) {
          row.innerHTML = `<input class="inp prof-nickin" data-prof-input value="${PROF.nick}" maxlength="16">
            <button class="btn btn-sm btn-primary" type="button" data-prof-save>保存</button>
            <button class="btn btn-sm" type="button" data-prof-cancel>取消</button>`;
          const inp = document.querySelector('[data-prof-input]');
          if (inp) { inp.focus(); inp.select(); }
        }
        return;
      }
      if (e.target.closest('[data-prof-save]')) {
        const inp = document.querySelector('[data-prof-input]');
        const v = inp ? inp.value.trim() : '';
        if (v) { PROF.nick = v; profStore(); pkToast('昵称已更新'); renderSide(window.__SHORE_VER__); }
        renderView(window.__SHORE_VER__);
        return;
      }
      if (e.target.closest('[data-prof-cancel]')) { renderView(window.__SHORE_VER__); return; }

      /* 官方通知 */
      const nt = e.target.closest('[data-notice]');
      if (nt) {
        nt.classList.toggle('open');
        nt.classList.remove('unread');
        const em = nt.querySelector('em');
        if (em) em.textContent = em.textContent.replace(' · 未读', '');
        return;
      }
      if (e.target.closest('[data-notice-all]')) {
        document.querySelectorAll('.notice.unread').forEach((n) => {
          n.classList.remove('unread');
          const em = n.querySelector('em');
          if (em) em.textContent = em.textContent.replace(' · 未读', '');
        });
        pkToast('通知已全部标为已读');
        return;
      }

      /* 账号操作：换绑手机 / 改密码 / 退出登录 */
      const acc = e.target.closest('[data-acc]');
      if (acc) {
        const k = acc.dataset.acc;
        if (k === 'phone') {
          openForm('换绑手机号', '原型演示：不会真的发送短信', [
            { name: 'old', label: '当前手机号', value: '138****8888' },
            { name: 'phone', label: '新手机号', placeholder: '请输入 11 位手机号' },
            { name: 'code', label: '验证码', placeholder: '6 位验证码', code: true }
          ], (v) => {
            if (!v.phone || !v.code) { pkToast('手机号和验证码都要填'); return; }
            if (!/^1\d{10}$/.test(v.phone)) { pkToast('手机号格式不对'); return; }
            pkToast('已提交换绑申请（原型，不会真的生效）');
          });
          return;
        }
        if (k === 'pwd') {
          openForm('修改密码', '原型演示：不会真的修改账号密码', [
            { name: 'old', label: '当前密码', type: 'password' },
            { name: 'new', label: '新密码', type: 'password', placeholder: '至少 8 位' },
            { name: 'again', label: '确认新密码', type: 'password' }
          ], (v) => {
            if (!v.old || !v.new) { pkToast('请把密码填完整'); return; }
            if (v.new.length < 8) { pkToast('新密码至少 8 位'); return; }
            if (v.new !== v.again) { pkToast('两次输入的新密码不一致'); return; }
            pkToast('密码已更新（原型，不会真的生效）');
          });
          return;
        }
        if (k === 'logout') {
          askConfirm('退出登录？', '原型演示：不会真的登出', () => pkToast('已退出登录（原型）'), '退出');
          return;
        }
      }

      /* 积分明细：筛选 / 翻页 / 导出 */
      const lk = e.target.closest('[data-led-kind]');
      if (lk) { ledKind = lk.dataset.ledKind; ledPage = 1; renderView(window.__SHORE_VER__); return; }
      const lp = e.target.closest('[data-led-page]');
      if (lp) { ledPage += lp.dataset.ledPage === 'next' ? 1 : -1; renderView(window.__SHORE_VER__); return; }
      if (e.target.closest('[data-led-export]')) { exportLedger(); return; }

      const nav = e.target.closest('[data-nav]');
      if (nav) { go(nav.dataset.nav); return; }
      const rs = e.target.closest('[data-rstep]');
      if (rs) { rstep = Number(rs.dataset.rstep) || 1; renderView(window.__SHORE_VER__); return; }
      const ig = e.target.closest('[data-igen]');
      if (ig) { igenTab = ig.dataset.igen; renderView(window.__SHORE_VER__); return; }
      const pk = e.target.closest('[data-pick]');
      if (pk && !e.target.closest('[data-pk-act]')) { e.preventDefault(); openPk(pk); return; }
      const libSave = e.target.closest('[data-lib-save]');
      if (libSave) { addToLib(); return; }
      const mk = e.target.closest('[data-mat-kind]');
      if (mk) { matKind = mk.dataset.matKind; renderView(window.__SHORE_VER__); return; }
      const mv = e.target.closest('[data-mat-view]');
      if (mv) { matView = mv.dataset.matView; renderView(window.__SHORE_VER__); return; }
      const mc = e.target.closest('.mat');
      if (mc && mc.dataset.matName && !e.target.closest('.mat-tick')) { openPv(mc.dataset.matName); return; }
      const jk = e.target.closest('[data-job-kind]');
      if (jk) { jobKind = jk.dataset.jobKind; renderView(window.__SHORE_VER__); return; }
      const jst = e.target.closest('[data-job-state]');
      if (jst) { jobState = jst.dataset.jobState; renderView(window.__SHORE_VER__); return; }
      const jck = e.target.closest('[data-jt-check]');
      if (jck) {
        const t = jck.closest('.jt');
        t.classList.toggle('on');
        updJobSel(t.closest('.job-card'));
        return;
      }
      const jal = e.target.closest('[data-jt-all]');
      if (jal) {
        const card = jal.closest('.job-card');
        const tiles = [...card.querySelectorAll('.jt.done')];
        const allOn = tiles.every((t) => t.classList.contains('on'));
        tiles.forEach((t) => t.classList.toggle('on', !allOn));
        updJobSel(card);
        return;
      }
      if (e.target.closest('.rfoot .btn-primary')) {
        rstep = Math.min(5, rstep + 1); renderView(window.__SHORE_VER__); return;
      }
      if (e.target.closest('.rfoot .btn')) {
        rstep = Math.max(1, rstep - 1); renderView(window.__SHORE_VER__); return;
      }
      const vt = e.target.closest('.vt');
      if (vt) { setTileSize(vt); return; }
      const a = e.target.closest('a[href^="#"]');
      if (a) { const id = a.getAttribute('href').slice(1); if (VIEWS[id]) { e.preventDefault(); go(id); } }
    });
    window.addEventListener('hashchange', () => {
      const id = (location.hash || '').replace('#', '');
      if (VIEWS[id] && id !== cur) { cur = id; renderView(ver); }
    });
    document.addEventListener('input', (e) => {
      if (e.target.matches('[data-mat-kw]')) { matKw = e.target.value; paintMat(); }
      if (e.target.matches('[data-job-kw]')) { jobKw = e.target.value; paintJobs(); }
    });
    document.addEventListener('change', (e) => {
      if (e.target.matches('[data-mat-sort]')) { matSort = e.target.value; paintMat(); }
      if (e.target.matches('[data-led-range]')) { ledRange = e.target.value; ledPage = 1; renderView(window.__SHORE_VER__); }
    });
    document.addEventListener('keydown', (e) => {
      if (!pvMask || pvMask.hidden) {
        if (e.key === 'Enter' && e.target.matches('[data-prof-input]')) {
          const v = e.target.value.trim();
          if (v) { PROF.nick = v; profStore(); pkToast('昵称已更新'); renderSide(window.__SHORE_VER__); }
          renderView(window.__SHORE_VER__);
        }
        return;
      }
      if (e.key === 'ArrowLeft') { pvStep(-1); }
      else if (e.key === 'ArrowRight') { pvStep(1); }
      else if (e.key === 'Escape') { pvMask.hidden = true; }
    });
  }

  window.Shore = { boot, go, NAV };
})();
