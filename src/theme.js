// 테마 선택 — Yellow · Navy · Night. 고른 테마는 localStorage('badminton:theme')에 남는다.
// (예전 웹앱의 'bmb:theme' 자리를 BMR APPS 공용 주소 이름표 'badminton:' 로 옮겼다.)
import { local } from './store.js';

const THEMES = ['yellow', 'navy', 'night'];
const META = { yellow: '#FEF7D6', navy: '#f6f8fb', night: '#0c1222' };

function norm(t){ return THEMES.indexOf(t) >= 0 ? t : 'yellow'; }

export function applyTheme(t){
  t = norm(t);
  var root = document.documentElement;
  if(t === 'yellow') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', t);
  var m = document.querySelector('meta[name="theme-color"]');
  if(m) m.setAttribute('content', META[t]);
  var bs = document.querySelectorAll('.theme-pick button[data-theme]');
  for(var i = 0; i < bs.length; i++){
    var on = bs[i].getAttribute('data-theme') === t;
    bs[i].classList.toggle('on', on);
    bs[i].setAttribute('aria-pressed', on ? 'true' : 'false');
  }
}

export function initTheme(){
  applyTheme(local.get('theme', 'yellow'));
  var pick = document.getElementById('themePick');
  if(pick){
    pick.addEventListener('click', function(ev){
      var el = ev.target;
      while(el && el !== pick && !(el.getAttribute && el.getAttribute('data-theme'))) el = el.parentNode;
      if(!el || el === pick) return;
      var t = norm(el.getAttribute('data-theme'));
      local.set('theme', t);
      applyTheme(t);
    });
  }
}
