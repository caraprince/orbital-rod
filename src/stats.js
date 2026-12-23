// 使用統計(Google Analytics):只在正式網址啟用,本機試看不會計入;不送出落點座標
const Stats = (() => {
  const ID = 'G-YQCDZWN4NV', on = location.hostname === 'caraprince.github.io';
  if (!on) return { drop() {} };
  window.dataLayer = window.dataLayer || [];
  function gtag() { dataLayer.push(arguments); }
  gtag('js', new Date());
  // SameSite=None:嵌在部落格的 iframe 裡才存得住訪客識別碼
  gtag('config', ID, { cookie_flags: 'SameSite=None;Secure', allow_google_signals: false, allow_ad_personalization_signals: false });
  const s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID; document.head.append(s);
  return { drop: o => gtag('event', 'drop', { altitude_km: o.h, mass_t: o.m, rod_shape: o.shape }) };
})();
