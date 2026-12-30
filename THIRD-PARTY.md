# 第三方素材

本專案的 Apache 2.0 授權只涵蓋自己寫的程式碼。以下內容依各自的條款使用。

- 地球影像與雲圖：NASA Blue Marble。雲圖取自 three.js 範例附的版本，轉成灰階並壓縮。
- 夜間燈光：NASA Black Marble，取自 three-globe 範例附的版本，只留下燈光並轉成灰階。
- 國界：[Natural Earth](https://www.naturalearthdata.com/)。
- 撞擊現場地圖：執行時從 [OpenFreeMap](https://openfreemap.org) 載入，© [OpenMapTiles](https://www.openmaptiles.org/)，資料 © [OpenStreetMap](https://www.openstreetmap.org/copyright) 貢獻者。使用時必須保留畫面上的來源標示。
- 撞擊現場的空拍與衛星影像：執行時由瀏覽器直接向下列來源讀取，本專案不存放也不轉發影像。使用時必須保留畫面上的來源標示。
  - 台灣：[內政部國土測繪中心](https://maps.nlsc.gov.tw/)「正射影像圖」WMTS 服務，免申請介接。影像不是開放資料，另外使用請依該中心規定。
  - 日本：[地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)（シームレス空中写真），國土地理院。
  - 美國：USDA, USGS The National Map: Orthoimagery。
  - 法國：IGN [BD ORTHO](https://geoservices.ign.fr/bdortho)，Licence Ouverte 2.0。
  - 其他地方：[Sentinel-2 cloudless](https://s2maps.eu) by [EOX IT Services GmbH](https://eox.at)（Contains modified Copernicus Sentinel data 2016 & 2017），[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。畫面上會放大並混入地圖。
- 現場天氣：執行時從挪威氣象局的 [Locationforecast 2.0](https://api.met.no/weatherapi/locationforecast/2.0/documentation) 載入。Data from [MET Norway](https://www.met.no/en)，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。取最接近現在的一筆預報，換算成雲量、雨雪、霧與風的畫面效果。
- 人口：執行時從 AWS 上的 [GHS-POP](https://registry.opendata.aws/ghs-pop/) 與 [GHS-BUILT-V](https://registry.opendata.aws/ghs-built-v/) 讀取落點周圍的網格，由居住人口與非住宅建築體積推估日夜人數，再乘上傷亡比例。Schiavina M., Freire S., Carioli A., MacManus K. (2023): GHS-POP R2023A - GHS population grid multitemporal (1975-2030). European Commission, Joint Research Centre (JRC), doi:[10.2905/2FF68A52-5B5B-4A22-8F40-C41DA8332CFE](https://doi.org/10.2905/2FF68A52-5B5B-4A22-8F40-C41DA8332CFE)。Pesaresi M., Politis P. (2023): GHS-BUILT-V R2023A - GHS built-up volume grids. European Commission, Joint Research Centre (JRC)。兩者皆為 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。
- 撞擊現場地形：執行時從 AWS 上的 [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)（Mapzen 彙整）載入，各國資料要求的標示如下。
  - ArcticDEM terrain data DEM(s) were created from DigitalGlobe, Inc., imagery and funded under National Science Foundation awards 1043681, 1559691, and 1542736
  - Australia terrain data © Commonwealth of Australia (Geoscience Australia) 2017
  - Austria terrain data © offene Daten Österreichs – Digitales Geländemodell (DGM) Österreich
  - Canada terrain data contains information licensed under the Open Government Licence – Canada
  - Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers
  - Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration
  - Mexico terrain data source: INEGI, Continental relief, 2016
  - New Zealand terrain data Copyright 2011 Crown copyright (c) Land Information New Zealand and the New Zealand Government (All rights reserved)
  - Norway terrain data © Kartverket
  - United Kingdom terrain data © Environment Agency copyright and/or database right 2015. All rights reserved
  - United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey
- 3D 繪圖：[three.js](https://threejs.org/)，內嵌在 `index.html`，另有 `src/three.min.js`，授權全文如下。

```
MIT License

Copyright © 2010-2023 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
