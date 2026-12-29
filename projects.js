// Elstool 首页配置。图片路径以 website 目录为起点，用 / 分隔。
// 工具列表顺序即默认顺序。站内项目用 id 对应同名目录，外站另填 url。
// icon 指向你提供的图片，留空时显示文字。更换图标不用改页面或构建脚本。
const PROJECTS = [
  {
    id: 'undead_dragon_weapon',
    name: '死龙模拟器',
    icon: 'undeaddragon.png',
    accent: '#8646cb',
    description: '模拟武器变换，估算 ED 消耗',
    keywords: '死龙武器 洗练 洗炼 词条 分值 龙武 silong sl undead dragon weapon'
  },
  {
    id: 'nebulon_armor',
    name: '涅博隆作战服模拟器',
    icon: 'nebulonarmor.png',
    accent: '#3962c5',
    description: '模拟防具词条，计算变换分值',
    keywords: '涅伯隆 作战服 防具 变换 洗练 洗炼 nbl niebolong armor'
  },
  {
    id: 'team_break',
    name: '破防计算器',
    icon: 'armorbreak.png',
    accent: '#cc4028',
    description: '搭配职业技能，计算队伍破防',
    keywords: '减伤 辅助 无视 防御 buff 组队 pofang pf team break'
  },
  {
    id: 'weekly',
    name: '周常记录',
    icon: 'yincang.png',
    accent: '#097c63',
    description: '追踪多账号副本进度与 ED',
    keywords: '每周 周本 进度 完成率 统计 历史 zc zhouchang weekly'
  },
  {
    id: 'ice_burner',
    name: '冰装模拟器',
    icon: 'iceburner.png',
    accent: '#087aa7',
    description: '自由搭配冰装，对比属性差异',
    keywords: '时装 套装 面板 冰机 魔法石 装备库 bz bingzhuang ice burner'
  },
  {
    id: 'benefit',
    name: '这个收益高吗？',
    icon: 'benefit/icon.svg',
    accent: '#287354',
    description: '对比换装前后，计算属性收益',
    keywords: '收益计算 属性收益 道具 换装 正属性 负属性 面板 压制 shouyi sy benefit'
  },
  {
    id: 'Atma_magic_stone',
    name: '222石头合成收益/模拟',
    icon: 'Atma_magic_stone/icon.webp',
    accent: '#b07a2a',
    description: '计算石头合成收益，模拟合成消耗',
    keywords: '222 石头 阿特玛 魔法石 合成 收益 模拟 盛开 atma magic stone'
  }
];

// 标题是 Elstool 文字。题图和标签页小图标都可留空。
// 按钮图标留空时沿用原有界面控件，填入图片路径即可逐个替换。
const SITE = {
  banner: 'KEmaster.png',
  favicon: '',
  uiIcons: {
    home: '', star: '', starred: '', history: '', alarm: '',
    moon: '', sun: '', search: '', close: '', right: '', external: '',
    down: '', sort: '', grid: '', list: '', check: '', lock: '', trash: ''
  }
};

if (typeof module !== 'undefined') module.exports = { PROJECTS, SITE };
