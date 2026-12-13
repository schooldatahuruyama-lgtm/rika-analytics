// 理科クエストの教材から tools/build-map.mjs が作った表。手で直さない（教材が増えたら作り直す）。
export const UNITS = [
  {
    "id": "basics",
    "title": "観察と実験の基本",
    "grade": 1,
    "field": "生物",
    "hasContent": true
  },
  {
    "id": "light",
    "title": "光の世界",
    "grade": 1,
    "field": "物理",
    "hasContent": true
  },
  {
    "id": "sound",
    "title": "音の世界",
    "grade": 1,
    "field": "物理",
    "hasContent": true
  },
  {
    "id": "force",
    "title": "力のはたらき",
    "grade": 1,
    "field": "物理",
    "hasContent": true
  },
  {
    "id": "substance",
    "title": "身のまわりの物質",
    "grade": 1,
    "field": "化学",
    "hasContent": true
  },
  {
    "id": "solution",
    "title": "水溶液",
    "grade": 1,
    "field": "化学",
    "hasContent": true
  },
  {
    "id": "state-change",
    "title": "状態変化",
    "grade": 1,
    "field": "化学",
    "hasContent": true
  },
  {
    "id": "plants",
    "title": "植物のなかま",
    "grade": 1,
    "field": "生物",
    "hasContent": true
  },
  {
    "id": "animals",
    "title": "動物のなかま",
    "grade": 1,
    "field": "生物",
    "hasContent": true
  },
  {
    "id": "volcano",
    "title": "火山と地震",
    "grade": 1,
    "field": "地学",
    "hasContent": true
  },
  {
    "id": "strata",
    "title": "地層と大地の変化",
    "grade": 1,
    "field": "地学",
    "hasContent": true
  },
  {
    "id": "chemical-change",
    "title": "化学変化と原子・分子",
    "grade": 2,
    "field": "化学",
    "hasContent": true
  },
  {
    "id": "body",
    "title": "生物のからだのつくりとはたらき",
    "grade": 2,
    "field": "生物",
    "hasContent": true
  },
  {
    "id": "electricity",
    "title": "電流とその利用",
    "grade": 2,
    "field": "物理",
    "hasContent": true
  },
  {
    "id": "weather",
    "title": "天気とその変化",
    "grade": 2,
    "field": "地学",
    "hasContent": true
  },
  {
    "id": "motion",
    "title": "運動とエネルギー",
    "grade": 3,
    "field": "物理",
    "hasContent": true
  },
  {
    "id": "ion",
    "title": "化学変化とイオン",
    "grade": 3,
    "field": "化学",
    "hasContent": true
  },
  {
    "id": "heredity",
    "title": "生命の連続性",
    "grade": 3,
    "field": "生物",
    "hasContent": true
  },
  {
    "id": "space",
    "title": "地球と宇宙",
    "grade": 3,
    "field": "地学",
    "hasContent": true
  },
  {
    "id": "nature",
    "title": "自然と人間",
    "grade": 3,
    "field": "生物",
    "hasContent": true
  }
];

export const CONCEPTS = [
  {
    "key": "basics/bas-loupe",
    "unitId": "basics",
    "conceptId": "bas-loupe",
    "title": "ルーペとスケッチ",
    "order": 0
  },
  {
    "key": "basics/bas-stereo",
    "unitId": "basics",
    "conceptId": "bas-stereo",
    "title": "双眼実体顕微鏡",
    "order": 1
  },
  {
    "key": "basics/bas-scope",
    "unitId": "basics",
    "conceptId": "bas-scope",
    "title": "顕微鏡のつくりと使い方",
    "order": 2
  },
  {
    "key": "basics/bas-magnify",
    "unitId": "basics",
    "conceptId": "bas-magnify",
    "title": "倍率と見え方",
    "order": 3
  },
  {
    "key": "basics/bas-microbe",
    "unitId": "basics",
    "conceptId": "bas-microbe",
    "title": "水中の小さな生物",
    "order": 4
  },
  {
    "key": "basics/bas-burner",
    "unitId": "basics",
    "conceptId": "bas-burner",
    "title": "ガスバーナーの使い方",
    "order": 5
  },
  {
    "key": "basics/bas-review",
    "unitId": "basics",
    "conceptId": "bas-review",
    "title": "小学校の復習（器具・ものの燃え方）",
    "order": 6
  },
  {
    "key": "light/straight",
    "unitId": "light",
    "conceptId": "straight",
    "title": "光の直進",
    "order": 0
  },
  {
    "key": "light/reflect-law",
    "unitId": "light",
    "conceptId": "reflect-law",
    "title": "反射の法則",
    "order": 1
  },
  {
    "key": "light/mirror-image",
    "unitId": "light",
    "conceptId": "mirror-image",
    "title": "鏡に映る像",
    "order": 2
  },
  {
    "key": "light/refract-dir",
    "unitId": "light",
    "conceptId": "refract-dir",
    "title": "屈折の向き",
    "order": 3
  },
  {
    "key": "light/refract-view",
    "unitId": "light",
    "conceptId": "refract-view",
    "title": "屈折による見え方",
    "order": 4
  },
  {
    "key": "light/total-reflect",
    "unitId": "light",
    "conceptId": "total-reflect",
    "title": "全反射",
    "order": 5
  },
  {
    "key": "light/focus",
    "unitId": "light",
    "conceptId": "focus",
    "title": "焦点",
    "order": 6
  },
  {
    "key": "light/lens-image",
    "unitId": "light",
    "conceptId": "lens-image",
    "title": "レンズの像",
    "order": 7
  },
  {
    "key": "sound/so-vibration",
    "unitId": "sound",
    "conceptId": "so-vibration",
    "title": "音源と振動",
    "order": 0
  },
  {
    "key": "sound/so-medium",
    "unitId": "sound",
    "conceptId": "so-medium",
    "title": "音を伝えるもの",
    "order": 1
  },
  {
    "key": "sound/so-speed",
    "unitId": "sound",
    "conceptId": "so-speed",
    "title": "音の速さと計算",
    "order": 2
  },
  {
    "key": "sound/so-amplitude",
    "unitId": "sound",
    "conceptId": "so-amplitude",
    "title": "振幅と音の大きさ",
    "order": 3
  },
  {
    "key": "sound/so-frequency",
    "unitId": "sound",
    "conceptId": "so-frequency",
    "title": "振動数と音の高さ",
    "order": 4
  },
  {
    "key": "sound/so-waveform",
    "unitId": "sound",
    "conceptId": "so-waveform",
    "title": "波形の読み取り",
    "order": 5
  },
  {
    "key": "force/fo-effect",
    "unitId": "force",
    "conceptId": "fo-effect",
    "title": "力のはたらき",
    "order": 0
  },
  {
    "key": "force/fo-kinds",
    "unitId": "force",
    "conceptId": "fo-kinds",
    "title": "力の種類",
    "order": 1
  },
  {
    "key": "force/fo-arrow",
    "unitId": "force",
    "conceptId": "fo-arrow",
    "title": "力の矢印と3要素",
    "order": 2
  },
  {
    "key": "force/fo-hooke",
    "unitId": "force",
    "conceptId": "fo-hooke",
    "title": "フックの法則",
    "order": 3
  },
  {
    "key": "force/fo-balance",
    "unitId": "force",
    "conceptId": "fo-balance",
    "title": "2力のつり合い",
    "order": 4
  },
  {
    "key": "force/fo-mass",
    "unitId": "force",
    "conceptId": "fo-mass",
    "title": "質量と重さ",
    "order": 5
  },
  {
    "key": "substance/su-metal",
    "unitId": "substance",
    "conceptId": "su-metal",
    "title": "金属の性質",
    "order": 0
  },
  {
    "key": "substance/su-organic",
    "unitId": "substance",
    "conceptId": "su-organic",
    "title": "有機物と無機物",
    "order": 1
  },
  {
    "key": "substance/su-density",
    "unitId": "substance",
    "conceptId": "su-density",
    "title": "密度と計算",
    "order": 2
  },
  {
    "key": "substance/su-measure",
    "unitId": "substance",
    "conceptId": "su-measure",
    "title": "メスシリンダーと上皿てんびん",
    "order": 3
  },
  {
    "key": "substance/su-collection",
    "unitId": "substance",
    "conceptId": "su-collection",
    "title": "気体の集め方",
    "order": 4
  },
  {
    "key": "substance/su-gases",
    "unitId": "substance",
    "conceptId": "su-gases",
    "title": "気体の性質と発生",
    "order": 5
  },
  {
    "key": "solution/sol-terms",
    "unitId": "solution",
    "conceptId": "sol-terms",
    "title": "溶質・溶媒・溶液",
    "order": 0
  },
  {
    "key": "solution/sol-particle",
    "unitId": "solution",
    "conceptId": "sol-particle",
    "title": "粒子のモデルと水溶液の性質",
    "order": 1
  },
  {
    "key": "solution/sol-concentration",
    "unitId": "solution",
    "conceptId": "sol-concentration",
    "title": "質量パーセント濃度",
    "order": 2
  },
  {
    "key": "solution/sol-solubility",
    "unitId": "solution",
    "conceptId": "sol-solubility",
    "title": "溶解度と飽和水溶液",
    "order": 3
  },
  {
    "key": "solution/sol-recrystal",
    "unitId": "solution",
    "conceptId": "sol-recrystal",
    "title": "再結晶と取り出し方",
    "order": 4
  },
  {
    "key": "solution/sol-mixture",
    "unitId": "solution",
    "conceptId": "sol-mixture",
    "title": "純粋な物質と混合物",
    "order": 5
  },
  {
    "key": "state-change/sc-change",
    "unitId": "state-change",
    "conceptId": "sc-change",
    "title": "状態変化と質量・体積",
    "order": 0
  },
  {
    "key": "state-change/sc-model",
    "unitId": "state-change",
    "conceptId": "sc-model",
    "title": "粒子のモデル",
    "order": 1
  },
  {
    "key": "state-change/sc-point",
    "unitId": "state-change",
    "conceptId": "sc-point",
    "title": "融点・沸点とグラフ",
    "order": 2
  },
  {
    "key": "state-change/sc-mixture",
    "unitId": "state-change",
    "conceptId": "sc-mixture",
    "title": "純粋な物質と混合物",
    "order": 3
  },
  {
    "key": "state-change/sc-distill",
    "unitId": "state-change",
    "conceptId": "sc-distill",
    "title": "蒸留",
    "order": 4
  },
  {
    "key": "plants/pl-flower",
    "unitId": "plants",
    "conceptId": "pl-flower",
    "title": "花のつくりと受粉",
    "order": 0
  },
  {
    "key": "plants/pl-seed",
    "unitId": "plants",
    "conceptId": "pl-seed",
    "title": "被子植物と裸子植物",
    "order": 1
  },
  {
    "key": "plants/pl-monodi",
    "unitId": "plants",
    "conceptId": "pl-monodi",
    "title": "単子葉類と双子葉類",
    "order": 2
  },
  {
    "key": "plants/pl-spore",
    "unitId": "plants",
    "conceptId": "pl-spore",
    "title": "シダ植物とコケ植物",
    "order": 3
  },
  {
    "key": "plants/pl-classify",
    "unitId": "plants",
    "conceptId": "pl-classify",
    "title": "植物の分類",
    "order": 4
  },
  {
    "key": "animals/an-groups",
    "unitId": "animals",
    "conceptId": "an-groups",
    "title": "セキツイ動物の 5 つのなかま",
    "order": 0
  },
  {
    "key": "animals/an-traits",
    "unitId": "animals",
    "conceptId": "an-traits",
    "title": "呼吸・体温・生まれ方",
    "order": 1
  },
  {
    "key": "animals/an-arthropod",
    "unitId": "animals",
    "conceptId": "an-arthropod",
    "title": "節足動物",
    "order": 2
  },
  {
    "key": "animals/an-mollusc",
    "unitId": "animals",
    "conceptId": "an-mollusc",
    "title": "軟体動物",
    "order": 3
  },
  {
    "key": "animals/an-classify",
    "unitId": "animals",
    "conceptId": "an-classify",
    "title": "動物の分類",
    "order": 4
  },
  {
    "key": "volcano/vo-magma",
    "unitId": "volcano",
    "conceptId": "vo-magma",
    "title": "マグマと火山の形",
    "order": 0
  },
  {
    "key": "volcano/vo-igneous",
    "unitId": "volcano",
    "conceptId": "vo-igneous",
    "title": "火山岩と深成岩",
    "order": 1
  },
  {
    "key": "volcano/vo-mineral",
    "unitId": "volcano",
    "conceptId": "vo-mineral",
    "title": "鉱物",
    "order": 2
  },
  {
    "key": "volcano/vo-wave",
    "unitId": "volcano",
    "conceptId": "vo-wave",
    "title": "P波・S波と初期微動継続時間",
    "order": 3
  },
  {
    "key": "volcano/vo-scale",
    "unitId": "volcano",
    "conceptId": "vo-scale",
    "title": "震度とマグニチュード",
    "order": 4
  },
  {
    "key": "volcano/vo-plate",
    "unitId": "volcano",
    "conceptId": "vo-plate",
    "title": "プレートと地震",
    "order": 5
  },
  {
    "key": "strata/st-erosion",
    "unitId": "strata",
    "conceptId": "st-erosion",
    "title": "風化・侵食・運搬・堆積",
    "order": 0
  },
  {
    "key": "strata/st-grain",
    "unitId": "strata",
    "conceptId": "st-grain",
    "title": "粒の大きさと堆積する場所",
    "order": 1
  },
  {
    "key": "strata/st-sedimentary",
    "unitId": "strata",
    "conceptId": "st-sedimentary",
    "title": "堆積岩の種類",
    "order": 2
  },
  {
    "key": "strata/st-fossil",
    "unitId": "strata",
    "conceptId": "st-fossil",
    "title": "示相化石と示準化石",
    "order": 3
  },
  {
    "key": "strata/st-column",
    "unitId": "strata",
    "conceptId": "st-column",
    "title": "柱状図とかぎ層",
    "order": 4
  },
  {
    "key": "strata/st-deform",
    "unitId": "strata",
    "conceptId": "st-deform",
    "title": "しゅう曲・断層・隆起",
    "order": 5
  },
  {
    "key": "chemical-change/ch-decomposition",
    "unitId": "chemical-change",
    "conceptId": "ch-decomposition",
    "title": "分解（熱分解・電気分解）",
    "order": 0
  },
  {
    "key": "chemical-change/ch-atom",
    "unitId": "chemical-change",
    "conceptId": "ch-atom",
    "title": "原子と元素記号",
    "order": 1
  },
  {
    "key": "chemical-change/ch-formula",
    "unitId": "chemical-change",
    "conceptId": "ch-formula",
    "title": "分子と化学式・単体と化合物",
    "order": 2
  },
  {
    "key": "chemical-change/ch-equation",
    "unitId": "chemical-change",
    "conceptId": "ch-equation",
    "title": "化学反応式と物質が結びつく変化",
    "order": 3
  },
  {
    "key": "chemical-change/ch-oxidation",
    "unitId": "chemical-change",
    "conceptId": "ch-oxidation",
    "title": "酸化・燃焼・還元",
    "order": 4
  },
  {
    "key": "chemical-change/ch-conservation",
    "unitId": "chemical-change",
    "conceptId": "ch-conservation",
    "title": "質量保存の法則と質量の比（反応と熱をふくむ）",
    "order": 5
  },
  {
    "key": "body/bo-cell",
    "unitId": "body",
    "conceptId": "bo-cell",
    "title": "細胞のつくり",
    "order": 0
  },
  {
    "key": "body/bo-photosynthesis",
    "unitId": "body",
    "conceptId": "bo-photosynthesis",
    "title": "光合成と呼吸の実験",
    "order": 1
  },
  {
    "key": "body/bo-transport",
    "unitId": "body",
    "conceptId": "bo-transport",
    "title": "蒸散と道管・師管",
    "order": 2
  },
  {
    "key": "body/bo-digestion",
    "unitId": "body",
    "conceptId": "bo-digestion",
    "title": "消化と吸収",
    "order": 3
  },
  {
    "key": "body/bo-circulation",
    "unitId": "body",
    "conceptId": "bo-circulation",
    "title": "呼吸・血液の循環・排出",
    "order": 4
  },
  {
    "key": "body/bo-nerve",
    "unitId": "body",
    "conceptId": "bo-nerve",
    "title": "刺激と反応",
    "order": 5
  },
  {
    "key": "body/bo-sense",
    "unitId": "body",
    "conceptId": "bo-sense",
    "title": "感覚器官",
    "order": 6
  },
  {
    "key": "body/bo-movement",
    "unitId": "body",
    "conceptId": "bo-movement",
    "title": "骨格と筋肉",
    "order": 7
  },
  {
    "key": "body/bo-vertebrate",
    "unitId": "body",
    "conceptId": "bo-vertebrate",
    "title": "セキツイ動物のなかま分け",
    "order": 8
  },
  {
    "key": "electricity/el-circuit",
    "unitId": "electricity",
    "conceptId": "el-circuit",
    "title": "回路図と計器のつなぎ方",
    "order": 0
  },
  {
    "key": "electricity/el-rule",
    "unitId": "electricity",
    "conceptId": "el-rule",
    "title": "直列・並列の電流と電圧",
    "order": 1
  },
  {
    "key": "electricity/el-ohm",
    "unitId": "electricity",
    "conceptId": "el-ohm",
    "title": "オームの法則と合成抵抗",
    "order": 2
  },
  {
    "key": "electricity/el-power",
    "unitId": "electricity",
    "conceptId": "el-power",
    "title": "電力・熱量・電力量",
    "order": 3
  },
  {
    "key": "electricity/el-static",
    "unitId": "electricity",
    "conceptId": "el-static",
    "title": "静電気と電子",
    "order": 4
  },
  {
    "key": "electricity/el-magnet",
    "unitId": "electricity",
    "conceptId": "el-magnet",
    "title": "電流と磁界・電磁誘導",
    "order": 5
  },
  {
    "key": "electricity/el-motor",
    "unitId": "electricity",
    "conceptId": "el-motor",
    "title": "電流が磁界から受ける力・モーター",
    "order": 6
  },
  {
    "key": "electricity/el-induction",
    "unitId": "electricity",
    "conceptId": "el-induction",
    "title": "電磁誘導と直流・交流",
    "order": 7
  },
  {
    "key": "electricity/el-radiation",
    "unitId": "electricity",
    "conceptId": "el-radiation",
    "title": "放射線の性質と利用",
    "order": 8
  },
  {
    "key": "weather/we-pressure",
    "unitId": "weather",
    "conceptId": "we-pressure",
    "title": "圧力と大気圧",
    "order": 0
  },
  {
    "key": "weather/we-observe",
    "unitId": "weather",
    "conceptId": "we-observe",
    "title": "天気記号と風向",
    "order": 1
  },
  {
    "key": "weather/we-humidity",
    "unitId": "weather",
    "conceptId": "we-humidity",
    "title": "飽和水蒸気量・露点・湿度",
    "order": 2
  },
  {
    "key": "weather/we-cloud",
    "unitId": "weather",
    "conceptId": "we-cloud",
    "title": "雲のでき方",
    "order": 3
  },
  {
    "key": "weather/we-system",
    "unitId": "weather",
    "conceptId": "we-system",
    "title": "高気圧と低気圧",
    "order": 4
  },
  {
    "key": "weather/we-front",
    "unitId": "weather",
    "conceptId": "we-front",
    "title": "前線の種類と通過",
    "order": 5
  },
  {
    "key": "weather/we-japan",
    "unitId": "weather",
    "conceptId": "we-japan",
    "title": "日本の四季の天気",
    "order": 6
  },
  {
    "key": "weather/we-airmass",
    "unitId": "weather",
    "conceptId": "we-airmass",
    "title": "日本付近の気団と海流",
    "order": 7
  },
  {
    "key": "weather/we-wind",
    "unitId": "weather",
    "conceptId": "we-wind",
    "title": "海陸風と地球規模の風",
    "order": 8
  },
  {
    "key": "weather/we-disaster",
    "unitId": "weather",
    "conceptId": "we-disaster",
    "title": "気象の恵みと災害",
    "order": 9
  },
  {
    "key": "motion/mo-compose",
    "unitId": "motion",
    "conceptId": "mo-compose",
    "title": "合力と分力",
    "order": 0
  },
  {
    "key": "motion/mo-buoyancy",
    "unitId": "motion",
    "conceptId": "mo-buoyancy",
    "title": "水圧と浮力",
    "order": 1
  },
  {
    "key": "motion/mo-speed",
    "unitId": "motion",
    "conceptId": "mo-speed",
    "title": "速さと記録タイマー",
    "order": 2
  },
  {
    "key": "motion/mo-accel",
    "unitId": "motion",
    "conceptId": "mo-accel",
    "title": "力と運動・慣性・作用反作用",
    "order": 3
  },
  {
    "key": "motion/mo-work",
    "unitId": "motion",
    "conceptId": "mo-work",
    "title": "仕事・仕事率・仕事の原理",
    "order": 4
  },
  {
    "key": "motion/mo-energy",
    "unitId": "motion",
    "conceptId": "mo-energy",
    "title": "位置・運動・力学的エネルギー",
    "order": 5
  },
  {
    "key": "motion/mo-balance",
    "unitId": "motion",
    "conceptId": "mo-balance",
    "title": "2 力のつり合いと作用・反作用",
    "order": 6
  },
  {
    "key": "motion/mo-conversion",
    "unitId": "motion",
    "conceptId": "mo-conversion",
    "title": "エネルギーの変換と保存",
    "order": 7
  },
  {
    "key": "ion/io-electrolyte",
    "unitId": "ion",
    "conceptId": "io-electrolyte",
    "title": "電解質と電離",
    "order": 0
  },
  {
    "key": "ion/io-structure",
    "unitId": "ion",
    "conceptId": "io-structure",
    "title": "原子の構造とイオン",
    "order": 1
  },
  {
    "key": "ion/io-electrolysis",
    "unitId": "ion",
    "conceptId": "io-electrolysis",
    "title": "電気分解（塩化銅水溶液・塩酸）",
    "order": 2
  },
  {
    "key": "ion/io-battery",
    "unitId": "ion",
    "conceptId": "io-battery",
    "title": "イオンへのなりやすさと電池",
    "order": 3
  },
  {
    "key": "ion/io-acidbase",
    "unitId": "ion",
    "conceptId": "io-acidbase",
    "title": "酸・アルカリと指示薬・pH",
    "order": 4
  },
  {
    "key": "ion/io-neutral",
    "unitId": "ion",
    "conceptId": "io-neutral",
    "title": "中和と塩",
    "order": 5
  },
  {
    "key": "heredity/he-division",
    "unitId": "heredity",
    "conceptId": "he-division",
    "title": "体細胞分裂と成長",
    "order": 0
  },
  {
    "key": "heredity/he-reproduction",
    "unitId": "heredity",
    "conceptId": "he-reproduction",
    "title": "有性生殖と無性生殖",
    "order": 1
  },
  {
    "key": "heredity/he-mendel",
    "unitId": "heredity",
    "conceptId": "he-mendel",
    "title": "顕性・潜性と分離の法則",
    "order": 2
  },
  {
    "key": "heredity/he-ratio",
    "unitId": "heredity",
    "conceptId": "he-ratio",
    "title": "子・孫の比の計算",
    "order": 3
  },
  {
    "key": "heredity/he-evolution",
    "unitId": "heredity",
    "conceptId": "he-evolution",
    "title": "進化の証拠",
    "order": 4
  },
  {
    "key": "space/sp-rotation",
    "unitId": "space",
    "conceptId": "sp-rotation",
    "title": "地球の自転と日周運動",
    "order": 0
  },
  {
    "key": "space/sp-hemisphere",
    "unitId": "space",
    "conceptId": "sp-hemisphere",
    "title": "透明半球と南中高度",
    "order": 1
  },
  {
    "key": "space/sp-revolution",
    "unitId": "space",
    "conceptId": "sp-revolution",
    "title": "地球の公転と年周運動",
    "order": 2
  },
  {
    "key": "space/sp-season",
    "unitId": "space",
    "conceptId": "sp-season",
    "title": "季節の変化と南中高度",
    "order": 3
  },
  {
    "key": "space/sp-moon",
    "unitId": "space",
    "conceptId": "sp-moon",
    "title": "月の満ち欠けと日食・月食",
    "order": 4
  },
  {
    "key": "space/sp-sun",
    "unitId": "space",
    "conceptId": "sp-sun",
    "title": "太陽と太陽系・金星の見え方",
    "order": 5
  },
  {
    "key": "space/sp-universe",
    "unitId": "space",
    "conceptId": "sp-universe",
    "title": "宇宙の見方の歴史と宇宙の広がり",
    "order": 6
  },
  {
    "key": "nature/na-foodchain",
    "unitId": "nature",
    "conceptId": "na-foodchain",
    "title": "食物連鎖と数量の関係",
    "order": 0
  },
  {
    "key": "nature/na-decomposer",
    "unitId": "nature",
    "conceptId": "na-decomposer",
    "title": "分解者と物質の循環",
    "order": 1
  },
  {
    "key": "nature/na-environment",
    "unitId": "nature",
    "conceptId": "na-environment",
    "title": "環境の変化と保全",
    "order": 2
  },
  {
    "key": "nature/na-energy",
    "unitId": "nature",
    "conceptId": "na-energy",
    "title": "エネルギー資源と科学技術",
    "order": 3
  }
];

const UNIT_BY_ID = new Map(UNITS.map(u => [u.id, u]));
const CONCEPT_BY_KEY = new Map(CONCEPTS.map(c => [c.key, c]));
const KEY_BY_CONCEPT_ID = new Map(CONCEPTS.map(c => [c.conceptId, c.key]));

export function unitById(id) {
  return UNIT_BY_ID.get(id);
}

export function conceptByKey(key) {
  return CONCEPT_BY_KEY.get(key);
}

export function conceptsOfUnit(unitId) {
  return CONCEPTS.filter(c => c.unitId === unitId);
}

// 授業ログの記録の conceptId から項目の鍵へ。マップに無ければ unknown/ を付ける
export function keyOfConceptId(conceptId) {
  return KEY_BY_CONCEPT_ID.get(conceptId) ?? 'unknown/' + conceptId;
}
