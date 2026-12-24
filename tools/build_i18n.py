#!/usr/bin/env python3
"""Genera i18n.js (motore di traduzione + dizionario) da tools/i18n_en.py."""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from i18n_en import EN, PAT

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
pats = [[p, re.sub(r'\\(\d)', r'$\1', r)] for p, r in PAT]
ENGINE = r'''/* Museoon · internazionalizzazione. File generato da tools/build_i18n.py: non modificare a mano. */
(function(){'use strict';
var SUP=['en','it'],EN=__EN__,PAT=__PAT__.map(function(p){return[new RegExp(p[0],'g'),p[1]]});
var FLAGS={
it:'<svg viewBox="0 0 30 20" aria-hidden="true"><rect width="10" height="20" fill="#009246"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#ce2b37"/></svg>',
en:'<svg viewBox="0 0 60 40" aria-hidden="true"><rect width="60" height="40" fill="#012169"/><path d="M0 0L60 40M60 0L0 40" stroke="#fff" stroke-width="8"/><path d="M0 0L60 40M60 0L0 40" stroke="#C8102E" stroke-width="3"/><path d="M30 0V40M0 20H60" stroke="#fff" stroke-width="12"/><path d="M30 0V40M0 20H60" stroke="#C8102E" stroke-width="7"/></svg>'};
var NAMES={en:'English',it:'Italiano'};
function detect(){var q='';try{q=new URLSearchParams(location.search).get('lang')||''}catch(e){}if(SUP.indexOf(q)>=0)return q;var s='';try{s=localStorage.getItem('mm_lang')||''}catch(e){}
if(SUP.indexOf(s)>=0)return s;
var ls=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language||''];
for(var i=0;i<ls.length;i++)if(/^it(\b|-)/i.test(ls[i]))return'it';
try{var tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'';if(/^Europe\/(Rome|Vatican|San_Marino)$/.test(tz))return'it'}catch(e){}
return'en'}
var lang=detect();
function tr(s,l){l=l||lang;if(l!=='en'||typeof s!=='string')return s;var k=s.trim();if(!k)return s;
var r=EN[k];if(r!==undefined)return s.replace(k,function(){return r});
var o=s;for(var i=0;i<PAT.length;i++){PAT[i][0].lastIndex=0;o=o.replace(PAT[i][0],PAT[i][1])}return o}
function set(l){if(SUP.indexOf(l)<0)return;try{localStorage.setItem('mm_lang',l)}catch(e){}location.reload()}
var API={lang:lang,langs:SUP,names:NAMES,t:tr,set:set,flag:function(l){return FLAGS[l]||''},name:function(l){return NAMES[l]||l},valid:function(l){return SUP.indexOf(l)>=0}};
window.MMI18N=API;window.T=tr;
try{document.documentElement.lang=lang}catch(e){}
if(lang!=='en')return;
var ATT=['placeholder','title','aria-label','alt'],SKIP={SCRIPT:1,STYLE:1,TEXTAREA:1,CANVAS:1,NOSCRIPT:1};
function el(n){for(var e=n;e&&e.nodeType===1;e=e.parentNode)if(e.hasAttribute('data-notr')||e.getAttribute('translate')==='no')return false;return true}
function attrs(e){for(var i=0;i<ATT.length;i++){var v=e.getAttribute(ATT[i]);if(v){var t=tr(v);if(t!==v)e.setAttribute(ATT[i],t)}}}
function walk(n){if(n.nodeType===3){var p=n.parentNode;if(p&&!SKIP[p.nodeName]&&el(p)){var v=n.nodeValue,t=tr(v);if(t!==v)n.nodeValue=t}return}
if(n.nodeType!==1||n.nodeName==='SCRIPT'||n.nodeName==='STYLE'||!el(n))return;attrs(n);if(SKIP[n.nodeName])return;for(var c=n.firstChild;c;c=c.nextSibling)walk(c)}
function start(){walk(document.documentElement);document.title=tr(document.title);
new MutationObserver(function(ms){for(var i=0;i<ms.length;i++){var m=ms[i];
if(m.type==='characterData'){walk(m.target)}else if(m.type==='attributes'){if(m.target.nodeType===1&&el(m.target))attrs(m.target)}else{for(var j=0;j<m.addedNodes.length;j++)walk(m.addedNodes[j])}}
}).observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:ATT})}
var oc=window.confirm,oa=window.alert,op=window.prompt;
window.confirm=function(m){return oc.call(window,tr(String(m)))};window.alert=function(m){return oa.call(window,tr(String(m)))};window.prompt=function(m,d){return op.call(window,tr(String(m)),d)};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
'''
out = ENGINE.replace('__EN__', json.dumps(EN, ensure_ascii=False, separators=(',', ':'))).replace('__PAT__', json.dumps(pats, ensure_ascii=False, separators=(',', ':')))
open(os.path.join(root, 'i18n.js'), 'w', encoding='utf8').write(out)
print('i18n.js', len(out), 'byte,', len(EN), 'frasi,', len(PAT), 'modelli')
