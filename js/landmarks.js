// Exact orthographic projection from Blender camera `10_校园总平面`
// pos=(0, -13, 420), ortho_scale=345, aspect=2560/2150
// Blender (X, Y, Z) -> Three.js glTF (x = X, y = Z, z = -Y)
export const MAP_BOUNDS = {
  minX: -172.5,
  maxX: 172.5,
  width: 345.0,
  minZ: -131.873,
  maxZ: 157.873,
  depth: 289.746,
};

export function worldToMapUV(x, z) {
  const u = (x - MAP_BOUNDS.minX) / MAP_BOUNDS.width;
  const v = (z - MAP_BOUNDS.minZ) / MAP_BOUNDS.depth;
  return { u, v };
}

export function mapUVToWorld(u, v) {
  const x = MAP_BOUNDS.minX + u * MAP_BOUNDS.width;
  const z = MAP_BOUNDS.minZ + v * MAP_BOUNDS.depth;
  return { x, z };
}

// 12 Iconic Landmarks + Collectible Stamps in Three.js coordinates (x, y, z)
// yaw = 0 faces -Z (North, straight from gate down Royal Palm Avenue!)
export const LANDMARKS = [
  {
    id: 'gate',
    name: '潮阳林百欣校门',
    shortName: '学校正门',
    emoji: '🏛️',
    desc: '棉西路弧形砖墙正门与“潮陽林百欣中學”金字校牌',
    spawn: [55.3, 0.15, 155.5],
    stampPos: [55.3, 0.15, 148.5],
    yaw: 0,
  },
  {
    id: 'palm_ave',
    name: '王棕大道',
    shortName: '王棕大道',
    emoji: '🌴',
    desc: '成列挺拔王棕夹道，直望假山与“严勤实活”校训',
    spawn: [54.4, 0.15, 114.0],
    stampPos: [54.4, 0.15, 96.0],
    yaw: 0,
  },
  {
    id: 'rockery',
    name: '假山与山腰亭',
    shortName: '假山水池',
    emoji: '⛰️',
    desc: '双峰太湖石假山、镜面水池与山腰小亭',
    spawn: [54.5, 0.15, 57.0],
    stampPos: [54.5, 0.15, 51.0],
    yaw: 0,
  },
  {
    id: 'garden',
    name: '教学楼 · 空中花园',
    shortName: '空中花园',
    emoji: '🌺',
    desc: '双内院中心 BZH 三分区花坛、三友园竹影与红扶手连廊',
    spawn: [44.5, 0.3, 18.0],
    stampPos: [38.0, 0.3, 12.0],
    yaw: 0.35,
  },
  {
    id: 'library',
    name: '图书馆正门',
    shortName: '图书馆',
    emoji: '📚',
    desc: '白砖斜梁二层馆舍与绿树环抱的门前广场',
    spawn: [79.6, 0.15, 24.5],
    stampPos: [78.0, 0.15, 16.5],
    yaw: 0.12,
  },
  {
    id: 'zonghe',
    name: '综合楼 · 乒乓球厅',
    shortName: '综合楼',
    emoji: '🏓',
    desc: '综合楼西侧敞廊、首层架空乒乓球厅与楼上中庭',
    spawn: [63.5, 0.2, 84.0],
    stampPos: [68.5, 0.4, 56.0],
    yaw: -0.45,
  },
  {
    id: 'track',
    name: '田径操场与圆塔',
    shortName: '田径操场',
    emoji: '🏃',
    desc: '红绿塑胶跑道与南教学楼标志性弧面圆塔楼梯',
    spawn: [22.0, 0.15, 82.0],
    stampPos: [26.0, 0.15, 62.0],
    yaw: -0.18,
  },
  {
    id: 'gym',
    name: '林余宝珠体育馆',
    shortName: '体育馆',
    emoji: '🏀',
    desc: '蓝顶弧形体育馆与馆内十级四色看台实景',
    spawn: [117.0, 0.15, -6.0],
    stampPos: [117.0, 0.15, -18.0],
    yaw: 0,
  },
  {
    id: 'pavilion',
    name: '北院二层四方亭',
    shortName: '四方亭',
    emoji: '🏮',
    desc: '白瓷红杆二层空中步道、五育石浮雕与红瓦四坡亭',
    spawn: [24.0, 4.0, -21.0],
    stampPos: [20.5, 4.0, -24.5],
    yaw: 0.65,
  },
  {
    id: 'science_court',
    name: '科学楼 · 西庭半圆梯',
    shortName: '科学楼西庭',
    emoji: '🌀',
    desc: '拓宽改造的科学楼西中庭、半圆悬挑敞开楼梯与高棕榈院',
    spawn: [-10.0, 0.2, -37.0],
    stampPos: [-10.5, 0.2, -44.0],
    yaw: 0.1,
  },
  {
    id: 'ivy_court',
    name: '教研楼 · 爬山虎打卡院',
    shortName: '爬山虎中庭',
    emoji: '🌿',
    desc: '绿意盎然的爬山虎藤毯双墙与双色马赛克廊柱打卡中庭',
    spawn: [55.6, 0.2, -73.0],
    stampPos: [55.6, 0.2, -65.0],
    yaw: Math.PI,
  },
  {
    id: 'canteen',
    name: '生活区 · 食堂与宿舍',
    shortName: '食堂与宿舍',
    emoji: '🍜',
    desc: '穿过地下通道即达的 A/B/C 六层回字形宿舍与食堂楼',
    spawn: [-49.5, 0.15, -45.0],
    stampPos: [-49.5, 0.15, -53.0],
    yaw: 0,
  },
];

export const AERIAL_PRESET = {
  pos: [52, 86, 175],
  yaw: 0.12,
  pitch: -0.45,
};

export function detectZoneName(x, z) {
  let nearest = LANDMARKS[0];
  let bestD2 = Infinity;
  for (const lm of LANDMARKS) {
    const dx = x - lm.stampPos[0];
    const dz = z - lm.stampPos[2];
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      nearest = lm;
    }
  }
  if (bestD2 < 2400) return nearest.shortName;
  if (x < -18) return '生活区';
  if (z < -65) return '北区校园';
  if (x > 95) return '东侧运动区';
  return '百欣校园';
}
