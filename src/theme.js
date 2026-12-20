// 내 화면 설정(개인) — 테마 · 글씨체 · 글자 크기 · 배경 클립아트.
// 모두 이 기기의 localStorage('badminton:...')에만 남고, 다른 선생님 화면에는 영향이 없다.
//   테마       local('theme')     'yellow' | 'navy' | 'night'  (예전부터 쓰던 'badminton:theme' 그대로)
//   글씨체     local('font')      'pretendard' | 'jua' | 'gowun' | 'noto'
//   글자 크기  local('fontSize')  'small' | 'normal' | 'large'
//   클립아트   local('clipart')   true | false  (헤더·빈 화면의 배드민턴 그림 표시)
import { local } from './store.js';

export const THEMES = ['yellow', 'navy', 'night'];
export const FONTS = ['pretendard', 'jua', 'gowun', 'noto'];
export const SIZES = ['small', 'normal', 'large'];

const META = { yellow: '#FEF7D6', navy: '#f6f8fb', night: '#0c1222' };

export const PREF_DEFAULTS = { theme: 'yellow', font: 'pretendard', fontSize: 'normal', clipart: true };

function normTheme(t){ return THEMES.indexOf(t) >= 0 ? t : 'yellow'; }
function normFont(f){ return FONTS.indexOf(f) >= 0 ? f : 'pretendard'; }
function normSize(s){ return SIZES.indexOf(s) >= 0 ? s : 'normal'; }

export function getPrefs(){
  return {
    theme: normTheme(local.get('theme', 'yellow')),
    font: normFont(local.get('font', 'pretendard')),
    fontSize: normSize(local.get('fontSize', 'normal')),
    clipart: local.get('clipart', true) !== false,
  };
}

export function applyTheme(t){
  t = normTheme(t);
  var root = document.documentElement;
  if(t === 'yellow') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', t);
  var m = document.querySelector('meta[name="theme-color"]');
  if(m) m.setAttribute('content', META[t]);
}

export function applyFont(f){
  f = normFont(f);
  var root = document.documentElement;
  if(f === 'pretendard') root.removeAttribute('data-font');
  else root.setAttribute('data-font', f);
}

export function applyFontSize(s){
  s = normSize(s);
  var root = document.documentElement;
  if(s === 'normal') root.removeAttribute('data-size');
  else root.setAttribute('data-size', s);
}

export function applyClipart(on){
  var root = document.documentElement;
  if(on) root.removeAttribute('data-clipart');
  else root.setAttribute('data-clipart', 'off');
}

export function applyPrefs(prefs){
  var p = prefs || getPrefs();
  applyTheme(p.theme);
  applyFont(p.font);
  applyFontSize(p.fontSize);
  applyClipart(p.clipart);
}

// 설정 시트의 '내 화면 설정' 알약 버튼에 지금 값을 표시한다.
export function syncPrefUI(){
  var p = getPrefs();
  var mark = function(sel, on){
    var els = document.querySelectorAll(sel);
    for(var i = 0; i < els.length; i++){
      var hit = on(els[i]);
      els[i].classList.toggle('on', hit);
      els[i].setAttribute('aria-pressed', hit ? 'true' : 'false');
    }
  };
  mark('[data-act="pref-theme"]', function(el){ return el.getAttribute('data-theme') === p.theme; });
  mark('[data-act="pref-font"]', function(el){ return el.getAttribute('data-font') === p.font; });
  mark('[data-act="pref-size"]', function(el){ return el.getAttribute('data-size') === p.fontSize; });
  mark('[data-act="pref-clipart"]', function(el){ return (el.getAttribute('data-clip') === 'on') === !!p.clipart; });
}

export function setPref(kind, value){
  if(kind === 'theme'){ value = normTheme(value); local.set('theme', value); applyTheme(value); }
  else if(kind === 'font'){ value = normFont(value); local.set('font', value); applyFont(value); }
  else if(kind === 'fontSize'){ value = normSize(value); local.set('fontSize', value); applyFontSize(value); }
  else if(kind === 'clipart'){ value = !!value; local.set('clipart', value); applyClipart(value); }
  syncPrefUI();
  return getPrefs();
}

export function resetPrefs(){
  local.remove('theme');
  local.remove('font');
  local.remove('fontSize');
  local.remove('clipart');
  applyPrefs(PREF_DEFAULTS);
  syncPrefUI();
  return getPrefs();
}

// 화면을 그리기 전에 저장된 값을 먼저 입힌다 (깜빡임 방지).
export function initPrefs(){
  applyPrefs();
}
