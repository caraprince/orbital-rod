# 軌道刺針

讓一根金屬棒從太空落下的網頁模擬：在 3D 地球儀上選落點，設定高度、初速、材質、重量與形狀，看撞擊坑與災害範圍。數值是簡化模型的估算，假設與公式來源寫在網頁的「模型假設與限制」。

線上遊玩：https://caraprince.github.io/orbital-rod/

地球影像：NASA Blue Marble。國界：Natural Earth。撞擊現場地圖：[OpenFreeMap](https://openfreemap.org) © [OpenMapTiles](https://www.openmaptiles.org/)，資料 © [OpenStreetMap](https://www.openstreetmap.org/copyright) 貢獻者。現場的空拍與衛星影像：[內政部國土測繪中心](https://maps.nlsc.gov.tw/)、[地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)、[USGS The National Map](https://www.usgs.gov/programs/national-geospatial-program/national-map)、[IGN BD ORTHO](https://geoservices.ign.fr/bdortho)、[Sentinel-2 cloudless](https://s2maps.eu)（EOX）。地形：[Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)。3D 繪圖：[three.js](https://threejs.org/)（MIT 授權）。 現場天氣：[MET Norway](https://www.met.no/en)（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，已換算成畫面效果）。音效錄音：Freesound 上的 CC0 作品，名單見 THIRD-PARTY.md。人口與建築體積：[GHSL R2023A](https://human-settlement.emergency.copernicus.eu/download.php)（European Commission, JRC，CC BY 4.0）。

## 修改

原始檔在 `src/`，根目錄的 `index.html` 是合成後的成品，請不要直接改它。

1. 修改 `src/` 裡的檔案。
2. 在 `src/` 執行 `python -m http.server`，打開 http://localhost:8000 試看。
3. 執行 `python src/build.py`，合成新的 `index.html`（只需要 Python 3，不用裝套件）。

| 檔案 | 內容 |
|---|---|
| `index.html` | 版面與樣式 |
| `app.js` | 介面、狀態與投放流程 |
| `physics.js` | 落下（垂直或斜向，可加初速）、高速加熱、空中爆炸、撞擊坑與震波的計算（含地形與碎片先後落地的影響），以及各種金屬與隕石的數值 |
| `scenes.js` | 地球儀、墜落與撞擊現場的 3D 畫面 |
| `nature.js` | 自然景物的破壞：走山、雪崩、地面裂縫、土壤液化、湖水蒸發與水位下降，以及火災延燒 |
| `works.js` | 橋梁與水壩：找出位置、判斷斷橋與潰堤，並模擬洪水 |
| `swell.js` | 海上與湖上落點的湧浪：用海深算出傳播、到岸時間與溯上高度，並畫成傳播圖 |
| `weather.js` | 讀取落點的天氣，換成雲量、雨雪、霧與風；查詢時只送出約 10 公里精度的位置 |
| `people.js` | 傷亡估計：讀落點周圍的人口與建築體積網格，推估夜晚和平日白天的人數，再依震波強度乘上死亡與受傷的比例 |
| `fx.js` | 特效：煙霧與火焰粒子、撞擊的火球與碎片、畫質等級 |
| `sky.js` | 太陽位置、日夜光線與天空 |
| `earth.js` | 地球儀的日夜、城市燈光、雲層與大氣光暈 |
| `props.js` | 車輛、路燈、電線桿與樹木，以及被震波吹倒的動作 |
| `post.js` | 畫面後製：光暈、動態模糊、熱氣扭曲、鏡頭塵土 |
| `map.js` | 讀取線上地圖、空拍與衛星影像，以及地形高度 |
| `coord.js` | 讀懂各種座標寫法，例如 Google 地圖的度分秒與 Plus Code |
| `i18n.js` | 英文翻譯，以原始碼裡的中文當鍵 |
| `sound.js` | 音效：真實錄音疊上即時合成的低頻、氣流與回音 |
| `stats.js` | Google Analytics，只在本站網址啟用；架自己的版本時請換成自己的 ID 和網址 |
| `sfx.mp3`、`make_sfx.py` | 音效用的錄音（都是 CC0），以及剪接這個檔案的程式；平常不用執行 |
| `world.json`、`earth.jpg`、`relief.jpg`、`lights.jpg`、`clouds.jpg` | 國界、地球影像、夜間燈光與雲圖 |
| `three.min.js` | three.js r149 |

## 授權

程式碼以 [Apache 2.0 授權](LICENSE)開源，© 2026 caraprince。任何人都可以使用、修改和散布，但要附上授權與 [NOTICE](NOTICE)，並註明改過哪些檔案。地圖、影像與 three.js 依各自的條款，見 [THIRD-PARTY.md](THIRD-PARTY.md)。
