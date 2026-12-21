var ChatGPTGraphExporterContent=(function(e){Object.defineProperty(e,Symbol.toStringTag,{value:`Module`});var t=16384,n=.75;function r(e,t,n){return Math.min(Math.max(e,t),n)}function i(e){return{left:e.left,top:e.top,right:e.left+e.width,bottom:e.top+e.height,width:e.width,height:e.height}}function a(e,t,n,r){return{left:e,top:t,right:n,bottom:r,width:n-e,height:r-t}}function o(e,t,n,r){return a(Math.min(e,n),Math.min(t,r),Math.max(e,n),Math.max(t,r))}function s(e,t,n){return a(r(e.left,0,t),r(e.top,0,n),r(e.right,0,t),r(e.bottom,0,n))}function c(e,t,n){return{width:Math.max(1,Math.round(e*n)),height:Math.max(1,Math.round(t*n))}}function l(e,n){return!Number.isFinite(e)||!Number.isFinite(n)||e<1||n<1?`Dimensioni di output non valide.`:e>16384||n>16384?`Output troppo grande (${e}×${n} px, massimo ${t} px per lato). Riduci la qualità o la dimensione dell'elemento.`:e*n>4e7?`Output troppo grande (${e}×${n} px). Riduci la qualità (es. 2x) o ingrandisci meno la finestra.`:null}function u(e,t,r,i=n){return e.width<=0||e.height<=0?!1:e.left>=-i&&e.top>=-i&&e.right<=t+i&&e.bottom<=r+i}function d(e,t,n,r,i=1){return e>n+i||t>r+i}function f(e,t,n,i,a){if(t<=0||n<=0||i<=0||a<=0)return{sx:0,sy:0,sw:0,sh:0};let o=t/i,s=n/a,c=r(Math.round(e.left*o),0,t),l=r(Math.round(e.top*s),0,n),u=r(Math.round(e.right*o),0,t),d=r(Math.round(e.bottom*s),0,n);return{sx:c,sy:l,sw:Math.max(0,u-c),sh:Math.max(0,d-l)}}function p(e,t,n){let r=n.devicePixelRatio>0?n.devicePixelRatio:1,i=(e,t,n)=>{if(!(t>0))return n;if(!(n>0))return t;let i=Math.abs(e-t*r);return Math.abs(e-n*r)+.5<i?n:t};return{width:i(e,n.innerWidth,n.clientWidth),height:i(t,n.innerHeight,n.clientHeight)}}function m(e){let t=e=>{let t=Number.parseFloat(e);return Number.isFinite(t)?t:0};return{x:t(e.borderLeftWidth)+t(e.paddingLeft),y:t(e.borderTopWidth)+t(e.paddingTop)}}var h=e=>Math.min(255,Math.max(0,Math.round(e)));function g(e){let t=h(e.r),n=h(e.g),r=h(e.b),i=Math.min(1,Math.max(0,Number(e.a.toFixed(4))));return i>=1?`rgb(${t}, ${n}, ${r})`:`rgba(${t}, ${n}, ${r}, ${i})`}function _(e,t){let n=Math.min(1,Math.max(0,e.a)),r=Math.min(1,Math.max(0,t.a)),i=n+r*(1-n);if(i<=0)return{r:0,g:0,b:0,a:0};let a=(e,t)=>(e*n+t*r*(1-n))/i;return{r:h(a(e.r,t.r)),g:h(a(e.g,t.g)),b:h(a(e.b,t.b)),a:Number(i.toFixed(4))}}function v(e,t){let n={r:0,g:0,b:0,a:0};for(let t=e.length-1;t>=0;--t)n=_(e[t],n);return n.a<1&&(n=_(n,t)),{...n,a:1}}var y=`cge-root`,b=1,x=9,S=11;function C(e){return!!e&&typeof e==`object`&&`nodeType`in e&&e.nodeType===b}function w(e){return!!e&&e.nodeType===x}function T(e){return!!e&&e.nodeType===S&&`host`in e}function E(e){let t=e.getRootNode();return C(t)?t.id===y:T(t)?t.host.id===y:e.id===y}function D(e,t){if(C(e)){if(e.id===`cge-root`)return;t(e)}let n=e.querySelectorAll(`*`);for(let e of n){if(e.id===`cge-root`)continue;t(e);let n=e.shadowRoot;n&&D(n,t)}}function O(e,t){let n=[];return D(e,e=>{e.matches(t)&&n.push(e)}),n}function k(e,t=[],n=0){if(n>2||!e.documentElement)return t;let r=[];D(e.documentElement,e=>{e.localName.toLowerCase()===`iframe`&&r.push(e)});for(let e of r){let r=null;try{r=e.contentDocument}catch{r=null}r?.documentElement&&(t.push(r),k(r,t,n+1))}return t}function ee(e){let t=[];for(let n of[e,...k(e)])n.documentElement&&A(n.documentElement,t);return t}function A(e,t=[]){if(C(e)){if(e.id===`cge-root`)return t;e.shadowRoot&&(t.push(e.shadowRoot),A(e.shadowRoot,t))}for(let n of e.querySelectorAll(`*`))n.id!==`cge-root`&&n.shadowRoot&&(t.push(n.shadowRoot),A(n.shadowRoot,t));return t}function j(e){if(e.parentElement)return e.parentElement;let t=e.parentNode;return T(t)?t.host:null}function M(e,t,n){let r=e;for(;r;){if(r.matches(t))return r;if(n&&r===n)return null;r=j(r)}return null}function N(e,t){if(e===t)return!1;let n=t,r=0;for(;n&&r<500;){if(r+=1,n===e)return!0;if(T(n))n=n.host;else if(w(n))try{n=n.defaultView?n.defaultView.frameElement:null}catch{n=null}else n=n.parentNode}return!1}function te(e){return i(e.getBoundingClientRect())}function P(e){let t=te(e),n=e.ownerDocument;if(n===document)return t;let r=n.defaultView;if(!r)return t;let i=null;try{i=r.frameElement}catch{i=null}if(!i)return t;let a=P(i),o=i.ownerDocument.defaultView;if(!o)return t;let s=m(o.getComputedStyle(i));return{left:a.left+s.x+t.left,top:a.top+s.y+t.top,right:a.left+s.x+t.right,bottom:a.top+s.y+t.bottom,width:t.width,height:t.height}}function F(e,t){let n=Math.max(e.left,t.left),r=Math.max(e.top,t.top),i=Math.min(e.right,t.right),o=Math.min(e.bottom,t.bottom);return i<=n||o<=r?null:a(n,r,i,o)}function ne(e){let t=P(e),n=document.defaultView;if(!n||!(t=F(t,a(0,0,n.innerWidth,n.innerHeight))))return null;let r=e.ownerDocument;if(r===document)return t;let o=r.defaultView,s=0;for(;o&&s<10;){s+=1;let e=null;try{e=o.frameElement}catch{e=null}if(!e)break;let r=P(e),a=e.ownerDocument.defaultView;if(!a)break;let c=m(a.getComputedStyle(e)),l=i({left:r.left+c.x,top:r.top+c.y,width:o.innerWidth,height:o.innerHeight}),u=F(t,l);if(!u)return null;if(t=u,o=a,a===n)break}return t}function re(e){let t=e.ownerDocument.defaultView;return t?t.getComputedStyle(e):null}function ie(e){let t=re(e);if(!t||t.display===`none`||t.visibility===`hidden`||t.visibility===`collapse`)return!0;let n=Number.parseFloat(t.opacity);if(Number.isFinite(n)&&n<=0)return!0;let r=e.getBoundingClientRect();return r.width<=0||r.height<=0}function ae(e){let t=e;for(;t;){if(t.getAttribute(`aria-hidden`)===`true`)return!0;t=j(t)}return!1}function oe(e){let t=P(e),r=ne(e),i=document.defaultView;if(!r||!i)return{fullyVisible:!1,raw:t,visible:null};let a=n;return{fullyVisible:t.width>0&&t.height>0&&t.left>=-a&&t.top>=-a&&t.right<=i.innerWidth+a&&t.bottom<=i.innerHeight+a&&r.left<=t.left+a&&r.top<=t.top+a&&r.right>=t.right-a&&r.bottom>=t.bottom-a,raw:t,visible:r}}function se(e){try{e.scrollIntoView({block:`center`,inline:`center`,behavior:`instant`})}catch{e.scrollIntoView()}}function ce(){return new Promise(e=>requestAnimationFrame(()=>e()))}async function I(e=2){for(let t=0;t<e;t+=1)await ce()}var le=new WeakMap;function ue(e){let t=le.get(e);if(t)return t;let n=e.createElement(`canvas`);n.width=1,n.height=1;let r=n.getContext(`2d`,{willReadFrequently:!0});return r?(le.set(e,r),r):null}function de(e,t){if(!e||e===`transparent`)return{r:0,g:0,b:0,a:0};let n=ue(t);if(!n)return{r:0,g:0,b:0,a:0};n.clearRect(0,0,1,1),n.fillStyle=`rgba(0, 0, 0, 0)`,n.fillStyle=e,n.fillRect(0,0,1,1);let r=n.getImageData(0,0,1,1).data;return{r:r[0]??0,g:r[1]??0,b:r[2]??0,a:Number(((r[3]??0)/255).toFixed(4))}}function et(e){if(e.parentElement)return e.parentElement;let t=e.parentNode;if(T(t))return t.host;if(w(t))try{return t.defaultView?.frameElement??null}catch{}return null}function tt(e){let t=[],n=e,r=0;for(;n&&r<300;){r+=1;let e=n.ownerDocument;if(e!==document&&!e.defaultView)break;let i=re(n);if(i){let n=de(i.backgroundColor,e);n.a>0&&t.push(n)}n=et(n)}let i=document.documentElement,a=((i?getComputedStyle(i):null)?.colorScheme??``).toLowerCase(),o=document.defaultView?.matchMedia?.(`(prefers-color-scheme: dark)`).matches??!1,s;return s=a.includes(`dark`)&&a.includes(`light`)?o:a.includes(`dark`)?!0:!a.includes(`light`)&&o,v(t,s?{r:18,g:18,b:18,a:1}:{r:255,g:255,b:255,a:1})}var L=Object.freeze({scale:2,defaultFormat:`png`,transparentBackground:!1,autoDetect:!0}),nt=[1,2,4],rt=[`png`,`svg`];function it(e,t=L.scale){let n=typeof e==`string`?Number(e):e;return nt.includes(n)?n:t}function at(e,t=L.defaultFormat){return rt.includes(e)?e:t}function ot(e){let t=e&&typeof e==`object`?e:{};return{scale:it(t.scale),defaultFormat:at(t.defaultFormat),transparentBackground:typeof t.transparentBackground==`boolean`?t.transparentBackground:L.transparentBackground,autoDetect:typeof t.autoDetect==`boolean`?t.autoDetect:L.autoDetect}}async function st(){try{return ot(await chrome.storage.local.get({...L}))}catch{return{...L}}}function ct(e){if(!e||typeof e!=`object`)return!1;let t=e.type;return t===`CGE_CAPTURE_VISIBLE`||t===`CGE_START_MANUAL`||t===`CGE_PING`}var lt=`1.1.0`,ut={svg:{minWidth:160,minHeight:80,minArea:12800,wideWidth:280,wideHeight:60,wideArea:16800},canvas:{minWidth:160,minHeight:80,minArea:12800,wideWidth:280,wideHeight:60,wideArea:16800},html:{minWidth:160,minHeight:80,minArea:12800,wideWidth:280,wideHeight:60,wideArea:16800},image:{minWidth:120,minHeight:80,minArea:9600,wideWidth:240,wideHeight:60,wideArea:14400},iframe:{minWidth:200,minHeight:120,minArea:24e3,wideWidth:300,wideHeight:80,wideArea:24e3}};function R(e,t,n=`svg`){if(!Number.isFinite(e)||!Number.isFinite(t)||e<=0||t<=0)return!1;let r=ut[n],i=e*t;return e>=r.minWidth&&t>=r.minHeight&&i>=r.minArea||e>=r.wideWidth&&t>=r.wideHeight&&i>=r.wideArea}var dt=new Set(`icon.icons.icona.icone.logo.logos.avatar.avatars.emoji.emojis.badge.badges.spinner.loader.loading.caret.chevron.close.dismiss.check.tick.copy.edit.pencil.menu.ellipsis.more.send.mic.microphone.voice.favicon.brand.sprite.glyph.glyphs`.split(`.`));function z(e){return e?e.replace(/([a-z0-9])([A-Z])/g,`$1 $2`).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean):[]}function en(e){return z(e).some(e=>dt.has(e))}var tn=new Set(`chart.charts.chartjs.canvasjs.recharts.plot.plots.plotly.highcharts.highchart.echarts.apexcharts.vega.observable.observablehq.d3.visualization.visualisation.visualizations.visualisations.dataviz.diagram.diagrams.mermaid.heatmap.heatmaps.treemap.treemaps.sankey.sparkline.infographic.infographics.gantt.cytoscape.dagre.graph.graphs.grafico.grafici.diagramma.diagrammi.visualizzazione.visualizzazioni.infografica.infografiche`.split(`.`)),nn=new Set([...tn,`tableau`,`powerbi`,`datawrapper`,`looker`,`superset`,`metabase`,`quickchart`,`embedchart`]);function rn(e){return z(e).some(e=>tn.has(e))}function an(e){return e.dataChart!==null&&e.dataChart!==void 0&&e.dataChart!==`false`||[e.title,e.ariaLabel,e.name,e.id,e.dataTestId,e.className,e.src].some(e=>z(e).some(e=>nn.has(e)))}var on=new Set([`flowchart`,`sequence`,`class`,`state`,`er`,`gantt`,`journey`,`gitgraph`,`mindmap`,`timeline`,`quadrantchart`,`requirementdiagram`,`c4context`,`c4`,`sankey`,`xychart`,`pie`,`block`,`packet`,`kanban`,`architecture`,`radar`,`treemap`]),sn=new Set([`flowchart`,`sequencediagram`,`classdiagram`,`statediagram`,`erdiagram`,`gitgraph`,`mindmap`,`xychart`,`quadrantchart`,`requirementdiagram`,`c4context`]);function cn(e){if(e.insideMermaidContainer)return!0;let t=`${e.id??``} ${e.className??``}`;return t.toLowerCase().includes(`mermaid`)||z(t).some(e=>sn.has(e))?!0:z(e.roleDescription).some(e=>on.has(e))}function ln(e,t=32){if(!e)return``;let n=e.normalize(`NFD`).replace(/[\u0300-\u036f]/g,``).toLowerCase().replace(/[^a-z0-9]+/g,`-`).replace(/^-+|-+$/g,``);return n?n.slice(0,t).replace(/-+$/g,``):``}function un(e){let t=e=>String(e).padStart(2,`0`);return`${e.getFullYear()}${t(e.getMonth()+1)}${t(e.getDate())}-${t(e.getHours())}${t(e.getMinutes())}${t(e.getSeconds())}`}function dn(e){let t=[`chatgpt-graph`],n=ln(e.label);return n&&t.push(n),t.push(un(e.date??new Date)),`${t.join(`-`)}.${e.format}`}var B=`button, [role="button"], [role="menu"], [role="menuitem"], [role="toolbar"], [role="navigation"], nav, header, footer, [role="banner"], [role="contentinfo"], [role="search"], form, select, [contenteditable="true"]`,V=`code, [contenteditable="true"]`,er=new Set([`svg`,`canvas`,`img`,`iframe`,`script`,`style`,`link`,`meta`,`br`,`hr`,`input`,`textarea`,`select`,`option`,`button`,`a`,`title`,`desc`,`defs`]),tr=[`class`,`id`,`data-testid`,`data-chart`,`data-chart-type`,`data-visualization`,`aria-roledescription`,`aria-label`,`role`],nr=2;function rr(e=document,t={}){let n={raw:[],seen:new Set,includeImages:t.includeImages??!0};return sr(n,e,e===document?ir(e):e.documentElement?[e.documentElement]:[],0),n.raw.filter(e=>!n.raw.some(t=>t!==e&&N(e.element,t.element)))}function ir(e){let t=O(e,`[data-message-author-role="assistant"]`).filter(e=>!E(e));return t.length>0?t:ar(e.location?.hostname??``)&&!or(e)?[]:e.documentElement?[e.documentElement]:[]}function ar(e){let t=e.toLowerCase();return t===`chatgpt.com`||t.endsWith(`.chatgpt.com`)||t===`chat.openai.com`}function or(e){return!!e.querySelector(`#prompt-textarea, form[data-type="unified-composer"], [contenteditable="true"][data-lexical-editor="true"], main [contenteditable="true"], main textarea`)}function sr(e,t,n,r){let i=[];for(let a of n)D(a,n=>{if(e.seen.has(n)||n.id===`cge-root`||E(n)||n.ownerDocument!==t)return;e.seen.add(n);let o=lr(e,n,a,r);o&&(e.raw.push(o),i.push(o))});return i}function cr(e,t,n){let r=j(e);for(;r;){if(r.matches(t))return r;if(r===n)return null;r=j(r)}return null}function lr(e,t,n,r){let i=t.localName.toLowerCase();if(i===`svg`){if(cr(t,`svg`,n)||!H(t)||M(t,V,n)||M(t,B,n)||W(t,n))return null;let e=t.getBoundingClientRect();if(!R(e.width,e.height,`svg`))return null;let r=cr(t,`.mermaid, [data-processed="true"], [data-mermaid]`,n)!==null||z(t.getAttribute(`class`)).includes(`mermaid`)||z(t.id).includes(`mermaid`),i=cn({id:t.id,className:t.getAttribute(`class`),roleDescription:t.getAttribute(`aria-roledescription`),insideMermaidContainer:r});return{element:t,kind:`svg`,vector:!0,label:U(t)||(i?`Diagramma Mermaid`:`Grafico SVG`),...i?{variant:`mermaid`}:{}}}if(i===`canvas`){if(!H(t)||M(t,V,n)||M(t,B,n)||W(t,n))return null;let e=t;if(!(e.width>0)||!(e.height>0))return null;let r=t.getBoundingClientRect();return R(r.width,r.height,`canvas`)?{element:t,kind:`canvas`,vector:!1,label:U(t)||`Grafico Canvas`}:null}if(i===`img`){if(!e.includeImages||!H(t)||M(t,V,n)||M(t,B,n)||t.getAttribute(`role`)===`presentation`||t.getAttribute(`role`)===`none`||W(t,n,!0))return null;let r=t;if(r.complete&&r.naturalWidth===0&&r.naturalHeight===0)return null;let i=t.getBoundingClientRect();return R(i.width,i.height,`image`)?{element:t,kind:`image`,vector:!1,label:U(t)||`Immagine`,limitation:`capture-only`}:null}if(i===`iframe`){if(!H(t)||M(t,V,n)||M(t,B,n)||W(t,n))return null;let i=t.getBoundingClientRect();return R(i.width,i.height,`iframe`)?ur(e,t,r):null}if(er.has(i)||t.namespaceURI===`http://www.w3.org/2000/svg`||!H(t)||M(t,V,n)||M(t,B,n)||W(t,n))return null;let a=!1;for(let e of tr)if(rn(t.getAttribute(e))){a=!0;break}if(!a||t.childElementCount===0)return null;let o=t.getBoundingClientRect();return R(o.width,o.height,`html`)?{element:t,kind:`html`,vector:!1,label:U(t)||`Visualizzazione HTML`,limitation:`capture-only`}:null}function ur(e,t,n){let r=an({title:t.getAttribute(`title`),ariaLabel:t.getAttribute(`aria-label`),name:t.getAttribute(`name`),className:t.getAttribute(`class`),id:t.id,src:t.getAttribute(`src`),dataTestId:t.getAttribute(`data-testid`),dataChart:t.getAttribute(`data-cge-chart`)??t.getAttribute(`data-chart`)}),i=t.getAttribute(`title`)||t.getAttribute(`aria-label`)||`Visualizzazione in iframe`,a=null;try{a=t.contentDocument}catch{a=null}if(a){let o=[];return n<nr&&a.documentElement&&(o=sr(e,a,[a.documentElement],n+1)),o.length>0?r?{element:t,kind:`iframe`,vector:!1,label:i,limitation:`capture-only`}:null:r?{element:t,kind:`iframe`,vector:!1,label:i||`Visualizzazione in iframe`,limitation:`capture-only`}:null}return r?{element:t,kind:`iframe`,vector:!1,label:i,limitation:`cross-origin`,limitationDetail:`Iframe cross-origin: esportazione solo tramite cattura dell’area visibile; SVG non disponibile.`}:null}function H(e){return!(!e.isConnected||ie(e)||ae(e))}function U(e){let t=e.getAttribute(`aria-label`);if(t&&t.trim())return t.trim();if(e.localName.toLowerCase()===`img`){let t=e.getAttribute(`alt`);if(t&&t.trim())return t.trim()}if(e.localName.toLowerCase()===`svg`){for(let t of Array.from(e.children))if(t.localName.toLowerCase()===`title`){let e=t.textContent?.trim();if(e)return e}}return``}function W(e,t,n=!1){let r=e,i=0;for(;r&&i<=4;){for(let e of[`class`,`id`,`aria-label`,`alt`,`title`,`data-testid`,`data-icon`,`name`])if(en(r.getAttribute(e)))return!0;if(n&&i===0){let e=r.getAttribute(`src`);if(e)try{if(en(new URL(e,r.ownerDocument.baseURI).pathname))return!0}catch{}}if(r===t)break;r=j(r),i+=1}return!1}var G=class extends Error{code;constructor(e,t){super(t),this.name=`ExportError`,this.code=e}};function K(e,t=`Operazione non riuscita.`){if(e instanceof G)return e.message;if(e instanceof Error){let n=e.message.trim();return n?/activeTab|<all_urls>|permission/i.test(n)&&/capture|tab|all_urls|activeTab/i.test(n)?`Cattura schermo non consentita su questa scheda. Apri il popup dell’estensione cliccando la sua icona, poi riprova.`:n:t}return typeof e==`string`&&e.trim()?e.trim():t}var q=`http://www.w3.org/2000/svg`,dr=`http://www.w3.org/1999/xlink`,ei=`http://www.w3.org/2000/xmlns/`,ti=2e6,ni=5e6,ri=10,ii=6e6,ai=12e6,oi=`fill.fill-opacity.fill-rule.stroke.stroke-opacity.stroke-width.stroke-linecap.stroke-linejoin.stroke-miterlimit.stroke-dasharray.stroke-dashoffset.opacity.display.visibility.color.paint-order.vector-effect.shape-rendering.color-interpolation.color-interpolation-filters.image-rendering.marker-start.marker-mid.marker-end.clip-path.clip-rule.mask.mask-type.filter.mix-blend-mode.isolation.stop-color.stop-opacity.flood-color.flood-opacity.lighting-color.font-family.font-size.font-weight.font-style.font-variant.font-stretch.line-height.letter-spacing.word-spacing.text-anchor.dominant-baseline.alignment-baseline.baseline-shift.text-decoration-line.text-decoration-color.text-decoration-style.text-decoration-thickness.text-transform.white-space.direction.writing-mode.unicode-bidi.font-kerning.font-feature-settings.font-variation-settings.text-rendering.transform.transform-origin.transform-box`.split(`.`),si=`display.position.top.right.bottom.left.width.height.min-width.max-width.min-height.max-height.margin-top.margin-right.margin-bottom.margin-left.padding-top.padding-right.padding-bottom.padding-left.box-sizing.border-top-width.border-right-width.border-bottom-width.border-left-width.border-top-style.border-right-style.border-bottom-style.border-left-style.border-top-color.border-right-color.border-bottom-color.border-left-color.border-top-left-radius.border-top-right-radius.border-bottom-right-radius.border-bottom-left-radius.background-color.background-image.background-clip.background-origin.background-position.background-size.background-repeat.color.font-family.font-size.font-weight.font-style.font-variant.font-stretch.line-height.letter-spacing.word-spacing.text-align.text-decoration-line.text-decoration-color.text-decoration-style.text-transform.white-space.vertical-align.direction.writing-mode.overflow.opacity.visibility.z-index.mix-blend-mode.transform.transform-origin.transform-box.text-shadow.border-collapse.border-spacing.flex-direction.flex-wrap.flex-grow.flex-shrink.flex-basis.justify-content.align-items.align-self.align-content.order.gap.row-gap.column-gap.grid-template-columns.grid-template-rows.grid-auto-flow.grid-column-start.grid-column-end.grid-row-start.grid-row-end.list-style-type.object-fit.object-position.clip-path.filter`.split(`.`),ci={rect:[`x`,`y`,`width`,`height`,`rx`,`ry`],circle:[`cx`,`cy`,`r`],ellipse:[`cx`,`cy`,`rx`,`ry`],line:[`x1`,`y1`,`x2`,`y2`],image:[`x`,`y`,`width`,`height`],use:[`x`,`y`,`width`,`height`],foreignobject:[`x`,`y`,`width`,`height`]},li=new Set([`fill`,`stroke`,`clip-path`,`mask`,`filter`,`marker-start`,`marker-mid`,`marker-end`,`cursor`,`background-image`]),ui=new Set([`fill`,`stroke`,`clip-path`,`mask`,`filter`,`marker-start`,`marker-mid`,`marker-end`,`href`,`xlink:href`]);function J(e,t=3){let n=10**t;return Math.round(e*n)/n}function di(e){if(!e)return null;let t=e.trim().split(/[\s,]+/).map(Number);if(t.length!==4||t.some(e=>!Number.isFinite(e)))return null;let[n,r,i,a]=t;return i<=0||a<=0?null:{x:n,y:r,width:i,height:a}}function ea(e){return`${J(e.x)} ${J(e.y)} ${J(e.width)} ${J(e.height)}`}function ta(e){let t=new Set;for(let n of[e.URL,e.baseURI])if(n)try{let e=new URL(n);e.hash=``,t.add(e.href)}catch{}return[...t]}function na(e,t){let n=e.trim();if(!n)return null;if(n.startsWith(`#`))return n;if(/^(data|blob|javascript|mailto|tel):/i.test(n))return null;try{let e=new URL(n,t.baseURI);if(!e.hash)return null;if(e.hash=``,ta(t).includes(e.href))return`#${new URL(n,t.baseURI).hash.slice(1)}`}catch{}return null}function ra(e,t){return e.replace(/url\(\s*(['"]?)([^)]*?)\1\s*\)/gi,(e,n,r)=>{let i=r.trim();if(!i||i.startsWith(`data:`))return e;if(i.startsWith(`#`))return`url(${i})`;let a=na(i,t);return a?`url(${a})`:e})}function ia(e,t){let n=e.trim();return!n||/^data:/i.test(n)?e:n.startsWith(`#`)?n:na(n,t)??e}function aa(e){return e.replace(/@import\s+[^;]+;?/gi,``)}function oa(e){return new Promise((t,n)=>{let r=new FileReader;r.onload=()=>{typeof r.result==`string`?t(r.result):n(Error(`Conversione in data URL non riuscita.`))},r.onerror=()=>n(r.error??Error(`Lettura del file non riuscita.`)),r.readAsDataURL(e)})}function sa(e){let t=[],n=``,r=null;for(let i of e)r?i===r?r=null:n+=i:i===`"`||i===`'`?r=i:i===`,`?(n.trim()&&t.push(n.trim()),n=``):n+=i;return n.trim()&&t.push(n.trim()),t}function ca(e,t){let n=[],r=e=>{e&&n.push(e)};try{for(let t of Array.from(e.styleSheets))r(t)}catch{}let i=t=>{try{if(t!==e)for(let e of Array.from(t.styleSheets))r(e)}catch{}for(let e of t.querySelectorAll(`*`)){let t=e.shadowRoot;if(t&&i(t),e.localName.toLowerCase()===`style`)try{r(e.sheet)}catch{}}},a=t.getRootNode();if(`host`in a){let e=a;try{for(let t of Array.from(e.styleSheets))r(t)}catch{}i(e)}else{for(let t of e.querySelectorAll(`*`)){let e=t.shadowRoot;e&&i(e)}for(let e of Array.from(t.querySelectorAll(`style`)))try{r(e.sheet)}catch{}}return[...new Set(n)]}function la(e,t,n=0){if(n>6)return;let r;try{r=e.cssRules}catch{return}for(let e of Array.from(r))if(e.type===5){let n=e,r=n.style.getPropertyValue(`font-family`).trim().replace(/^['"]|['"]$/g,``).trim();r&&t.push({family:r,style:n.style,cssText:n.cssText})}else{let r=e;`cssRules`in e&&r.cssRules&&la({cssRules:r.cssRules},t,n+1)}}function ua(e){let t=e.split(/[?#]/)[0]?.toLowerCase()??``;return t.endsWith(`.woff2`)?`font/woff2`:t.endsWith(`.woff`)?`font/woff`:t.endsWith(`.ttf`)?`font/ttf`:t.endsWith(`.otf`)?`font/otf`:t.endsWith(`.png`)?`image/png`:t.endsWith(`.jpg`)||t.endsWith(`.jpeg`)?`image/jpeg`:t.endsWith(`.webp`)?`image/webp`:t.endsWith(`.gif`)?`image/gif`:t.endsWith(`.svg`)?`image/svg+xml`:`application/octet-stream`}function da(e,t){return!e.startsWith(`data:;`)&&!e.startsWith(`data:application/octet-stream;`)?e:e.replace(/^data:[^;,]*/,`data:${t}`)}async function eo(e,t,n){try{let r=new URL(e,t.baseURI);if(r.protocol===`data:`)return e;if(!/^https?:$/.test(r.protocol)&&r.protocol!==`blob:`)return null;let i=r.origin===new URL(t.URL).origin,a=await fetch(r.href,{mode:`cors`,credentials:i?`same-origin`:`omit`});if(!a.ok)return null;let o=await a.blob();if(o.size>n)return null;let s=o.type&&o.type!==`application/octet-stream`?o.type:ua(r.href);return da(await oa(o),s)}catch{return null}}function to(e,t){let n=[`font-family`,`font-style`,`font-weight`,`font-stretch`,`font-display`,`unicode-range`,`font-feature-settings`,`font-variation-settings`,`size-adjust`,`ascent-override`,`descent-override`,`line-gap-override`],r=`@font-face{`;for(let t of n){let n=e.getPropertyValue(t);n&&(r+=`${t}:${n};`)}return r+=`src:url("${t}");}`}async function no(e,t){let n=new Set,r=[e,...Array.from(e.querySelectorAll(`*`))];for(let e of r){let t=e.localName.toLowerCase(),r=e.namespaceURI===q;if(t!==`text`&&t!==`tspan`&&t!==`textpath`&&r||t===`script`||t===`style`)continue;let i=e.ownerDocument.defaultView?.getComputedStyle(e);if(i)for(let e of sa(i.fontFamily))e&&n.add(e.toLowerCase())}if(n.size===0)return{css:``,embedded:0};let i=[];for(let n of ca(t,e))la(n,i);let a=i.filter(e=>n.has(e.family.toLowerCase()));if(a.length===0)return{css:``,embedded:0};let o=[],s=0,c=0;for(let e of a){if(c>=ri)break;let n=e.style.getPropertyValue(`src`);if(!n)continue;let r=[...n.matchAll(/url\(\s*(['"]?)([^)]*?)\1\s*\)/gi)];for(let n of r){let r=(n[2]??``).trim();if(!r)continue;let i=Math.min(ti,ni-s);if(i<=0)break;let a=null;if(!(a=r.startsWith(`data:`)?r:await eo(r,t,i)))continue;let l=Math.floor(a.length*3/4);if(!(l>i)){s+=l,o.push(to(e.style,a)),c+=1;break}}if(s>=ni)break}return{css:o.join(`
`),embedded:c}}async function ro(e,t,n){let r=0,i=!1,a=Array.from(e.querySelectorAll(`image`));for(let e of a){let a=e.getAttribute(`href`),o=e.getAttributeNS(`http://www.w3.org/1999/xlink`,`href`)??e.getAttribute(`xlink:href`),s=a??o;if(!s)continue;let c=s.trim();if(!c||c.startsWith(`data:`)||c.startsWith(`#`))continue;let l=na(c,t);if(l){io(e,l,a!==null,o!==null);continue}let u=Math.min(ii,ai-r);if(u<=0){i=!0;continue}let d=await eo(c,t,u);d?(r+=Math.floor(d.length*3/4),io(e,d,a!==null,o!==null)):(i=!0,n.some(e=>e.includes(`immagini`))||n.push(`Alcune immagini interne all’SVG non sono accessibili e non sono state incorporate.`))}return i}function io(e,t,n,r){n||!r?(e.setAttribute(`href`,t),r&&(e.removeAttributeNS(dr,`href`),e.hasAttribute(`xlink:href`)&&e.removeAttribute(`xlink:href`))):e.setAttributeNS(dr,`xlink:href`,t)}function ao(e,t){let n=[e,...Array.from(e.querySelectorAll(`*`))],r=[t,...Array.from(t.querySelectorAll(`*`))];for(let e=0;e<n.length;e+=1){let t=n[e],i=r[e];if(!t||!i)continue;let a=i.localName.toLowerCase();if(a===`script`||a===`style`)continue;let o=t.ownerDocument.defaultView;if(!o)continue;let s=o.getComputedStyle(t),c=t.namespaceURI===`http://www.w3.org/2000/svg`?[...oi,...ci[a]??[]]:si;for(let e of c){let n=s.getPropertyValue(e);if(n){li.has(e)&&(n=ra(n,t.ownerDocument));try{i.style.setProperty(e,n)}catch{}}}}}function oo(e,t){for(let t of Array.from(e.querySelectorAll(`script`)))t.remove();for(let t of Array.from(e.querySelectorAll(`iframe, object, embed`)))t.remove();for(let n of[e,...Array.from(e.querySelectorAll(`*`))])for(let e of Array.from(n.attributes)){let r=e.name.toLowerCase();if(r.startsWith(`on`))n.removeAttribute(e.name);else if((r===`href`||r===`xlink:href`)&&/^\s*javascript:/i.test(e.value))n.removeAttribute(e.name);else if(ui.has(r)){let r=ia(e.value,t);r!==e.value&&(e.namespaceURI?n.setAttributeNS(e.namespaceURI,e.name,r):n.setAttribute(e.name,r))}}for(let n of Array.from(e.querySelectorAll(`style`))){let e=n.textContent??``,r=aa(ra(e,t));r!==e&&(n.textContent=r)}}async function so(e,t){let n=e.ownerDocument,r=e.getBoundingClientRect(),i=r.width,a=r.height,o=di(e.getAttribute(`viewBox`));if(!(i>0&&a>0)){if(o)i=o.width,a=o.height;else{let t=Number.parseFloat(e.getAttribute(`width`)??``),n=Number.parseFloat(e.getAttribute(`height`)??``);i=Number.isFinite(t)&&t>0?t:0,a=Number.isFinite(n)&&n>0?n:0}}if(!(i>0)||!(a>0))throw new G(`SVG_EMPTY`,`L’SVG non ha dimensioni visibili e non può essere esportato.`);i=J(i),a=J(a);let s=o??{x:0,y:0,width:i,height:a},c=e.cloneNode(!0);ao(e,c),oo(c,n),c.removeAttribute(`data-cge-candidate`),c.getAttribute(`data-cge-tabindex`)===`added`&&c.removeAttribute(`tabindex`),c.hasAttribute(`data-cge-tabindex`)&&c.removeAttribute(`data-cge-tabindex`),c.setAttribute(`xmlns`,q),c.hasAttribute(`xmlns:xlink`)||c.setAttributeNS(ei,`xmlns:xlink`,dr),c.setAttribute(`width`,String(i)),c.setAttribute(`height`,String(a)),c.setAttribute(`viewBox`,ea(s)),c.style.setProperty(`width`,`${i}px`),c.style.setProperty(`height`,`${a}px`);let l=[],u=!1;if(t.embedResources!==!1){let[t,r]=await Promise.all([no(e,n).catch(()=>({css:``,embedded:0})),ro(c,n,l).catch(()=>!0)]);if(u=r,t.css){let e=n.createElementNS(q,`style`);e.setAttribute(`type`,`text/css`),e.setAttribute(`data-cge-fonts`,`true`),e.textContent=t.css,c.insertBefore(e,c.firstChild)}}let d=null;if(!t.transparentBackground){d=t.backgroundColor??tt(e);let r=n.createElementNS(q,`rect`);r.setAttribute(`data-cge-background`,`true`),r.setAttribute(`x`,String(J(s.x))),r.setAttribute(`y`,String(J(s.y))),r.setAttribute(`width`,String(J(s.width))),r.setAttribute(`height`,String(J(s.height))),r.setAttribute(`fill`,g(d)),c.insertBefore(r,c.firstChild)}return{text:`<?xml version="1.0" encoding="UTF-8"?>
${new XMLSerializer().serializeToString(c)}`,width:i,height:a,viewBox:ea(s),backgroundColor:d,warnings:l,hasUnresolvedResources:u}}function Y(e){return new Promise((t,n)=>{try{e.toBlob(e=>{e?t(e):n(new G(`SVG_RASTER`,`Il browser non è riuscito a generare il PNG.`))},`image/png`)}catch(e){n(e)}})}function co(e){return new Promise((t,n)=>{let r=new Blob([e.text],{type:`image/svg+xml;charset=utf-8`}),i=URL.createObjectURL(r),a=new Image;a.decoding=`async`;let o=!1,s=()=>URL.revokeObjectURL(i);a.onload=()=>{o||(o=!0,t({image:a,revoke:s}))},a.onerror=()=>{o||(o=!0,URL.revokeObjectURL(i),n(new G(`SVG_RASTER`,`Non è stato possibile rasterizzare l’SVG (risorse non supportate o bloccate dalla pagina).`)))},a.src=i})}async function lo(e,t,n=document){let r=c(e.width,e.height,t),i=l(r.width,r.height);if(i)throw new G(`TOO_LARGE`,i);let a=await co(e);try{let t=n.createElement(`canvas`);t.width=r.width,t.height=r.height;let i=t.getContext(`2d`),o;if(!i)throw new G(`SVG_RASTER`,`Canvas 2D non disponibile per generare il PNG.`);e.backgroundColor&&(i.fillStyle=g(e.backgroundColor),i.fillRect(0,0,r.width,r.height)),i.imageSmoothingEnabled=!0,i.imageSmoothingQuality=`high`;try{i.drawImage(a.image,0,0,r.width,r.height),o=await Y(t)}catch(e){throw e instanceof G?e:new G(`SVG_RASTER`,`Il PNG dell’SVG non può essere generato (contenuto non esportabile tramite canvas).`)}return{blob:o,width:r.width,height:r.height}}finally{a.revoke()}}function uo(e){if(!e)return!1;if(typeof DOMException<`u`&&e instanceof DOMException&&e.name===`SecurityError`)return!0;let t=e.name,n=e.message??``;return t===`SecurityError`||/tainted|insecure|origin-clean/i.test(n)}async function es(e,t){if(!(e.width>0)||!(e.height>0))throw new G(`CANVAS_FAILED`,`Il canvas è vuoto e non può essere esportato.`);let n=e.getBoundingClientRect();if(!(n.width>0)||!(n.height>0))throw new G(`CANVAS_FAILED`,`Il canvas non ha dimensioni visibili.`);let r=c(n.width,n.height,t.scale),i=l(r.width,r.height);if(i)throw new G(`TOO_LARGE`,i);let a=(t.targetDocument??document).createElement(`canvas`);a.width=r.width,a.height=r.height;let o=a.getContext(`2d`);if(!o)throw new G(`CANVAS_FAILED`,`Canvas 2D non disponibile per generare il PNG.`);t.transparentBackground||(o.fillStyle=g(tt(e)),o.fillRect(0,0,r.width,r.height)),o.imageSmoothingEnabled=!0,o.imageSmoothingQuality=`high`;try{return o.drawImage(e,0,0,e.width,e.height,0,0,r.width,r.height),{blob:await Y(a),width:r.width,height:r.height}}catch(e){throw uo(e)?new G(`CANVAS_TAINTED`,`Il canvas contiene dati protetti da cross-origin e non può essere letto direttamente.`):new G(`CANVAS_FAILED`,`Non è stato possibile esportare il contenuto del canvas.`)}}var ts=1e4;function ns(){return new Promise((e,t)=>{let n=!1,r=e=>{n||(n=!0,clearTimeout(i),e())},i=setTimeout(()=>{r(()=>t(new G(`CAPTURE_FAILED`,`Il service worker non ha risposto in tempo.`)))},ts);try{chrome.runtime.sendMessage({type:`CGE_CAPTURE_VISIBLE`},n=>{let i=chrome.runtime.lastError;i?r(()=>t(new G(`CAPTURE_FAILED`,i.message??`Impossibile comunicare con il service worker dell’estensione.`))):n?n.ok?n.dataUrl?r(()=>e(n.dataUrl)):r(()=>t(new G(`CAPTURE_FAILED`,`Lo screenshot non contiene dati immagine.`))):n.code===`permission`?r(()=>t(new G(`CAPTURE_PERMISSION`,`Cattura schermo non consentita su questa scheda. Apri il popup dell’estensione cliccando la sua icona, poi riprova.`))):n.code===`inactive`?r(()=>t(new G(`CAPTURE_INACTIVE`,n.error))):n.code===`rate_limited`?r(()=>t(new G(`CAPTURE_RATE_LIMITED`,n.error))):r(()=>t(new G(`CAPTURE_FAILED`,n.error))):r(()=>t(new G(`CAPTURE_FAILED`,`Nessuna risposta dal service worker dell’estensione.`)))})}catch(e){r(()=>t(new G(`CAPTURE_FAILED`,e instanceof Error?e.message:`Chiamata di cattura non riuscita.`)))}})}function rs(e){return new Promise((t,n)=>{let r=new Image;r.onload=()=>t(r),r.onerror=()=>n(new G(`CAPTURE_FAILED`,`Lo screenshot ricevuto non è un’immagine valida.`)),r.src=e})}var is=4,as=1,os=4,ss=1.25,X=40;function cs(e){return e===`auto`||e===`scroll`||e===`overlay`}function ls(e){let t=[],n=e,r=0;for(;n&&r<20;){r+=1;let e=j(n);for(;e;){let n=e.ownerDocument,r=n.defaultView;if(e!==n.documentElement&&e!==n.body&&r){let n=r.getComputedStyle(e),i=cs(n.overflowY)&&e.scrollHeight>e.clientHeight+1,a=cs(n.overflowX)&&e.scrollWidth>e.clientWidth+1;(i||a)&&t.push({kind:`element`,element:e,canX:a,canY:i})}e=j(e)}let i=n.ownerDocument,a=i.defaultView;if(a){let e=i.documentElement,n=i.scrollingElement??e,r=Math.min(a.innerWidth,e?.clientWidth||a.innerWidth),o=Math.min(a.innerHeight,e?.clientHeight||a.innerHeight),s=!!n&&n.scrollHeight>o+1,c=!!n&&n.scrollWidth>r+1;(c||s)&&t.push({kind:`window`,window:a,canX:c,canY:s})}let o=null;try{o=a?.frameElement??null}catch{o=null}if(!o)break;n=o}return t}function us(e,t,n){e.kind===`element`&&e.element?(t!==0&&e.canX&&(e.element.scrollLeft+=t),n!==0&&e.canY&&(e.element.scrollTop+=n)):e.window&&e.window.scrollBy({left:e.canX?t:0,top:e.canY?n:0,behavior:`instant`})}async function ds(e,t,n,r){let i=P(e);for(let a=0;a<2;a+=1){let a=!1;for(let o of t){let t=n-i.left,s=r-i.top,c=o.canX&&Math.abs(t)>.4,l=o.canY&&Math.abs(s)>.4;if(!c&&!l)continue;us(o,c?-t:0,l?-s:0),await ce();let u=P(e);(Math.abs(u.left-i.left)>.05||Math.abs(u.top-i.top)>.05)&&(a=!0),i=u}if(!a||Math.abs(n-i.left)<=.5&&Math.abs(r-i.top)<=.5)break}return i}function ec(e){let t=e.ownerDocument;if(t===document)return{left:0,top:0};let n=t.defaultView;if(!n)return{left:0,top:0};let r=null;try{r=n.frameElement}catch{r=null}if(!r)return{left:0,top:0};let i=r.ownerDocument.defaultView;if(!i)return{left:0,top:0};let a=P(r),o=m(i.getComputedStyle(r));return{left:a.left+o.x,top:a.top+o.y}}async function tc(e,t,n,r,i,a,o,s){let c=ec(e);await ds(e,t,c.left+s-r.start,c.top+s-i.start),await ce();let l=P(e),u=l.left,d=l.top,f=l.left+r.start,p=l.left+r.end,m=l.top+i.start,h=l.top+i.end;return f<0?u=-r.start:p>a&&(u=a-r.end),m<0?d=-i.start:h>o&&(d=o-i.end),n.length>0&&(Math.abs(u-l.left)>.4||Math.abs(d-l.top)>.4)&&(l=await ds(e,n,u,d)),l}function nc(e,t){let n=[];for(let r of[t,...k(t)])r.documentElement&&D(r.documentElement,t=>{if(t===e||t.contains(e)||e.contains(t)||E(t))return;let r=t.ownerDocument.defaultView?.getComputedStyle(t);r&&(r.position===`fixed`||r.position===`sticky`)&&r.display!==`none`&&r.visibility!==`hidden`&&r.visibility!==`collapse`&&Number.parseFloat(r.opacity)!==0&&n.push(t)});return n}function rc(e){let t=document.documentElement,n=Math.min(window.innerWidth,t.clientWidth||window.innerWidth),r=Math.min(window.innerHeight,t.clientHeight||window.innerHeight),i=e.ownerDocument,a=0;for(;i!==document&&a<10;){a+=1;let e=i.defaultView;if(!e)break;let t=i.documentElement;n=Math.min(n,e.innerWidth,t?.clientWidth||e.innerWidth),r=Math.min(r,e.innerHeight,t?.clientHeight||e.innerHeight);let o=null;try{o=e.frameElement}catch{o=null}if(!o)break;i=o.ownerDocument}return{width:n,height:r}}function ic(e){let t=[];for(let n of e){let e=n.style;e&&(t.push({element:n,opacity:e.getPropertyValue(`opacity`),opacityPriority:e.getPropertyPriority(`opacity`),pointerEvents:e.getPropertyValue(`pointer-events`),pointerEventsPriority:e.getPropertyPriority(`pointer-events`)}),e.setProperty(`opacity`,`0`,`important`),e.setProperty(`pointer-events`,`none`,`important`))}return t}function ac(e){for(let t of e){let e=t.element.style;e&&(t.opacity?e.setProperty(`opacity`,t.opacity,t.opacityPriority):e.removeProperty(`opacity`),t.pointerEvents?e.setProperty(`pointer-events`,t.pointerEvents,t.pointerEventsPriority):e.removeProperty(`pointer-events`))}}function oc(e,t,n){if(e<=t+.01)return[{start:0,end:e}];let r=Math.max(1,t-n),i=[],a=0;for(let n=0;n<e-.01&&a<400;n+=r){a+=1;let r=Math.min(e,n+t);if(i.push({start:n,end:r}),r>=e-.01)break}return i}function sc(e,t,n,r,i){let a=e.left+t.start,o=e.top+n.start,s=e.left+t.end,c=e.top+n.end;return a>=-1.25&&o>=-1.25&&s<=r+ss&&c<=i+ss}async function cc(){let e=null;for(let t=0;t<6;t+=1)try{return await ns()}catch(n){if(n instanceof G&&n.code===`CAPTURE_RATE_LIMITED`){e=n,await new Promise(e=>setTimeout(e,650+t*200));continue}throw n}throw e instanceof G?e:new G(`CAPTURE_RATE_LIMITED`,`Troppe catture ravvicinate: attendi un istante e riprova.`)}async function lc(e,t){if(!e.isConnected)throw new G(`NO_ELEMENT`,`L’elemento non è più presente nella pagina.`);let n=document.documentElement,r=window.innerWidth,i=window.innerHeight,a=Math.min(r,n.clientWidth||r),o=Math.min(i,n.clientHeight||i);if(a<X||o<X)throw new G(`CAPTURE_TOO_LARGE`,`La viewport è troppo piccola per catturare l’elemento.`);let s=P(e),u=s.width,d=s.height;if(!(u>0)||!(d>0))throw new G(`NO_ELEMENT`,`L’elemento non ha dimensioni visibili.`);let m=c(u,d,t.scale),h=l(m.width,m.height);if(h)throw new G(`TOO_LARGE`,h);let g=ls(e),_=g.findIndex(e=>e.kind===`window`),v=_>=0?g.slice(0,_+1):g,y=_>=0?g.slice(_+1):[],b=nc(e,document),x=(t.targetDocument??document).createElement(`canvas`);x.width=m.width,x.height=m.height;let S=x.getContext(`2d`);if(!S)throw new G(`CAPTURE_FAILED`,`Canvas 2D non disponibile per elaborare la cattura.`);S.imageSmoothingEnabled=!0,S.imageSmoothingQuality=`high`;let C=rc(e),w=e.ownerDocument===document?0:os,T=Math.max(1,Math.min(a,C.width-w*2)),E=Math.max(1,Math.min(o,C.height-w*2));if(T<X||E<X)throw new G(`CAPTURE_TOO_LARGE`,`La viewport o il contenitore iframe sono troppo piccoli per catturare l’elemento.`);let D=oc(u,T,is),O=oc(d,E,is);t.hideOverlay();let k=ic(b);try{await I(2);for(let r=0;r<O.length;r+=1){let i=O[r];for(let s=0;s<D.length;s+=1){let c=D[s],l=await tc(e,v,y,c,i,a,o,w);if(await I(2),l=P(e),sc(l,c,i,a,o)||(l=await tc(e,v,y,c,i,a,o,w),await I(2),l=P(e)),!sc(l,c,i,a,o))throw new G(`CAPTURE_TOO_LARGE`,`Non è stato possibile catturare l’intera area (${Math.round(u)}×${Math.round(d)} px) senza tagli: l’elemento non può essere rivelato completamente nella viewport o nel contenitore in cui si trova. Riduci lo zoom, ingrandisci la finestra o seleziona un’area più piccola con la selezione manuale.`);let h=s>0?as:0,g=r>0?as:0,_=c.start+h,b=i.start+g,x={left:l.left+_,top:l.top+b,right:l.left+c.end,bottom:l.top+i.end},C=await rs(await cc()),T={innerWidth:window.innerWidth,innerHeight:window.innerHeight,clientWidth:n.clientWidth,clientHeight:n.clientHeight,devicePixelRatio:window.devicePixelRatio||1},E=p(C.naturalWidth,C.naturalHeight,T),O=f(x,C.naturalWidth,C.naturalHeight,E.width,E.height);if(O.sw<1||O.sh<1)throw new G(`CAPTURE_FAILED`,`Un riquadro della cattura è risultato vuoto.`);let k=c.start<=.01?0:Math.round(c.start*t.scale),ee=i.start<=.01?0:Math.round(i.start*t.scale),A=c.end>=u-.01?m.width:Math.round(c.end*t.scale),j=i.end>=d-.01?m.height:Math.round(i.end*t.scale),M=k+(s>0?Math.round(h*t.scale):0),N=ee+(r>0?Math.round(g*t.scale):0);A<=M||j<=N||S.drawImage(C,O.sx,O.sy,O.sw,O.sh,M,N,A-M,j-N)}}let r;try{r=await Y(x)}catch{throw new G(`CAPTURE_FAILED`,`Non è stato possibile convertire la cattura in PNG.`)}return{blob:r,width:m.width,height:m.height}}finally{ac(k),t.showOverlay()}}async function uc(e,t,n,r={}){let i=r.targetDocument??document,a=r.viewportWidth??window.innerWidth,o=r.viewportHeight??window.innerHeight,s=await rs(e),u=a,d=o;if(r.mappingMetrics){let e=p(s.naturalWidth,s.naturalHeight,r.mappingMetrics);u=e.width,d=e.height}let m=f(t,s.naturalWidth,s.naturalHeight,u,d);if(m.sw<1||m.sh<1)throw new G(`CAPTURE_OFFSCREEN`,`L’area da catturare non è visibile nella viewport: nessun file è stato creato.`);let h=c(t.width,t.height,n),g=l(h.width,h.height);if(g)throw new G(`TOO_LARGE`,g);let _=i.createElement(`canvas`);_.width=h.width,_.height=h.height;let v=_.getContext(`2d`),y;if(!v)throw new G(`CAPTURE_FAILED`,`Canvas 2D non disponibile per elaborare la cattura.`);v.imageSmoothingEnabled=!0,v.imageSmoothingQuality=`high`,v.drawImage(s,m.sx,m.sy,m.sw,m.sh,0,0,h.width,h.height);try{y=await Y(_)}catch{throw new G(`CAPTURE_FAILED`,`Non è stato possibile convertire la cattura in PNG.`)}return{blob:y,width:h.width,height:h.height}}async function dc(e,t){let n=window.innerWidth,r=window.innerHeight;if(!u(e,n,r,.75))throw new G(`CAPTURE_OFFSCREEN`,`L’area selezionata non è completamente visibile nella viewport. Riselezionala o riduci lo zoom.`);let i=document.documentElement,a={innerWidth:n,innerHeight:r,clientWidth:i.clientWidth,clientHeight:i.clientHeight,devicePixelRatio:window.devicePixelRatio||1},o;t.hideOverlay();try{await I(2),o=await ns()}finally{t.showOverlay()}return uc(o,e,t.scale,{targetDocument:t.targetDocument??document,viewportWidth:n,viewportHeight:r,mappingMetrics:a})}async function el(e){if(!e.isConnected)throw new G(`NO_ELEMENT`,`L’elemento non è più presente nella pagina.`);let t=oe(e),n=!1;if(t.fullyVisible||(se(e),await I(3),n=!0,t=oe(e)),t.fullyVisible)return{rect:t.raw,scrolled:n};let r=window.innerWidth,i=window.innerHeight,a=t.raw;throw d(a.width,a.height,r,i,1)?new G(`CAPTURE_TOO_LARGE`,`L’elemento è più grande della viewport (${Math.round(a.width)}×${Math.round(a.height)} px rispetto a ${r}×${i} px): riduci lo zoom del browser o ingrandisci la finestra per esportarlo senza tagli.`):new G(`CAPTURE_OFFSCREEN`,`L’elemento non è completamente visibile nella viewport o nel contenitore iframe (${Math.round(a.width)}×${Math.round(a.height)} px). Riduci lo zoom, ingrandisci la finestra o seleziona un’area più piccola con la selezione manuale.`)}async function tl(e,t){if(!e.isConnected)throw new G(`NO_ELEMENT`,`L’elemento non è più presente nella pagina.`);let n=P(e),r=rc(e);if(n.width>r.width+1||n.height>r.height+1)return{...await lc(e,t),scrolled:!0};let i=await el(e);return{...await dc(i.rect,t),scrolled:i.scrolled}}function Z(...e){let t=[...new Set(e.filter(e=>!!e&&e.trim().length>0))];return t.length>0?t.join(` `):void 0}function nl(e){return{hideOverlay:()=>e.setHiddenForCapture(!0),showOverlay:()=>e.setHiddenForCapture(!1)}}var rl=`Sfondo trasparente non disponibile per la cattura schermo: è stato mantenuto lo sfondo visibile.`;async function Q(e,t,n,r){let i;if(e.kind===`area`||e.areaRect){if(!e.areaRect)throw new G(`NO_ELEMENT`,`Area di selezione non disponibile.`);i=await dc(e.areaRect,{scale:t,...r})}else{if(!e.element||!e.element.isConnected)throw new G(`NO_ELEMENT`,`L’elemento non è più presente nella pagina.`);let n=await tl(e.element,{scale:t,...r});i={blob:n.blob,width:n.width,height:n.height}}return{...i,notice:n?rl:void 0,usedFallback:!1}}async function il(e,t,n){if(!e.element)throw new G(`NO_ELEMENT`,`SVG non più presente nella pagina.`);let r=e.element,i=t.scale,a=t.transparentBackground,o;try{o=await so(r,{transparentBackground:a})}catch(t){try{let t=await Q(e,i,a,n);return{...t,usedFallback:!0,notice:Z(`Serializzazione SVG non riuscita: PNG creato con cattura schermo.`,t.notice)}}catch(e){throw new G(e instanceof G?e.code:`SVG_RASTER`,`${K(t,`Serializzazione SVG non riuscita.`)} Anche la cattura schermo di riserva non è riuscita: ${K(e)}`)}}if(o.hasUnresolvedResources)try{let t=await Q(e,i,a,n);return{...t,usedFallback:!0,notice:Z(`Alcune risorse dell’SVG non sono state incorporate: PNG creato con cattura schermo.`,t.notice)}}catch{}try{return{...await lo(o,i),usedFallback:!1,notice:Z(o.warnings[0])}}catch(t){try{let t=await Q(e,i,a,n);return{...t,usedFallback:!0,notice:Z(`Il rendering vettoriale non è riuscito: PNG creato con cattura schermo.`,t.notice)}}catch(e){throw new G(e instanceof G?e.code:`SVG_RASTER`,`${K(t,`Rasterizzazione SVG non riuscita.`)} Anche la cattura schermo di riserva non è riuscita: ${K(e)}`)}}}async function al(e,t,n){if(!e.element)throw new G(`NO_ELEMENT`,`Canvas non più presente nella pagina.`);let r=e.element;try{return{...await es(r,{scale:t.scale,transparentBackground:t.transparentBackground}),usedFallback:!1}}catch(r){if(r instanceof G&&r.code===`TOO_LARGE`)throw r;try{let r=await Q(e,t.scale,t.transparentBackground,n);return{...r,usedFallback:!0,notice:Z(`Il canvas non è leggibile direttamente (contenuto cross-origin): PNG creato con cattura schermo.`,r.notice)}}catch(e){throw new G(e instanceof G?e.code:`CANVAS_FAILED`,`${K(r,`Export del canvas non riuscito.`)} Anche la cattura schermo di riserva non è riuscita: ${K(e)}`)}}}async function ol(e,t,n){switch(e.kind){case`svg`:return il(e,t,n);case`canvas`:return al(e,t,n);case`html`:case`iframe`:case`image`:case`area`:return Q(e,t.scale,t.transparentBackground,n);default:throw new G(`UNKNOWN`,`Tipo di visualizzazione non supportato.`)}}async function sl(e){if(typeof ClipboardItem>`u`||!navigator.clipboard||typeof navigator.clipboard.write!=`function`)throw new G(`CLIPBOARD_UNAVAILABLE`,`La copia di immagini negli appunti non è supportata da questo browser. Usa “Scarica PNG”.`);try{await navigator.clipboard.write([new ClipboardItem({"image/png":e})])}catch(e){let t=e.name;throw t===`NotAllowedError`||t===`SecurityError`?new G(`CLIPBOARD_FAILED`,`Il browser non ha consentito la copia negli appunti. Concedi il permesso o usa “Scarica PNG”.`):new G(`CLIPBOARD_FAILED`,`Copia negli appunti non riuscita${e instanceof Error&&e.message?`: ${e.message}`:`.`}`)}}function cl(e,t){let n=URL.createObjectURL(e),r=document.createElement(`a`);r.href=n,r.download=t,r.rel=`noopener`,r.style.display=`none`,(document.body??document.documentElement).appendChild(r),r.click(),r.remove(),window.setTimeout(()=>URL.revokeObjectURL(n),3e4)}async function ll(e,t,n,r,i=new Date){let a=nl(r);if(t===`download-svg`){if(!e.vector||e.kind!==`svg`||!e.element)throw new G(`SVG_NOT_AVAILABLE`,`SVG non disponibile: questa visualizzazione non è vettoriale e viene esportata solo come PNG.`);try{let r=await so(e.element,{transparentBackground:n.transparentBackground}),a=new Blob([r.text],{type:`image/svg+xml;charset=utf-8`}),o=dn({format:`svg`,label:e.label,date:i});return cl(a,o),{action:t,kind:e.kind,format:`svg`,blob:a,filename:o,width:r.width,height:r.height,bytes:a.size,notice:Z(r.warnings[0]),usedFallback:!1}}catch(e){throw e instanceof G?e:new G(`UNKNOWN`,K(e,`Esportazione SVG non riuscita.`))}}let o=await ol(e,n,a),s=dn({format:`png`,label:e.label,date:i});return t===`copy-png`?await sl(o.blob):cl(o.blob,s),{action:t,kind:e.kind,format:`png`,blob:o.blob,filename:s,width:o.width,height:o.height,bytes:o.blob.size,notice:o.notice,usedFallback:o.usedFallback}}var ul=`Iframe cross-origin: è possibile esportare solo l’area visibile tramite cattura schermo.`;function dl(e){return e.localName.toLowerCase()===`svg`}function eu(e){if(dl(e))return e;try{let t=e.closest(`svg`);if(t)return t}catch{}return e}function tu(e){try{let t=e.contentDocument;if(t&&t.documentElement)return t}catch{}return null}function nu(e){return tu(e)?{element:e,kind:`iframe`,vector:!1,limitation:`capture-only`}:{element:e,kind:`iframe`,vector:!1,limitation:`cross-origin`,limitationDetail:ul}}function ru(e){let t=e.localName.toLowerCase();if(dl(e))return{element:e,kind:`svg`,vector:!0};if(t===`canvas`)return{element:e,kind:`canvas`,vector:!1};if(t===`img`)return{element:e,kind:`image`,vector:!1,limitation:`capture-only`};if(t===`iframe`)return nu(e);let n=e.getBoundingClientRect();if(!(n.width>0)||!(n.height>0))return{element:e,kind:`html`,vector:!1,limitation:`capture-only`};let r=n.width*n.height,i=[];if(D(e,t=>{if(t===e)return;let n=t.localName.toLowerCase();if(n!==`svg`&&n!==`canvas`&&n!==`img`&&n!==`iframe`||n===`svg`&&t.parentElement?.closest(`svg`))return;let a=t.getBoundingClientRect();if(!(a.width>0)||!(a.height>0))return;let o=a.width*a.height/r;o>=.55&&i.push({element:t,ratio:o})}),i.length===1){let e=i[0].element,t=e.localName.toLowerCase();if(dl(e))return{element:e,kind:`svg`,vector:!0};if(t===`canvas`)return{element:e,kind:`canvas`,vector:!1};if(t===`img`)return{element:e,kind:`image`,vector:!1,limitation:`capture-only`};if(t===`iframe`)return nu(e)}return{element:e,kind:`html`,vector:!1,limitation:`capture-only`}}function iu(e){return e.composedPath().some(e=>C(e)&&e.classList.contains(`cge-manual-hud`))}function au(e){let t=e.target;if(C(t))return t;if(t&&typeof t==`object`&&`parentElement`in t){let e=t.parentElement;if(e)return e}return null}var ou=class{overlay;callbacks;active=!1;mode=`element`;elementAbort=null;globalAbort=null;layerAbort=null;frameDocs=[];hoveredElement=null;dragging=!1;dragPointerId=null;dragStart={x:0,y:0};constructor(e,t){this.overlay=e,this.callbacks=t}isActive(){return this.active}start(e=`element`){this.active||(this.active=!0,this.globalAbort=new AbortController,this.bindGlobal(this.globalAbort.signal)),this.setMode(e,!0)}stop(){this.active&&(this.active=!1,this.dragging=!1,this.dragPointerId=null,this.hoveredElement=null,this.cleanupElementListeners(),this.globalAbort?.abort(),this.globalAbort=null,this.cleanupLayerListeners()),this.overlay.hideManualLayer()}setMode(e,t=!1){this.active&&(t||e!==this.mode)&&(this.mode=e,this.dragging=!1,this.dragPointerId=null,this.overlay.showManualLayer(e),this.cleanupElementListeners(),this.cleanupLayerListeners(),e===`element`?this.bindElementListeners():this.bindLayerListeners())}onEscapeKey=e=>{this.active&&e.key===`Escape`&&(e.preventDefault(),e.stopPropagation(),this.callbacks.onCancel())};bindGlobal(e){let t=window;t.addEventListener(`keydown`,this.onEscapeKey,{capture:!0,signal:e});let n=()=>{this.hoveredElement=null,this.overlay.setPickBox(null),this.dragging&&(this.dragging=!1,this.dragPointerId=null,this.overlay.setAreaBox(null))};t.addEventListener(`resize`,n,{signal:e}),t.addEventListener(`scroll`,n,{capture:!0,signal:e});for(let t of this.frameDocs)t.defaultView?.addEventListener(`scroll`,n,{capture:!0,signal:e})}bindElementListeners(){this.cleanupElementListeners();let e=new AbortController;this.elementAbort=e;let t=[document,...k(document)];this.frameDocs=t.slice(1);for(let n of t){let t=n.defaultView;if(!t)continue;let r={capture:!0,signal:e.signal};t.addEventListener(`pointermove`,this.onPointerMove,r),t.addEventListener(`pointerdown`,this.onPointerDown,r),t.addEventListener(`click`,this.onClick,r),n!==document&&t.addEventListener(`keydown`,this.onEscapeKey,r)}for(let t of this.frameDocs)t.defaultView?.addEventListener(`scroll`,()=>{this.hoveredElement=null,this.overlay.setPickBox(null)},{capture:!0,signal:e.signal})}cleanupElementListeners(){this.elementAbort?.abort(),this.elementAbort=null,this.overlay.setPickBox(null),this.hoveredElement=null}onPointerMove=e=>{if(!this.active||this.mode!==`element`||this.overlay.isInOverlay(e))return;let t=au(e);if(!t||E(t))return;let n=eu(t);if(n!==this.hoveredElement){this.hoveredElement=n;let e=ne(n);this.overlay.setPickBox(e)}};onPointerDown=e=>{this.active&&this.mode===`element`&&(this.overlay.isInOverlay(e)||(e.preventDefault(),e.stopPropagation(),e.stopImmediatePropagation()))};onClick=e=>{if(!this.active||this.mode!==`element`||this.overlay.isInOverlay(e))return;e.preventDefault(),e.stopPropagation(),e.stopImmediatePropagation();let t=au(e);if(!t||E(t))return;let n=ru(eu(t));this.overlay.setPickBox(null),this.callbacks.onPick(n)};cleanupLayerListeners(){this.layerAbort?.abort(),this.layerAbort=null,this.dragging=!1,this.dragPointerId=null,this.overlay.setAreaBox(null)}bindLayerListeners(){this.cleanupLayerListeners();let e=new AbortController;this.layerAbort=e;let t=this.overlay.manualLayer,n=e.signal;t.addEventListener(`pointerdown`,this.onLayerPointerDown,{signal:n}),t.addEventListener(`pointermove`,this.onLayerPointerMove,{signal:n}),t.addEventListener(`pointerup`,this.onLayerPointerUp,{signal:n}),t.addEventListener(`pointercancel`,this.onLayerPointerCancel,{signal:n})}onLayerPointerDown=e=>{if(!this.active||this.mode!==`area`||this.dragging||iu(e))return;let t=e;if(t.button===0&&au(e)!==this.overlay.manualHud){e.preventDefault(),e.stopPropagation(),this.dragging=!0,this.dragPointerId=t.pointerId,this.dragStart={x:t.clientX,y:t.clientY};try{this.overlay.manualLayer.setPointerCapture(t.pointerId)}catch{}this.overlay.setAreaBox(null)}};onLayerPointerMove=e=>{if(!this.dragging)return;let t=e;if(this.dragPointerId!==null&&t.pointerId!==this.dragPointerId)return;e.preventDefault(),e.stopPropagation();let n=s(o(this.dragStart.x,this.dragStart.y,t.clientX,t.clientY),window.innerWidth,window.innerHeight);this.overlay.setAreaBox(n)};onLayerPointerUp=e=>{if(!this.dragging)return;let t=e;if(this.dragPointerId!==null&&t.pointerId!==this.dragPointerId)return;e.preventDefault(),e.stopPropagation(),this.releaseCapture(t.pointerId),this.dragging=!1,this.dragPointerId=null;let n=s(o(this.dragStart.x,this.dragStart.y,t.clientX,t.clientY),window.innerWidth,window.innerHeight);n.width>=8&&n.height>=8?(this.overlay.setAreaBox(null),this.callbacks.onPickArea(n)):this.overlay.setAreaBox(null)};onLayerPointerCancel=()=>{this.dragging&&(this.dragPointerId!==null&&this.releaseCapture(this.dragPointerId),this.dragging=!1,this.dragPointerId=null,this.overlay.setAreaBox(null))};releaseCapture(e){try{this.overlay.manualLayer.hasPointerCapture(e)&&this.overlay.manualLayer.releasePointerCapture(e)}catch{}}refreshFrames(){this.active&&k(document).length!==this.frameDocs.length&&this.mode===`element`&&this.bindElementListeners()}},su=`
:host {
  all: initial;
  color-scheme: light dark;
}
*, *::before, *::after {
  box-sizing: border-box;
}
[hidden] {
  display: none !important;
}
button {
  font: inherit;
  color: inherit;
  background: none;
  border: 0;
  margin: 0;
  padding: 0;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.cge-layer {
  --cge-accent: #60a5fa;
  --cge-accent-strong: #3b82f6;
  --cge-surface: rgba(17, 24, 39, 0.96);
  --cge-surface-border: rgba(255, 255, 255, 0.14);
  --cge-text: #f9fafb;
  --cge-text-muted: #cbd5e1;
  --cge-font: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  font-family: var(--cge-font);
  font-size: 12px;
  line-height: 1.35;
  color: var(--cge-text);
  text-align: left;
  direction: ltr;
  -webkit-font-smoothing: antialiased;
}
.cge-layer button:focus-visible {
  outline: 2px solid #93c5fd;
  outline-offset: 1px;
}

/* ---------- Toolbar ---------- */
.cge-toolbar {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 6;
  display: flex;
  align-items: center;
  gap: 3px;
  max-width: calc(100vw - 16px);
  padding: 4px;
  border-radius: 12px;
  border: 1px solid var(--cge-surface-border);
  background: var(--cge-surface);
  color: var(--cge-text);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.30), 0 1px 0 rgba(255, 255, 255, 0.08) inset;
  -webkit-backdrop-filter: blur(10px) saturate(1.2);
  backdrop-filter: blur(10px) saturate(1.2);
  pointer-events: auto;
  white-space: nowrap;
  user-select: none;
  visibility: hidden;
  opacity: 0;
  transform: translateY(3px);
  transition: opacity 0.14s ease, transform 0.14s ease, visibility 0s linear 0.14s;
}
.cge-toolbar[data-visible="true"] {
  visibility: visible;
  opacity: 1;
  transform: translateY(0);
  transition: opacity 0.14s ease, transform 0.14s ease, visibility 0s linear 0s;
}
.cge-toolbar button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 8px;
  border-radius: 8px;
  color: var(--cge-text);
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.005em;
  white-space: nowrap;
  transition: background-color 0.12s ease, color 0.12s ease, opacity 0.12s ease;
}
.cge-toolbar button.cge-btn-secondary {
  color: #e5e7eb;
  background: transparent;
}
.cge-toolbar button.cge-btn-secondary:hover {
  background: rgba(255, 255, 255, 0.13);
  color: #ffffff;
}
.cge-toolbar button.cge-btn-primary {
  background: #f9fafb;
  color: #111827;
  font-weight: 600;
}
.cge-toolbar button.cge-btn-primary:hover {
  background: #ffffff;
}
.cge-toolbar .cge-btn-icon {
  display: inline-flex;
  width: 14px;
  height: 14px;
  flex: 0 0 14px;
  align-items: center;
  justify-content: center;
}
.cge-toolbar .cge-btn-icon svg {
  width: 14px;
  height: 14px;
  display: block;
}
.cge-toolbar .cge-btn-label {
  display: inline-block;
}
.cge-toolbar .cge-limit {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 24px;
  margin: 0 2px 0 1px;
  padding: 0 6px 0 4px;
  border-radius: 7px;
  background: rgba(251, 191, 36, 0.13);
  color: #fde68a;
  font-size: 10.5px;
  font-weight: 550;
  cursor: help;
}
.cge-toolbar .cge-limit-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 15px;
  height: 15px;
  flex: 0 0 15px;
  border-radius: 999px;
  border: 1.5px solid currentColor;
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
}
.cge-toolbar .cge-limit-text {
  white-space: nowrap;
}
@media (max-width: 640px) {
  .cge-toolbar .cge-limit {
    padding: 0 3px;
  }
  .cge-toolbar .cge-limit-text {
    display: none;
  }
}
.cge-layer .cge-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.cge-toolbar[aria-busy="true"] button {
  pointer-events: none;
  opacity: 0.55;
}
.cge-toolbar[aria-busy="true"] button.is-busy {
  opacity: 1;
}
.cge-toolbar button.is-busy::after {
  content: "";
  width: 10px;
  height: 10px;
  flex: 0 0 10px;
  border-radius: 50%;
  border: 2px solid currentColor;
  border-right-color: transparent;
  animation: cge-spin 0.7s linear infinite;
}
@keyframes cge-spin {
  to { transform: rotate(360deg); }
}
@media (max-width: 380px) {
  .cge-toolbar button {
    padding: 0 7px;
    font-size: 11.5px;
  }
  .cge-toolbar .cge-btn-icon {
    display: none;
  }
}

/* ---------- Riquadri evidenziazione ---------- */
.cge-focus-box {
  position: fixed;
  z-index: 2;
  pointer-events: none;
  border: 2px solid rgba(96, 165, 250, 0.95);
  border-radius: 7px;
  box-shadow: 0 0 0 3px rgba(96, 165, 250, 0.18), 0 0 0 1px rgba(15, 23, 42, 0.35);
}
.cge-pick-box {
  position: absolute;
  z-index: 3;
  pointer-events: none;
  border: 2px solid var(--cge-accent);
  border-radius: 4px;
  background: rgba(96, 165, 250, 0.13);
  box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.45), 0 0 0 9999px rgba(15, 23, 42, 0.04);
}
.cge-area-box {
  position: absolute;
  z-index: 3;
  pointer-events: none;
  border: 2px solid var(--cge-accent);
  background: rgba(96, 165, 250, 0.16);
  box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.55);
  border-radius: 2px;
}
.cge-area-size {
  position: absolute;
  right: -1px;
  bottom: -25px;
  padding: 2px 6px;
  border-radius: 6px;
  background: rgba(17, 24, 39, 0.94);
  color: #f9fafb;
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.25);
}

/* ---------- Selezione manuale ---------- */
.cge-manual {
  position: fixed;
  inset: 0;
  z-index: 5;
  pointer-events: none;
  font-family: var(--cge-font);
}
.cge-manual[data-mode="area"] {
  pointer-events: auto;
  cursor: crosshair;
}
.cge-manual-hud {
  position: absolute;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 6px 8px;
  width: max-content;
  max-width: calc(100vw - 20px);
  padding: 6px 7px 6px 11px;
  border-radius: 14px;
  border: 1px solid var(--cge-surface-border);
  background: var(--cge-surface);
  color: var(--cge-text);
  box-shadow: 0 12px 34px rgba(0, 0, 0, 0.34), 0 1px 0 rgba(255, 255, 255, 0.08) inset;
  -webkit-backdrop-filter: blur(10px) saturate(1.2);
  backdrop-filter: blur(10px) saturate(1.2);
  pointer-events: auto;
  cursor: default;
  user-select: none;
}
.cge-hud-badge {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  background: rgba(96, 165, 250, 0.18);
  color: #bfdbfe;
  font-size: 11px;
  font-weight: 650;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  white-space: nowrap;
}
.cge-hud-help {
  color: var(--cge-text-muted);
  font-size: 12px;
  white-space: nowrap;
}
@media (max-width: 700px) {
  .cge-hud-help {
    white-space: normal;
    text-align: center;
    flex: 1 1 100%;
    order: 5;
  }
}
.cge-hud-modes {
  display: inline-flex;
  padding: 2px;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.08);
}
.cge-hud-modes button {
  height: 24px;
  padding: 0 9px;
  border-radius: 7px;
  color: #e5e7eb;
  font-size: 11.5px;
  font-weight: 550;
}
.cge-hud-modes button:hover {
  background: rgba(255, 255, 255, 0.10);
}
.cge-hud-modes button[aria-pressed="true"] {
  background: #f9fafb;
  color: #111827;
  font-weight: 650;
}
.cge-hud-cancel {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 8px;
  border-radius: 8px;
  color: #fecaca;
  font-size: 11.5px;
  font-weight: 550;
}
.cge-hud-cancel:hover {
  background: rgba(248, 113, 113, 0.16);
  color: #fee2e2;
}
.cge-hud-cancel kbd {
  display: inline-flex;
  align-items: center;
  height: 17px;
  padding: 0 4px;
  border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.07);
  color: #e5e7eb;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10px;
  line-height: 1;
}

/* ---------- Toast ---------- */
.cge-toasts {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 8;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  max-width: min(380px, calc(100vw - 24px));
  pointer-events: none;
}
.cge-toast {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  max-width: 100%;
  padding: 9px 9px 9px 12px;
  border-radius: 11px;
  border: 1px solid var(--cge-surface-border);
  border-left: 3px solid var(--cge-accent);
  background: var(--cge-surface);
  color: var(--cge-text);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.30);
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.4;
  pointer-events: auto;
  animation: cge-toast-in 0.18s ease-out;
}
.cge-toast--success { border-left-color: #34d399; }
.cge-toast--error { border-left-color: #f87171; }
.cge-toast--info { border-left-color: #60a5fa; }
.cge-toast-text {
  overflow-wrap: anywhere;
}
.cge-toast-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  flex: 0 0 20px;
  border-radius: 6px;
  color: #cbd5e1;
  font-size: 16px;
  line-height: 1;
}
.cge-toast-close:hover {
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
}
@keyframes cge-toast-in {
  from { opacity: 0; transform: translateY(6px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

@media (prefers-reduced-motion: reduce) {
  .cge-toolbar,
  .cge-toolbar[data-visible="true"],
  .cge-toolbar button,
  .cge-toast {
    transition: none !important;
    animation: none !important;
  }
  .cge-toolbar button.is-busy::after {
    animation-duration: 1.6s;
  }
}
`,cu=`<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.7"/><path d="M3.5 10.5h-1a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v1"/></svg>`,lu=`<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.2v7.3"/><path d="m5 6.8 3 3 3-3"/><path d="M2.7 11.1v1.4a1 1 0 0 0 1 1h8.6a1 1 0 0 0 1-1v-1.4"/></svg>`,uu=`
  <div class="cge-focus-box" data-cge-focus-box hidden></div>
  <div class="cge-toolbar" role="toolbar" aria-label="Esporta visualizzazione" aria-hidden="true" aria-busy="false" data-cge-toolbar data-visible="false">
    <button type="button" data-cge-action="copy-png" class="cge-btn-secondary" title="Copia PNG negli appunti">
      <span class="cge-btn-icon">${cu}</span><span class="cge-btn-label">Copia PNG</span>
    </button>
    <button type="button" data-cge-action="download-png" class="cge-btn-secondary" title="Scarica PNG">
      <span class="cge-btn-icon">${lu}</span><span class="cge-btn-label">Scarica PNG</span>
    </button>
    <button type="button" data-cge-action="download-svg" class="cge-btn-secondary" title="Scarica SVG" hidden>
      <span class="cge-btn-icon">${lu}</span><span class="cge-btn-label">Scarica SVG</span>
    </button>
    <span class="cge-limit" data-cge-limit hidden>
      <span class="cge-limit-mark" aria-hidden="true">!</span>
      <span class="cge-limit-text" data-cge-limit-text></span>
    </span>
  </div>
  <div class="cge-manual" data-cge-manual data-mode="element" hidden>
    <div class="cge-pick-box" data-cge-pick-box hidden></div>
    <div class="cge-area-box" data-cge-area-box hidden>
      <span class="cge-area-size" data-cge-area-size></span>
    </div>
    <div class="cge-manual-hud" data-cge-manual-hud role="group" aria-label="Selezione manuale">
      <span class="cge-hud-badge">Selezione manuale</span>
      <span class="cge-hud-help" data-cge-hud-help>Passa il mouse e clicca un elemento da esportare.</span>
      <span class="cge-hud-modes" role="group" aria-label="Modalità di selezione">
        <button type="button" data-cge-mode="element" aria-pressed="true">Elemento</button>
        <button type="button" data-cge-mode="area" aria-pressed="false">Area</button>
      </span>
      <button type="button" class="cge-hud-cancel" data-cge-cancel>Annulla <kbd>Esc</kbd></button>
    </div>
  </div>
  <div class="cge-toasts" data-cge-toasts role="status" aria-live="polite" aria-relevant="additions"></div>
`;function $(e,t,n){e.style.setProperty(t,n,`important`)}var du=class{host;shadow;toolbar;buttons;limitNote;limitText;focusBox;manualLayer;pickBox;areaBox;areaSize;manualHud;hudHelp;hudModeButtons;hudCancel;toastRegion;callbacks;doc;activeRecord=null;activeReason=`hover`;visible=!1;busy=!1;currentSettings;toastTimers=new Map;destroyed=!1;constructor(e,t,n){this.doc=e,this.currentSettings=t,this.callbacks=n;let r=e.getElementById(y);r&&r.remove(),this.host=e.createElement(`div`),this.host.id=y,this.host.setAttribute(`data-cge-root`,`true`),$(this.host,`position`,`fixed`),$(this.host,`top`,`0`),$(this.host,`left`,`0`),$(this.host,`width`,`0`),$(this.host,`height`,`0`),$(this.host,`overflow`,`visible`),$(this.host,`margin`,`0`),$(this.host,`padding`,`0`),$(this.host,`border`,`0`),$(this.host,`background`,`none`),$(this.host,`pointer-events`,`none`),$(this.host,`z-index`,`2147483647`),$(this.host,`display`,`block`),$(this.host,`visibility`,`visible`),$(this.host,`opacity`,`1`),$(this.host,`transform`,`none`),$(this.host,`filter`,`none`),this.shadow=this.host.attachShadow({mode:`open`});let i=e.createElement(`style`);i.textContent=su,this.shadow.appendChild(i);let a=e.createElement(`div`);a.className=`cge-layer`,a.innerHTML=uu,this.shadow.appendChild(a),this.toolbar=this.query(`[data-cge-toolbar]`),this.buttons={"copy-png":this.query(`[data-cge-action="copy-png"]`),"download-png":this.query(`[data-cge-action="download-png"]`),"download-svg":this.query(`[data-cge-action="download-svg"]`)},this.limitNote=this.query(`[data-cge-limit]`),this.limitText=this.query(`[data-cge-limit-text]`),this.focusBox=this.query(`[data-cge-focus-box]`),this.manualLayer=this.query(`[data-cge-manual]`),this.pickBox=this.query(`[data-cge-pick-box]`),this.areaBox=this.query(`[data-cge-area-box]`),this.areaSize=this.query(`[data-cge-area-size]`),this.manualHud=this.query(`[data-cge-manual-hud]`),this.hudHelp=this.query(`[data-cge-hud-help]`),this.hudModeButtons={element:this.query(`[data-cge-mode="element"]`),area:this.query(`[data-cge-mode="area"]`)},this.hudCancel=this.query(`[data-cge-cancel]`),this.toastRegion=this.query(`[data-cge-toasts]`),this.bindEvents(),(e.documentElement??e.body).appendChild(this.host),this.renderToolbar()}query(e){let t=this.shadow.querySelector(e);if(!t)throw Error(`Elemento overlay mancante: ${e}`);return t}bindEvents(){for(let e of Object.keys(this.buttons))this.buttons[e].addEventListener(`click`,t=>{t.preventDefault(),t.stopPropagation(),this.busy||this.callbacks.onAction(e)});for(let e of[`pointerdown`,`mousedown`,`click`,`dblclick`])this.toolbar.addEventListener(e,e=>{e.stopPropagation()});this.toolbar.addEventListener(`keydown`,e=>{e.stopPropagation();let t=this.visibleActionButtons(),n=this.shadow.activeElement,r=t.indexOf(n);if(e.key===`Escape`){e.preventDefault(),this.callbacks.onToolbarDismiss();return}let i=null;e.key===`ArrowRight`||e.key===`ArrowDown`?i=r<0?0:(r+1)%t.length:e.key===`ArrowLeft`||e.key===`ArrowUp`?i=r<=0?t.length-1:r-1:e.key===`Home`?i=0:e.key===`End`&&(i=t.length-1),i!==null&&(e.preventDefault(),t[i]?.focus())}),this.manualHud.addEventListener(`click`,e=>e.stopPropagation()),this.manualHud.addEventListener(`pointerdown`,e=>e.stopPropagation()),this.manualHud.addEventListener(`mousedown`,e=>e.stopPropagation()),this.manualHud.addEventListener(`keydown`,e=>e.stopPropagation()),this.hudModeButtons.element.addEventListener(`click`,e=>{e.preventDefault(),this.callbacks.onManualModeSelect(`element`)}),this.hudModeButtons.area.addEventListener(`click`,e=>{e.preventDefault(),this.callbacks.onManualModeSelect(`area`)}),this.hudCancel.addEventListener(`click`,e=>{e.preventDefault(),this.callbacks.onManualCancel()}),this.toastRegion.addEventListener(`click`,e=>e.stopPropagation()),this.toastRegion.addEventListener(`pointerdown`,e=>e.stopPropagation())}visibleActionButtons(){return Object.keys(this.buttons).map(e=>this.buttons[e]).filter(e=>!e.hidden)}primaryAction(){return this.currentSettings.defaultFormat===`svg`&&this.activeRecord?.vector?`download-svg`:`download-png`}getActiveRecord(){return this.activeRecord}getActiveReason(){return this.activeReason}isToolbarVisible(){return this.visible}isBusy(){return this.busy}isInOverlay(e){return e.composedPath().includes(this.host)}showToolbar(e,t,n){n&&(this.currentSettings=n),this.activeRecord=e,this.activeReason=t,this.busy=!1,this.toolbar.removeAttribute(`data-busy-action`),this.toolbar.setAttribute(`aria-busy`,`false`),this.renderToolbar(),this.visible=!0,this.toolbar.dataset.visible=`true`,this.toolbar.setAttribute(`aria-hidden`,`false`)}hideToolbar(){this.busy||(this.visible=!1,this.activeRecord=null,this.activeReason=`hover`,this.toolbar.dataset.visible=`false`,this.toolbar.setAttribute(`aria-hidden`,`true`),this.hideFocusBox())}hideToolbarForced(){this.busy=!1,this.toolbar.setAttribute(`aria-busy`,`false`),this.visible=!1,this.activeRecord=null,this.activeReason=`hover`,this.toolbar.dataset.visible=`false`,this.toolbar.setAttribute(`aria-hidden`,`true`),this.hideFocusBox()}updateSettings(e){this.currentSettings=e,this.renderToolbar()}renderToolbar(){let e=this.activeRecord;if(!e)return;let t=this.currentSettings.scale,n=e.vector;this.buttons[`download-svg`].hidden=!n;let r=this.primaryAction(),i=n?[`copy-png`,r,r===`download-svg`?`download-png`:`download-svg`]:[`copy-png`,`download-png`];if(Array.from(this.toolbar.querySelectorAll(`button[data-cge-action]`)).map(e=>e.dataset.cgeAction).join(`,`)!==i.join(`,`))for(let e of i)this.toolbar.insertBefore(this.buttons[e],this.limitNote);for(let e of Object.keys(this.buttons)){let t=this.buttons[e],n=e===r;t.classList.toggle(`cge-btn-primary`,n),t.classList.toggle(`cge-btn-secondary`,!n)}this.buttons[`copy-png`].title=`Copia PNG ${t}x negli appunti (immagine)`,this.buttons[`download-png`].title=`Scarica PNG ${t}x`,this.buttons[`download-svg`].title=`Scarica SVG vettoriale (stili incorporati)`,this.toolbar.setAttribute(`aria-label`,`Esporta ${e.label||`visualizzazione`}`);let a=e.limitation===`cross-origin`;this.limitNote.hidden=!a,a?(this.limitText.textContent=`Solo area visibile`,this.limitNote.title=e.limitationDetail??`Iframe cross-origin: è possibile esportare solo l’area visibile tramite cattura schermo.`,this.limitNote.setAttribute(`aria-label`,e.limitationDetail??`Limitazione: iframe cross-origin, solo area visibile.`)):(this.limitNote.removeAttribute(`title`),this.limitNote.removeAttribute(`aria-label`))}positionToolbar(e){if(!this.visible)return;let t=this.doc.defaultView??window,n=t.innerWidth,i=t.innerHeight,a=this.toolbar.offsetWidth,o=this.toolbar.offsetHeight;if(a<=0||o<=0)return;let s=r(e.right,8,Math.max(8,n-8)),c=r(e.top,8,Math.max(8,i-8)),l=r(e.bottom,8,Math.max(8,i-8)),u=Math.max(8,n-a-8),d=Math.max(8,i-o-8),f=r(s-a,8,u),p=c-o-6;if(p<8){let e=l+6;p=e+o<=i-8?e:r(c+6,8,d)}p=r(p,8,d),this.toolbar.style.left=`${Math.round(f)}px`,this.toolbar.style.top=`${Math.round(p)}px`}setBusy(e,t){this.busy=e,this.toolbar.setAttribute(`aria-busy`,e?`true`:`false`),e&&t?this.toolbar.dataset.busyAction=t:delete this.toolbar.dataset.busyAction;for(let n of Object.keys(this.buttons)){let r=this.buttons[n];r.classList.toggle(`is-busy`,e&&n===t),e?r.setAttribute(`aria-disabled`,`true`):r.removeAttribute(`aria-disabled`)}}focusDefaultAction(){let e=this.buttons[this.primaryAction()];e&&!e.hidden?e.focus():this.visibleActionButtons()[0]?.focus()}focusFirstAction(){this.visibleActionButtons()[0]?.focus()}showFocusBox(e){!e||e.width<=0||e.height<=0?this.hideFocusBox():(this.focusBox.hidden=!1,this.focusBox.style.left=`${Math.round(e.left)}px`,this.focusBox.style.top=`${Math.round(e.top)}px`,this.focusBox.style.width=`${Math.round(e.width)}px`,this.focusBox.style.height=`${Math.round(e.height)}px`)}hideFocusBox(){this.focusBox.hidden=!0}setHiddenForCapture(e){$(this.host,`display`,e?`none`:`block`),$(this.host,`visibility`,e?`hidden`:`visible`),$(this.host,`pointer-events`,`none`)}showManualLayer(e){this.manualLayer.hidden=!1,this.setManualMode(e)}hideManualLayer(){this.manualLayer.hidden=!0,this.pickBox.hidden=!0,this.areaBox.hidden=!0,this.manualLayer.dataset.mode=`element`}setManualMode(e){this.manualLayer.dataset.mode=e,this.hudModeButtons.element.setAttribute(`aria-pressed`,e===`element`?`true`:`false`),this.hudModeButtons.area.setAttribute(`aria-pressed`,e===`area`?`true`:`false`),this.hudHelp.textContent=e===`area`?`Trascina per selezionare un’area rettangolare da esportare.`:`Passa il mouse e clicca un elemento da esportare.`,this.pickBox.hidden=!0,this.areaBox.hidden=!0}setPickBox(e){!e||e.width<=0||e.height<=0?this.pickBox.hidden=!0:(this.pickBox.hidden=!1,this.pickBox.style.left=`${e.left}px`,this.pickBox.style.top=`${e.top}px`,this.pickBox.style.width=`${e.width}px`,this.pickBox.style.height=`${e.height}px`)}setAreaBox(e){!e||e.width<=0||e.height<=0?this.areaBox.hidden=!0:(this.areaBox.hidden=!1,this.areaBox.style.left=`${e.left}px`,this.areaBox.style.top=`${e.top}px`,this.areaBox.style.width=`${e.width}px`,this.areaBox.style.height=`${e.height}px`,this.areaSize.textContent=`${Math.round(e.width)} × ${Math.round(e.height)} px`)}toast(e,t=`info`,n){if(this.destroyed)return;let r=this.doc.createElement(`div`);r.className=`cge-toast cge-toast--${t}`,r.dataset.cgeToast=t;let i=this.doc.createElement(`span`);i.className=`cge-toast-text`,i.textContent=e;let a=this.doc.createElement(`button`);for(a.type=`button`,a.className=`cge-toast-close`,a.setAttribute(`aria-label`,`Chiudi notifica`),a.textContent=`×`,a.addEventListener(`click`,e=>{e.preventDefault(),e.stopPropagation(),this.removeToast(r)}),r.append(i,a),this.toastRegion.appendChild(r);this.toastRegion.children.length>3;){let e=this.toastRegion.firstElementChild;if(!e)break;this.removeToast(e)}let o=n??(t===`error`?8e3:4500),s=window.setTimeout(()=>this.removeToast(r),o);this.toastTimers.set(r,s)}removeToast(e){let t=this.toastTimers.get(e);t!==void 0&&window.clearTimeout(t),this.toastTimers.delete(e),e.remove()}destroy(){this.destroyed=!0;for(let e of this.toastTimers.values())window.clearTimeout(e);this.toastTimers.clear(),this.host.remove()}},ed=[`class`,`style`,`hidden`,`aria-hidden`,`width`,`height`,`src`,`srcset`,`href`,`xlink:href`,`viewBox`,`title`,`role`,`id`,`open`,`data-chart`,`data-cge-chart`,`data-testid`],td=900,nd=160,rd=700,id=class{overlay;manual;settings;autoRecords=new Map;manualRecord=null;keyCounter=0;hoveredRecord=null;keyboardRecord=null;toolbarPointerInside=!1;toolbarFocusInside=!1;hideTimer=null;scanTimer=null;scanMaxTimer=null;positionRaf=null;heartbeatTimer=null;observers=new Map;observedRoots=new WeakSet;suppressedFocus=new WeakSet;lastUrl=location.href;destroyed=!1;constructor(e){this.settings=e,this.overlay=new du(document,e,{onAction:e=>{this.handleAction(e)},onManualModeSelect:e=>this.manual.setMode(e),onManualCancel:()=>this.cancelManualSelection(),onToolbarDismiss:()=>this.handleToolbarDismiss()}),this.manual=new ou(this.overlay,{onPick:e=>{this.manual.stop(),this.createManualRecordFromPick(e)},onPickArea:e=>{this.manual.stop(),this.createManualAreaRecord(e)},onCancel:()=>this.cancelManualSelection()}),this.bindOverlayEvents(),this.bindPageEvents(),this.bindExtensionEvents()}start(){this.lastUrl=location.href,this.observeRoot(document.documentElement),this.observeShadowRootsDeep(),this.heartbeatTimer=window.setInterval(()=>this.heartbeat(),td),this.settings.autoDetect&&this.runScan()}destroy(){this.destroyed=!0,this.cancelHideTimer(),this.cancelScheduledScan(),this.stopPositionLoop(),this.heartbeatTimer!==null&&window.clearInterval(this.heartbeatTimer),this.heartbeatTimer=null;for(let e of this.observers.values())e.disconnect();this.observers.clear(),this.manual.stop();for(let e of this.autoRecords.values())this.cleanupRecordDom(e);this.autoRecords.clear(),this.overlay.destroy()}bindExtensionEvents(){chrome.storage.onChanged.addListener(this.onStorageChanged),chrome.runtime.onMessage.addListener(this.onRuntimeMessage)}onStorageChanged=(e,t)=>{if(this.destroyed||t!==`local`)return;let n={...this.settings};for(let[t,r]of Object.entries(e))n[t]=r.newValue;this.applySettings(ot(n))};onRuntimeMessage=(e,t,n)=>this.destroyed||t.id!==chrome.runtime.id||!ct(e)?!1:e.type===`CGE_PING`?(n({ok:!0,version:lt}),!1):(e.type===`CGE_START_MANUAL`&&(this.startManualSelection(),n({ok:!0,version:lt})),!1);applySettings(e){let t=this.settings;this.settings=e,this.overlay.updateSettings(e),t.autoDetect!==e.autoDetect&&(e.autoDetect?(this.observeShadowRootsDeep(),this.runScan()):this.disableAutoDetection())}disableAutoDetection(){this.cancelScheduledScan();for(let e of[...this.autoRecords.values()])this.cleanupRecordDom(e),this.hoveredRecord===e&&(this.hoveredRecord=null),this.keyboardRecord===e&&(this.keyboardRecord=null);this.autoRecords.clear();let e=this.overlay.getActiveRecord();e&&e.source===`auto`&&!this.overlay.isBusy()&&this.hideActiveToolbar(!0)}observeRoot(e){if(!e||this.observedRoots.has(e))return!1;this.observedRoots.add(e);try{let t=new MutationObserver(this.onMutation);return t.observe(e,{subtree:!0,childList:!0,characterData:!0,attributes:!0,attributeFilter:ed}),this.observers.set(e,t),!0}catch{return!1}}observeShadowRootsDeep(){let e=0;for(let t of ee(document))t.host.id!==`cge-root`&&this.observeRoot(t)&&(e+=1);return e}onMutation=()=>{this.destroyed||(this.settings.autoDetect&&this.scheduleScan(),this.manual.isActive()&&this.manual.refreshFrames())};scheduleScan(e=nd,t=rd){!this.destroyed&&this.settings.autoDetect&&(e<=0?(this.cancelScheduledScan(),this.runScan()):(this.scanTimer!==null&&window.clearTimeout(this.scanTimer),this.scanTimer=window.setTimeout(()=>{this.scanTimer=null,this.scanMaxTimer!==null&&(window.clearTimeout(this.scanMaxTimer),this.scanMaxTimer=null),this.runScan()},e),this.scanMaxTimer===null&&(this.scanMaxTimer=window.setTimeout(()=>{this.scanMaxTimer=null,this.scanTimer!==null&&(window.clearTimeout(this.scanTimer),this.scanTimer=null),this.runScan()},t))))}cancelScheduledScan(){this.scanTimer!==null&&window.clearTimeout(this.scanTimer),this.scanMaxTimer!==null&&window.clearTimeout(this.scanMaxTimer),this.scanTimer=null,this.scanMaxTimer=null}heartbeat(){if(this.destroyed)return;location.href!==this.lastUrl&&this.handleUrlChange();let e=document.documentElement;e&&!this.observedRoots.has(e)&&(this.observeRoot(e),this.scheduleScan()),this.settings.autoDetect&&this.observeShadowRootsDeep()>0&&this.scheduleScan(60),this.manual.isActive()&&this.manual.refreshFrames()}handleUrlChange(){this.lastUrl=location.href,this.manual.isActive()&&this.cancelManualSelection(),this.manualRecord&&this.dismissManualRecord(),this.overlay.isBusy()||this.hideActiveToolbar(!0),this.hoveredRecord=null,this.keyboardRecord=null,this.settings.autoDetect&&(this.cancelScheduledScan(),this.runScan())}runScan(){if(this.destroyed||!this.settings.autoDetect)return;document.documentElement&&this.observeRoot(document.documentElement),this.observeShadowRootsDeep();let e;try{e=rr(document)}catch(e){console.warn(`[ChatGPT Graph Exporter] Rilevamento non riuscito:`,e);return}let t=new Map;for(let n of e)t.has(n.element)||t.set(n.element,n);for(let[e,n]of[...this.autoRecords])t.has(e)||(this.autoRecords.delete(e),this.removeAutoRecord(n));for(let[e,n]of t){let t=this.autoRecords.get(e);if(t){let r=!1;t.kind!==n.kind&&(t.kind=n.kind,r=!0),t.vector!==n.vector&&(t.vector=n.vector,r=!0),t.label!==n.label&&(t.label=n.label,r=!0),t.variant!==n.variant&&(t.variant=n.variant,r=!0),(t.limitation!==n.limitation||t.limitationDetail!==n.limitationDetail)&&(t.limitation=n.limitation,t.limitationDetail=n.limitationDetail,r=!0),r&&(e.setAttribute(`data-cge-candidate`,t.kind),this.overlay.getActiveRecord()===t&&(this.overlay.updateSettings(this.settings),this.syncToolbarPosition()));continue}let r={key:`cge-${++this.keyCounter}`,element:e,document:e.ownerDocument,kind:n.kind,vector:n.vector,label:n.label,source:`auto`,pinned:!1};n.variant&&(r.variant=n.variant),n.limitation&&(r.limitation=n.limitation),n.limitationDetail&&(r.limitationDetail=n.limitationDetail),this.autoRecords.set(e,r),this.addFocusAffordance(e,r),this.bindCandidate(r)}}addFocusAffordance(e,t){try{e.hasAttribute(`tabindex`)||(e.setAttribute(`tabindex`,`0`),t.addedTabindex=!0),e.setAttribute(`data-cge-candidate`,t.kind)}catch{}}cleanupRecordDom(e){let t=e.element;if(t)try{e.addedTabindex&&=(t.removeAttribute(`tabindex`),!1),t.removeAttribute(`data-cge-candidate`)}catch{}}removeAutoRecord(e){e.abort?.abort(),e.abort=void 0,this.cleanupRecordDom(e),this.hoveredRecord===e&&(this.hoveredRecord=null),this.keyboardRecord===e&&(this.keyboardRecord=null),this.overlay.getActiveRecord()===e&&!this.overlay.isBusy()&&this.hideActiveToolbar(!0)}bindCandidate(e){let t=e.element;if(!t)return;let n=new AbortController;e.abort=n;let r={signal:n.signal};t.addEventListener(`pointerenter`,t=>{t.pointerType!==`touch`&&this.handleCandidateEnter(e)},r),t.addEventListener(`pointerleave`,()=>this.handleCandidateLeave(e),r),t.addEventListener(`focusin`,n=>{n.target===t&&this.handleCandidateFocus(e)},r),t.addEventListener(`focusout`,n=>{n.target===t&&this.handleCandidateBlur(e,n)},r),t.addEventListener(`keydown`,t=>this.handleCandidateKeydown(e,t),r)}isRecordUsable(e){return e.areaRect?!0:!!e.element&&e.element.isConnected}handleCandidateEnter(e){this.manual.isActive()||this.manualRecord||this.toolbarFocusInside||this.isRecordUsable(e)&&(this.cancelHideTimer(),this.hoveredRecord=e,this.showRecord(e,`hover`))}handleCandidateLeave(e){this.hoveredRecord===e&&(this.hoveredRecord=null),this.manual.isActive()||this.manualRecord||this.toolbarFocusInside||this.scheduleHideIfNotInteracted()}handleCandidateFocus(e){if(this.manual.isActive()||this.manualRecord)return;let t=e.element;t&&(this.suppressedFocus.has(t)?this.suppressedFocus.delete(t):this.isRecordUsable(e)&&(this.cancelHideTimer(),this.keyboardRecord=e,this.showRecord(e,`keyboard`)))}handleCandidateBlur(e,t){this.keyboardRecord===e&&(this.keyboardRecord=null);let n=t.relatedTarget;n&&this.overlay.host.contains(n)||this.manualRecord||this.scheduleHideIfNotInteracted()}handleCandidateKeydown(e,t){t.target===e.element&&(this.manual.isActive()||this.manualRecord||t.altKey||t.ctrlKey||t.metaKey||(t.key===`Tab`&&!t.shiftKey?(t.preventDefault(),t.stopPropagation(),this.showRecord(e,`keyboard`),this.overlay.focusFirstAction()):(t.key===`Enter`||t.key===` `)&&(t.preventDefault(),t.stopPropagation(),this.showRecord(e,`keyboard`),this.overlay.focusDefaultAction())))}showRecord(e,t){if(!this.isRecordUsable(e))return;let n=this.getRecordVisibleRect(e);n&&(this.overlay.showToolbar(e,t,this.settings),this.overlay.positionToolbar(n),t!==`hover`||e.pinned?this.overlay.showFocusBox(n):this.overlay.hideFocusBox(),this.startPositionLoop())}getRecordVisibleRect(e){if(e.areaRect){let t=window.innerWidth,n=window.innerHeight;return F(e.areaRect,a(0,0,t,n))}return!e.element||!e.element.isConnected?null:ne(e.element)}syncToolbarPosition(){let e=this.overlay.getActiveRecord();if(!e||!this.overlay.isToolbarVisible())return;let t=this.getRecordVisibleRect(e);t&&(this.overlay.positionToolbar(t),this.overlay.getActiveReason()!==`hover`||e.pinned?this.overlay.showFocusBox(t):this.overlay.hideFocusBox())}startPositionLoop(){this.positionRaf===null&&(this.positionRaf=requestAnimationFrame(this.positionLoop))}stopPositionLoop(){this.positionRaf!==null&&cancelAnimationFrame(this.positionRaf),this.positionRaf=null}positionLoop=()=>{if(this.positionRaf=null,this.destroyed)return;let e=this.overlay.getActiveRecord();if(!e||!this.overlay.isToolbarVisible())return;let t=this.getRecordVisibleRect(e);if(t)this.overlay.positionToolbar(t),this.overlay.getActiveReason()!==`hover`||e.pinned?this.overlay.showFocusBox(t):this.overlay.hideFocusBox();else if(!this.overlay.isBusy()){if(e===this.manualRecord){this.dismissManualRecord();return}this.hideActiveToolbar(!0);return}this.positionRaf=requestAnimationFrame(this.positionLoop)};scheduleHideIfNotInteracted(e=180){this.cancelHideTimer(),this.hideTimer=window.setTimeout(()=>{this.hideTimer=null,this.evaluateHide()},e)}cancelHideTimer(){this.hideTimer!==null&&window.clearTimeout(this.hideTimer),this.hideTimer=null}evaluateHide(){if(this.destroyed||this.manual.isActive()||this.manualRecord)return;if(this.overlay.isBusy()){this.scheduleHideIfNotInteracted(250);return}if(this.toolbarPointerInside||this.toolbarFocusInside)return;let e=this.hoveredRecord;if(e&&this.isRecordUsable(e)){this.overlay.getActiveRecord()!==e&&this.showRecord(e,`hover`);return}let t=this.keyboardRecord;if(t&&this.isRecordUsable(t)){let e=this.deepActiveElement(),n=e?this.overlay.toolbar.contains(e):!1;if(e===t.element||n){this.overlay.getActiveRecord()!==t&&this.showRecord(t,`keyboard`);return}this.keyboardRecord=null}this.hideActiveToolbar(!0)}hideActiveToolbar(e=!1){if(!e&&this.overlay.isBusy())return;let t=this.overlay.shadow.activeElement;if(t&&this.overlay.toolbar.contains(t))try{t.blur()}catch{}this.overlay.hideToolbarForced(),this.stopPositionLoop(),this.hoveredRecord=null,this.keyboardRecord=null,this.toolbarPointerInside=!1,this.toolbarFocusInside=!1,this.cancelHideTimer()}deepActiveElement(){let e=document.activeElement,t=0;for(;e&&t<20;){t+=1;let n=e.shadowRoot?.activeElement??null;if(!n)break;e=n}return e}bindOverlayEvents(){this.overlay.toolbar.addEventListener(`pointerenter`,()=>{this.toolbarPointerInside=!0,this.cancelHideTimer()}),this.overlay.toolbar.addEventListener(`pointerleave`,()=>{this.toolbarPointerInside=!1,this.scheduleHideIfNotInteracted()}),this.overlay.toolbar.addEventListener(`focusin`,()=>{this.toolbarFocusInside=!0,this.cancelHideTimer()}),this.overlay.toolbar.addEventListener(`focusout`,()=>{window.setTimeout(()=>{if(this.destroyed)return;let e=this.overlay.shadow.activeElement;this.toolbarFocusInside=!!e&&this.overlay.toolbar.contains(e),this.toolbarFocusInside||this.scheduleHideIfNotInteracted()},0)})}bindPageEvents(){window.addEventListener(`keydown`,this.onGlobalKeydown,!0),document.addEventListener(`pointerdown`,this.onGlobalPointerDown,!0),window.addEventListener(`scroll`,this.onViewportScroll,!0),window.addEventListener(`resize`,this.onViewportResize,{passive:!0}),window.addEventListener(`popstate`,this.onHistoryChange),window.addEventListener(`hashchange`,this.onHistoryChange)}onHistoryChange=()=>{this.destroyed||this.handleUrlChange()};onGlobalKeydown=e=>{e.key===`Escape`&&(this.manual.isActive()||this.overlay.isBusy()||(this.manualRecord?(e.preventDefault(),e.stopPropagation(),this.dismissManualRecord()):this.overlay.isToolbarVisible()&&this.overlay.getActiveRecord()&&(e.preventDefault(),e.stopPropagation(),this.handleToolbarDismiss())))};onGlobalPointerDown=e=>{this.manualRecord&&!this.manual.isActive()&&(this.overlay.isInOverlay(e)||this.dismissManualRecord())};onViewportScroll=()=>{this.manualRecord?.areaRect&&(this.overlay.toast(`Selezione area annullata dopo lo scorrimento della pagina.`,`info`),this.dismissManualRecord())};onViewportResize=()=>{this.manualRecord?.areaRect&&(this.overlay.toast(`Selezione area annullata dopo il ridimensionamento della finestra.`,`info`),this.dismissManualRecord())};startManualSelection(){this.destroyed||(this.overlay.isBusy()?this.overlay.toast(`Attendi il completamento dell’esportazione in corso.`,`info`):(this.cancelHideTimer(),this.manualRecord&&this.dismissManualRecord(),this.hideActiveToolbar(!0),this.hoveredRecord=null,this.keyboardRecord=null,this.manual.start(`element`)))}cancelManualSelection(){this.manual.isActive()&&this.manual.stop()}manualLabel(e){let t=e.element,n=t.getAttribute(`aria-label`)?.trim();if(n)return n;let r=t.localName.toLowerCase();if(r===`img`){let e=t.getAttribute(`alt`)?.trim();if(e)return e}if(r===`iframe`){let e=t.getAttribute(`title`)?.trim();if(e)return e}if(e.kind===`svg`){for(let e of Array.from(t.children))if(e.localName.toLowerCase()===`title`){let t=e.textContent?.trim();if(t)return t}return`Grafico SVG`}return e.kind===`canvas`?`Grafico Canvas`:e.kind===`image`?`Immagine`:e.kind===`iframe`?`Visualizzazione in iframe`:`Elemento selezionato`}createManualRecordFromPick(e){let t={key:`cge-manual-${++this.keyCounter}`,element:e.element,document:e.element.ownerDocument,kind:e.kind,vector:e.vector,label:this.manualLabel(e),source:`manual`,pinned:!0};e.limitation&&(t.limitation=e.limitation),e.limitationDetail&&(t.limitationDetail=e.limitationDetail),this.activateManualRecord(t)}createManualAreaRecord(e){let t={key:`cge-manual-${++this.keyCounter}`,element:null,document,kind:`area`,vector:!1,label:`Area selezionata`,source:`manual`,pinned:!0,limitation:`capture-only`,areaRect:{...e}};this.activateManualRecord(t)}activateManualRecord(e){this.manualRecord=e,this.cancelHideTimer();let t=this.getRecordVisibleRect(e);t?(this.overlay.showToolbar(e,`manual`,this.settings),this.overlay.positionToolbar(t),this.overlay.showFocusBox(t),this.startPositionLoop()):(this.manualRecord=null,this.overlay.toast(`Errore: l’elemento selezionato non è più visibile nella pagina.`,`error`))}dismissManualRecord(){let e=this.manualRecord;e&&(this.manualRecord=null,this.overlay.getActiveRecord()===e&&this.hideActiveToolbar(!0))}handleToolbarDismiss(){if(this.overlay.isBusy())return;if(this.manualRecord){this.dismissManualRecord();return}let e=this.overlay.getActiveRecord(),t=this.overlay.getActiveReason(),n=this.toolbarFocusInside||t===`keyboard`;this.hideActiveToolbar(!0);let r=e?.element;if(n&&r&&r.isConnected&&this.deepActiveElement()!==r){this.suppressedFocus.add(r);try{r.focus({preventScroll:!0})}catch{this.suppressedFocus.delete(r)}}}async handleAction(e){let t=this.overlay.getActiveRecord();if(t&&!this.overlay.isBusy()&&(e!==`download-svg`||t.vector)){this.cancelHideTimer(),this.overlay.setBusy(!0,e);try{let n=await ll(t,e,this.settings,this.overlay,new Date);this.announceSuccess(n,e),n.notice&&this.overlay.toast(n.notice,`info`,7e3)}catch(e){let t=e instanceof G?e.message:K(e,`Esportazione non riuscita.`);this.overlay.toast(`Errore: ${t}`,`error`),e instanceof G||console.warn(`[ChatGPT Graph Exporter] Export non riuscito:`,e)}finally{this.overlay.setHiddenForCapture(!1),this.overlay.setBusy(!1);let e=this.overlay.getActiveRecord();e?e.source===`auto`&&!this.settings.autoDetect?this.hideActiveToolbar(!0):this.isRecordUsable(e)?this.syncToolbarPosition():(this.manualRecord===e&&(this.manualRecord=null),this.hideActiveToolbar(!0)):this.stopPositionLoop(),this.scheduleHideIfNotInteracted(240)}}}announceSuccess(e,t){t===`copy-png`?this.overlay.toast(`PNG copiato negli appunti (${this.settings.scale}x, ${e.width}×${e.height} px).`,`success`):e.format===`svg`?this.overlay.toast(`SVG scaricato: ${e.filename} (${Math.round(e.width)}×${Math.round(e.height)} px CSS).`,`success`):this.overlay.toast(`PNG scaricato: ${e.filename} (${e.width}×${e.height} px, ${this.settings.scale}x).`,`success`)}};return typeof chrome<`u`&&chrome.runtime?.id&&async function(){let e=globalThis;if(e.__cgeController)return;document.getElementById(`cge-root`)&&document.getElementById(`cge-root`)?.remove();let t=new id(await st());e.__cgeController=t,t.start()}(),e.GraphExporterController=id,e})({});