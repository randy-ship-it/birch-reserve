/* The Rosedale Survey. Answers and identity are kept apart by design. */
(function(){
'use strict';
var SURVEY_ID='rosedale-01', VERSION=2, KEY='birch_survey_v2b_'+SURVEY_ID, HEALTH=1, HOT=3, MIN_Q=10, MIN_SPLIT=25;
var SHARE_URL='https://birchreserve.net/thebirch/rosedale/survey';
var SHARE_TITLE='The Rosedale Survey | The Birch, Rosedale';
var SHARE_TEXT='I just answered The Rosedale Survey. Your turn.';
var SPONSOR_URL='https://calmjoints.org/?utm_source=thebirch&utm_medium=survey&utm_campaign=rosedale-01';
var SPONSOR_LOGO='/editions/rosedale/01/assets/img/calm-joints-wordmark.png';
var EVENT_URL='/editions/rosedale/01/event';
var API=typeof window.BIRCH_SURVEY_API==='string'&&window.BIRCH_SURVEY_API?window.BIRCH_SURVEY_API.replace(/\/+$/,''):null;
var calm=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;

/* privacy-first cookieless web analytics (zero cookies, zero PII, respects DNT/GPC) */
function dntOn(){
  try{return navigator.globalPrivacyControl===true||navigator.doNotTrack==='1'||window.doNotTrack==='1'||navigator.msDoNotTrack==='1'}catch(e){return false}
}
var REF_SOURCE=(function(){
  try{
    var p=new URLSearchParams(location.search||'');
    var clean=function(v){return String(v||'').trim().toLowerCase().replace(/[^a-z0-9_-]/g,'').slice(0,48)};
    var us=clean(p.get('utm_source')), qr=clean(p.get('qr')||p.get('code')), rf=clean(p.get('ref'));
    if(us)return 'utm:'+us;
    if(qr)return 'qr:'+qr;
    if(rf)return 'ref:'+rf;
  }catch(e){}
  return null;
})();
var IS_QA=(function(){
  try{var p=new URLSearchParams(location.search||'');return p.get('qa')==='1'||p.get('ref')==='qa'}catch(e){return false}
})();
function trackEvent(name,extra){
  if(dntOn())return;
  try{
    var body={event_name:name,page_slug:'survey'};
    if(REF_SOURCE)body.ref_source=REF_SOURCE;
    if(IS_QA)body.is_test=true;
    if(extra){for(var k in extra){if(extra[k]!==undefined&&extra[k]!==null)body[k]=extra[k]}}
    var json=JSON.stringify(body);
    if(typeof navigator.sendBeacon==='function'){
      var sent=navigator.sendBeacon(EVENT_URL,new Blob([json],{type:'application/json'}));
      if(sent)return;
    }
    if(typeof fetch==='function'){
      fetch(EVENT_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:json,keepalive:true,credentials:'same-origin',referrerPolicy:'no-referrer'}).catch(function(){});
    }
  }catch(e){}
}
var trackedStart=false, trackedChapters={}, trackedSkips={};
function trackStartOnce(){if(trackedStart)return;trackedStart=true;trackEvent('survey_start')}
function trackChapterOnce(idx){var num=idx+1;if(trackedChapters[num])return;trackedChapters[num]=true;trackEvent('chapter_view',{chapter:num})}
function trackQuestionSkip(q){if(!q||!q.id||trackedSkips[q.id]||answered(q))return;trackedSkips[q.id]=true;trackEvent('question_skip',{question_id:q.id,chapter_num:q.c+1})}
function trackChapterSkips(chIdx){Q.forEach(function(q){if(q.c===chIdx)trackQuestionSkip(q)})}

var CH=[
{"id":"money","n":"01","t":["Money &","Quiet Flex"],"s":"Money","tease":"The numbers everyone guesses over a second glass.","img":"objects","pos":"50% 50%"},
{"id":"health","n":"02","t":["Exercise &","Health"],"s":"Health","tease":"Sweat, training habits, and what you actually show up for.","img":"pilates","pos":"50% 40%"},
{"id":"hedge","n":"03","t":["Toronto &","the Hedge"],"s":"Toronto","tease":"Weeknight bottles, the driveway, and what keeps people up at night about the city.","img":"home","pos":"40% 50%"},
{"id":"intimacy","n":"04","t":["Partner & Couples","Intimacy"],"s":"Intimacy","tease":"Strictly 18+. Five candid questions, paired with published sexologists.","img":"couple","pos":"35% 50%"},
{"id":"off-the-record","n":"05","t":["Off","the Record"],"s":"Off the Record","tease":"One unsigned line. Never posted online.","img":"still","pos":"50% 60%"},
{"id":"who-you-are","n":"06","t":["You",""],"s":"You","tease":"Three quick demographic taps at the finish so M4W, M4T, women vs men, and age splits stay sharp.","img":"cover","pos":"50% 25%"}
];

/* Verified independent published voices & research for Chapter 04 (none wrote for or endorsed The Birch, Rosedale). */
var EXPERTS={
  gate:{
    accent:'bl',
    kicker:'Independent published voice · Chapter 04 framing',
    quote:'Can you reconcile the domestic and the erotic in one relationship?',
    who:'Esther Perel',
    role:'Psychotherapist, author of Mating in Captivity',
    links:[
      {label:'NPR transcript',href:'https://www.npr.org/transcripts/301825600',key:'perel_npr'},
      {label:'TED Talk',href:'https://www.ted.com/talks/esther_perel_the_secret_to_desire_in_a_long_term_relationship',key:'perel_ted'}
    ]
  },
  q17:{
    accent:'em',
    kicker:'Published clinical perspective · Desire in your 40s and beyond',
    quote:"Because I work primarily with couples in their 40s, the most common complaint is that they have stopped having sex or they're not having enough... It's evenly split. Men lose interest in sex, too.",
    who:"Dr. Jessica O'Reilly",
    role:'Toronto sexologist, @SexwithDrJess',
    links:[
      {label:'Global News interview',href:'https://globalnews.ca/news/3194081/sex-expert-dr-jess-guest-hosts-global-news-morning-dishes-out-words-of-wisdom/',key:'oreilly_global_40s'},
      {label:'sexwithdrjess.com',href:'https://www.sexwithdrjess.com/',key:'oreilly_site'}
    ],
    sub:{
      stat:'Research benchmark: In the 2021 National Survey of Sexual Wellbeing (3,878 adults), 72% of men and 47% of women wanted more partnered sex, while 45% of women vs. 27% of men felt current frequency was about right (Dr. Justin Lehmiller, Kinsey Institute).',
      links:[
        {label:'Psychology Today summary',href:'https://www.psychologytoday.com/ca/blog/all-about-sex/202504/most-americans-wish-they-had-more-sex',key:'lehmiller_wellbeing'}
      ]
    }
  },
  q18:{
    accent:'bl',
    kicker:'Published clinical perspective · Long-term desire',
    quote:'Desire needs space.',
    who:'Esther Perel',
    role:'Psychotherapist, author of Mating in Captivity',
    links:[
      {label:'Watch on YouTube',href:'https://www.youtube.com/watch?v=sa0RUmGTCYY',key:'perel_youtube'},
      {label:'TED Talk page',href:'https://www.ted.com/talks/esther_perel_the_secret_to_desire_in_a_long_term_relationship',key:'perel_ted'}
    ]
  },
  q19:{
    accent:'em',
    kicker:'Published Canadian research · Responsive desire',
    quote:"In reality, it's perfectly normal to start a sexual encounter with no desire at all. Desire can emerge after or in response to arousal, rather than being there at the outset.",
    who:'Dr. Lori Brotto',
    role:"Canada Research Chair in Women's Sexual Health, UBC",
    links:[
      {label:'UBC News',href:'https://news.ubc.ca/2022/10/ubc-professors-new-workbook-offers-tools-for-a-better-sex-life/',key:'brotto_ubc'},
      {label:'CBC News feature',href:'https://www.cbc.ca/news/canada/british-columbia/better-sex-through-mindfulness-workbook-1.6656893',key:'brotto_cbc'}
    ]
  },
  q20:{
    accent:'em',
    kicker:'Published research · Fantasy & anticipation',
    stat:'Survey of 4,175 adults found 97% have sexual fantasies; 86% of those who acted on one said it met or exceeded expectations, and 91% reported a neutral or positive impact on their relationship.',
    who:'Dr. Justin Lehmiller',
    role:'Kinsey Institute researcher, author of Tell Me What You Want',
    links:[
      {label:'Psychology Today research',href:'https://www.psychologytoday.com/us/blog/standard-deviations/201807/fantasy-island-research-probes-the-science-sexual-desire',key:'lehmiller_fantasy'}
    ],
    sub:{
      quote:'Building anticipation is the key to pleasure. This has to do with this dopamine release.',
      by:"Dr. Jessica O'Reilly",
      links:[
        {label:'Global News on anticipation',href:'https://globalnews.ca/news/7693635/reignite-sex-life-relationships/',key:'oreilly_global_anticipation'}
      ]
    }
  },
  q21:{
    accent:'bl',
    kicker:'Published Toronto clinical perspective · Intentional intimacy',
    stat:'Explains responsive desire and notes that desire often arises in response to context and intentional intimacy rather than arriving out of the blue like in the movies.',
    who:'Dr. Morag Yule, PhD, C.Psych.',
    role:'Toronto, Ontario Sex Therapy; Past President, SSTAR',
    links:[
      {label:'Ontario Sex Therapy',href:'https://www.ontariosextherapy.ca/morag-yule',key:'yule_profile'},
      {label:'Talk on YouTube',href:'https://www.youtube.com/watch?v=y2gR-awQmYU',key:'yule_youtube'}
    ]
  }
};

/* o: options, m: pick up to m, w: write-in length (IDs & option keys stay 100% v2 compatible) */
var Q=[
{"id":"q4","c":0,"q":"Honest annual spend on renovations, landscaping and trades?","a":"Yes, the heated walkway and second stone wall count.","o":[["under_25k","Under $25k"],["25k_75k","$25k to $75k"],["75k_200k","$75k to $200k"],["200k_plus","$200k+"],["no_comment","No comment"]]},
{"id":"q5","c":0,"q":"Did you pay over asking, or move quietly off-market, for a street you refused to lose?","a":"Your broker will never see this.","o":[["yes_no_regrets","Yes, no regrets"],["yes_check_comps","Yes, and I still check comps"],["almost","Almost"],["no_timed_well","No, I timed it well"]]},
{"id":"q7","c":1,"q":"Days a week you genuinely break a sweat?","a":"Hauling Summerhill Market bags up the steps does not count.","o":[["0_1","0 to 1"],["2_3","2 to 3"],["4_5","4 to 5"],["6_7","6 to 7"]]},
{"id":"q8","c":1,"m":2,"q":"Your actual training mix right now?","a":"What you show up for, not the membership you keep meaning to pause.","o":[["strength","Strength"],["pilates_yoga","Pilates or yoga"],["run_cycle_ravine","Running or cycling the ravine"],["racquets_golf_ski","Racquets, golf or skiing"],["dog_walks","Long dog walks"]]},
{"id":"q13","c":2,"q":"Honest weeknight bottle floor at home?","a":"Tuesday night for the two of you, not the bottle you bring out for guests.","o":[["under_25","Under $25"],["25_45","$25 to $45"],["45_90","$45 to $90"],["90_plus","$90+"],["na_af","Alcohol-free these days"]]},
{"id":"q16","c":2,"q":"Would you trade the driveway for a great Yonge Street mid-rise?","a":"Keep your voice down. The snowblower can hear you.","o":[["eyeing_one","Already eyeing one"],["empty_nest","The day the nest empties"],["never_ravine","Never. The ravine wins"],["proper_terrace","Only with a proper terrace"]]},
{"id":"q23","c":2,"q":"What keeps you up at night about Toronto right now?","a":"The honest version you share with a neighbour, not the polite one for a dinner party.","o":[["auto_theft_crime","Auto theft and local safety"],["growth_immigration","Immigration and the pace of growth"],["taxes_services","City taxes and municipal services"],["traffic_transit","Traffic and transit gridlock"],["schools_family","Schools and long-term family trajectory"],["leaving_five_years","Whether to leave the city within five years"]]},
{"id":"q17","c":3,"q":"Honest intimacy frequency right now?","a":"Not the dinner-party number. Just the real one.","o":[["under_monthly","Less than once a month"],["1_2_month","Once or twice a month"],["weekly","About once a week"],["2_3_week","2 to 3 times a week"],["4_plus_week","4 or more times a week"],["prefer_not","Prefer not to say"]]},
{"id":"q18","c":3,"q":"What cools the room faster than anything in your house?","a":"Long-term couples rarely lack affection. They lack margin.","o":[["exhaustion_phones","Exhaustion, then phones"],["house_logistics","House logistics"],["invisible_work","Who does the invisible work"],["same_routine","The same routine"],["alcohol_screens","One more glass, one more episode"],["all_good","Nothing. We are all good"]]},
{"id":"q19","c":3,"q":"Who usually makes the first move?","a":"Desire does not always arrive first. Sometimes it shows up after you start.","o":[["mostly_me","Mostly me"],["mostly_partner","Mostly my partner"],["pretty_even","Pretty even"],["who_remembers","Who remembers?"]]},
{"id":"q20","c":3,"q":"One thing you wish your partner knew, or tried, more often?","a":"Most people edit their wants before they ever say them out loud.","o":[["slow_down","Slow down"],["plan_night_away","Plan the night away"],["verbal_desire","Say it out loud"],["try_something_new","Try something new"],["mental_load","Carry more of the mental load"]]},
{"id":"q21","c":3,"q":"Separate bedrooms, or serious sleep-divorce curiosity?","a":"Far more common north of Bloor than anyone admits over dessert.","o":[["already_thriving","Already there, and thriving"],["seriously_tempted","Seriously tempted"],["never","Never"],["snoring_only","Only for the snoring"]]},
{"id":"q22","c":4,"w":280,"ph":"We actually love the neighbour's loud dog.","q":"One honest thing you would never say out loud on your block.","a":"Never published online. No names, no streets. A handful may run in Issue 02, unsigned."},
{"id":"q24","c":5,"q":"Your postal prefix?","a":"Used strictly for the M4W vs M4T neighbourhood split.","o":[["M4W","M4W (Rosedale)"],["M4T","M4T (Moore Park & Summerhill)"],["Other","Nearby or other"]]},
{"id":"q25","c":5,"q":"How should we group your answers in the Women vs Men split?","a":"Optional. It travels with your answers, never with your name.","o":[["woman","Woman"],["man","Man"],["undisclosed","Prefer not to say"]]},
{"id":"q1","c":5,"q":"Honest age band?","a":"Not the one you put on the tennis ladder.","o":[["under_25","Under 25"],["25_34","25 to 34"],["35_44","35 to 44"],["45_54","45 to 54"],["55_64","55 to 64"],["65_plus","65+"]]}
];
var CORE=Q, TOTAL=Q.length;
var STEPS=[];Q.forEach(function(q){if(q.id==='q17')STEPS.push({gate:true,c:HOT});STEPS.push({q:q,c:q.c})});
var FIRST=CH.map(function(_,c){for(var i=0;i<STEPS.length;i++)if(STEPS[i].c===c)return i});

/* state */
function fresh(){return{answers:{},step:0,started:false,over18:false,profile:null,submitted:false,submissionId:null,unlocked:null}}
var S=fresh();
try{var raw=JSON.parse(localStorage.getItem(KEY)||'null');if(raw&&typeof raw==='object'&&raw.answers&&typeof raw.answers==='object'){S=Object.assign(fresh(),raw);S.step=Math.max(0,Math.min(STEPS.length-1,parseInt(S.step,10)||0))}}catch(e){}
/* drop anything stored that this version does not recognise */
(function(){var a={};Q.forEach(function(q){var v=S.answers[q.id],ok=function(x){return q.o&&q.o.some(function(o){return o[0]===x})};
  if(q.m){if(Array.isArray(v)){v=v.filter(ok).slice(0,q.m);if(v.length)a[q.id]=v}}else if(q.w){if(typeof v==='string')a[q.id]=v.slice(0,q.w)}else if(ok(v))a[q.id]=v});S.answers=a})();
function save(){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}}
function has(q,id){var v=S.answers[q.id];return Array.isArray(v)?v.indexOf(id)>-1:v===id}
function answered(q){var v=S.answers[q.id];return Array.isArray(v)?v.length>0:typeof v==='string'&&v.trim()!==''}
function count(){return CORE.filter(answered).length}
function uuid(){if(window.crypto&&crypto.randomUUID)return crypto.randomUUID();var b=new Uint8Array(16);crypto.getRandomValues(b);return Array.prototype.map.call(b,function(x){return('0'+x.toString(16)).slice(-2)}).join('')}

/* dom helpers: text only, never markup from data */
function el(tag,attrs){var n=document.createElement(tag),k;for(k in attrs||{}){var v=attrs[k];if(v===null||v===undefined||v===false)continue;if(k==='class')n.className=v;else if(k==='text')n.textContent=v;else if(k.slice(0,2)==='on')n.addEventListener(k.slice(2),v);else n.setAttribute(k,v===true?'':v)}
for(var i=2;i<arguments.length;i++){var c=arguments[i];if(c===null||c===undefined||c===false)continue;(Array.isArray(c)?c:[c]).forEach(function(x){if(x!==null&&x!==undefined&&x!==false)n.appendChild(typeof x==='string'?document.createTextNode(x):x)})}return n}
function arrow(){return el('span',{class:'ar','aria-hidden':'true',text:'\u2192'})}
function $(s){return document.querySelector(s)}
var toastT;function toast(m){var t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toastT);toastT=setTimeout(function(){t.classList.remove('on')},2600)}

function expertLinks(list){
  return el('div',{class:'expcard-links'},list.map(function(item){
    return el('a',{href:item.href,target:'_blank',rel:'noopener noreferrer','data-expert-link':item.key},item.label+' ',el('span',{'aria-hidden':'true',text:'\u2197'}))
  }));
}
function renderExpert(spec){
  if(!spec)return null;
  var kids=[
    el('div',{class:'expcard-k',text:spec.kicker}),
    spec.quote?el('blockquote',{class:'expcard-q',text:'\u201c'+spec.quote+'\u201d'}):null,
    spec.stat?el('p',{class:'expcard-stat',text:spec.stat}):null,
    el('div',{class:'expcard-meta'},
      el('div',{},el('span',{class:'expcard-who',text:spec.who}),spec.role?el('span',{class:'expcard-role',text:spec.role}):null),
      expertLinks(spec.links||[]))
  ];
  if(spec.sub){
    kids.push(el('div',{class:'expcard-sub'},
      spec.sub.quote?el('blockquote',{text:'\u201c'+spec.sub.quote+'\u201d'}):null,
      spec.sub.by?el('p',{text:spec.sub.by}):null,
      spec.sub.stat?el('p',{text:spec.sub.stat}):null,
      spec.sub.links?expertLinks(spec.sub.links):null));
  }
  kids.push(el('p',{class:'expcard-disc',text:'Independent published source. Cited for reader context; not affiliated with The Birch, Rosedale.'}));
  return el('aside',{class:'expcard'+(spec.accent==='bl'?' bl':''),'aria-label':'Published research context'},kids);
}
function renderSponsor(variant){
  var cls='sv-spon '+(variant==='results'?'sv-spon-res':'sv-spon-ch');
  var slot=variant==='results'?'pub-rosedale-01.p04-survey-results':'pub-rosedale-01.p04-survey-ch2';
  return el('aside',{class:cls,'aria-label':'Calm Joints, sponsored','data-br-slot':slot,'data-br-pub-track':'calm_joints'},
    el('div',{class:'sv-spon-brand'},
      el('div',{class:'sv-spon-k'},el('span',{class:'dot em'}),'Sponsored \u00b7 Health & Fitness'),
      el('img',{class:'sv-spon-logo',src:SPONSOR_LOGO,alt:'Calm Joints',width:'1600',height:'437'})),
    el('p',{class:'sv-spon-copy',text:'Registered physios across Canada, by video or in clinic. No referral needed.'}),
    el('div',{class:'sv-spon-act'},
      el('a',{class:'sv-spon-link',href:SPONSOR_URL,target:'_blank',rel:'noopener noreferrer','data-sponsor-link':'calm_joints','data-br-pub-click':'calm_joints','data-sponsor-chapter':'2'},'Visit calmjoints.org ',arrow())));
}

/* views */
var view='hero',timer=null,main=$('#stage');
var HASH={hero:'',ask:'#survey',review:'#review',gate:'#unlock',results:'#results'};
function show(v,push){
  clearTimeout(timer);
  if(API&&S.submitted&&(v==='ask'||v==='review')){v=S.unlocked?'results':'gate';toast('Your answers are already in.')}
  if(v==='results'&&!S.unlocked)v='gate';
  view=v;document.body.setAttribute('data-view',v);
  $('#hero').hidden=v!=='hero';main.hidden=v==='hero';
  $('#footer').hidden=v==='ask';
  if(push!==false){var u=location.pathname+location.search+HASH[v];if(location.hash!==HASH[v])history.pushState({v:v},'',u)}
  main.textContent='';
  if(v==='hero')hero();if(v==='ask'){trackStartOnce();ask()}if(v==='review')review();if(v==='gate')gate();if(v==='results')results();
  document.body.classList.remove('night');
  pills();progress();window.scrollTo(0,0);
  if(v!=='hero'){var h=main.querySelector('[data-focus]');if(h)h.focus({preventScroll:true})}
}
function route(){
  if(location.hash==='#how'||location.hash==='#voices'){
    if(view!=='hero')show('hero',false);
    else{hero();pills()}
    var anchor=$(location.hash);
    if(anchor)setTimeout(function(){anchor.scrollIntoView({behavior:calm?'auto':'smooth'})},0);
    return;
  }
  var h=location.hash.slice(1),c=CH.map(function(x){return x.id}).indexOf(h);
  if(c>-1){S.step=FIRST[c];S.started=true;save();history.replaceState({v:'ask'},'',location.pathname+location.search+HASH.ask);show('ask',false)}
  else if(h==='survey')show('ask',false);else if(h==='review')show('review',false);else if(h==='unlock')show('gate',false);else if(h==='results')show('results',false);
  else show('hero',false);
}
window.addEventListener('popstate',route);

function progress(){var p=view==='hero'?0:view==='ask'?(S.step+(STEPS[S.step].q&&answered(STEPS[S.step].q)?1:0))/STEPS.length:1;
  $('#bar span').style.transform='scaleX('+p+')';$('#bar').setAttribute('aria-valuenow',Math.round(p*100))}
function pills(){var nav=$('#pills'),was=nav.scrollLeft;nav.textContent='';nav.hidden=view==='gate'||view==='results';
  CH.forEach(function(c,i){var qs=CORE.filter(function(q){return q.c===i}),done=qs.every(answered),cur=view==='ask'&&STEPS[S.step].c===i;
    nav.appendChild(el('button',{type:'button',class:'cp'+(done?' done':''),'aria-current':cur?'step':null,onclick:function(){jump(i)}},el('span',{class:'cpn',text:c.n}),el('span',{text:c.s}),done?el('span',{class:'sr',text:', complete'}):null))});
  var a=nav.querySelector('[aria-current]');nav.scrollLeft=was;if(a)nav.scrollTo({left:a.offsetLeft-nav.clientWidth/2+a.clientWidth/2,behavior:calm?'auto':'smooth'})}
function jump(c){S.step=FIRST[c];S.started=true;save();show('ask')}

/* hero */
function hero(){
  var b=$('#start-label');b.textContent=S.unlocked?'See your results':S.started&&count()?'Pick up where you left off':'Start the survey';
  $('#restart').hidden=!(S.started&&!(API&&S.submitted));
}
$('#start').addEventListener('click',function(){if(S.unlocked)return show('results');S.started=true;save();show('ask')});
Array.prototype.forEach.call(document.querySelectorAll('[data-start-survey]'),function(b){b.addEventListener('click',function(){if(S.unlocked)return show('results');S.started=true;save();show('ask')})});
var heroShareBtn=$('#hero-share');
if(heroShareBtn)heroShareBtn.addEventListener('click',function(){trackEvent('share_click',{target_key:'hero_share'});shareSurvey(heroShareBtn,'Anonymous, unfiltered, by postal prefix. Have you seen The Rosedale Survey?')});
$('#restart').addEventListener('click',function(){S=fresh();save();toast('Clean slate.');show('hero',false)});
$('#home').addEventListener('click',function(e){if(view!=='hero'){e.preventDefault();show('hero')}});
Array.prototype.forEach.call(document.querySelectorAll('[data-unlock]'),function(a){a.addEventListener('click',function(e){e.preventDefault();show(S.unlocked?'results':'gate')})});
Array.prototype.forEach.call(document.querySelectorAll('[data-ch]'),function(a){a.addEventListener('click',function(e){e.preventDefault();jump(+a.getAttribute('data-ch'))})});
document.addEventListener('click',function(e){
  var a=e.target&&e.target.closest?e.target.closest('a[data-expert-link]'):null;
  if(a){
    var key=a.getAttribute('data-expert-link')||'';
    if(key)trackEvent('expert_link_click',{target_key:key});
    return;
  }
  var sp=e.target&&e.target.closest?e.target.closest('a[data-sponsor-link]'):null;
  if(!sp)return;
  var sk=sp.getAttribute('data-sponsor-link')||'';
  if(!sk)return;
  var extra={target_key:sk};
  var chAttr=sp.getAttribute('data-sponsor-chapter');
  if(chAttr){var chNum=parseInt(chAttr,10);if(chNum>=1&&chNum<=7)extra.chapter_num=chNum}
  trackEvent('sponsor_click',extra);
});
if(!calm){var ws=document.querySelectorAll('.whisper'),wi=0;setInterval(function(){if(view!=='hero'||document.hidden)return;ws[wi].classList.remove('on');wi=(wi+1)%ws.length;ws[wi].classList.add('on')},3400)}

/* questions */
function go(d){
  clearTimeout(timer);
  var cur=STEPS[S.step],n=S.step+d;
  if(d>0&&cur){
    if(cur.q&&!answered(cur.q))trackQuestionSkip(cur.q);
    if(n>=STEPS.length||STEPS[n].c!==cur.c)trackChapterSkips(cur.c);
  }
  if(n<0)return show('hero');
  if(n>=STEPS.length)return show('review');
  S.step=n;save();ask();pills();progress();window.scrollTo(0,0);var h=main.querySelector('[data-focus]');if(h)h.focus({preventScroll:true});
}
function press(q){Array.prototype.forEach.call(main.querySelectorAll('.opt'),function(b){b.setAttribute('aria-pressed',has(q,b.dataset.id)?'true':'false')})}
function pick(q,id){
  if(q.m)return pickMany(q,id);
  S.answers[q.id]=id;
  if(q.id==='q25')S.profile=id;
  save();press(q);controls(q);pills();progress();clearTimeout(timer);var at=S.step;timer=setTimeout(function(){if(view==='ask'&&S.step===at)go(1)},calm?250:480)}
function pickMany(q,id){
  var a=(S.answers[q.id]||[]).slice(),i=a.indexOf(id),b=$('#pickn'),note=$('#picknote');
  if(i>-1)a.splice(i,1);
  else if(a.length>=q.m){note.textContent='That is your '+(q.m===2?'two':'three')+'. Drop one to swap.';b.classList.remove('shake');void b.offsetWidth;b.classList.add('shake');return}
  else a.push(id);
  note.textContent='';if(a.length)S.answers[q.id]=a;else delete S.answers[q.id];
  save();press(q);controls(q);pills();progress()}
function controls(q){var n=$('#next'),s=$('#skip');if(!n)return;var ok=answered(q);n.disabled=!ok;s.hidden=ok}
function leaveHot(wipe){
  if(wipe){S.over18=false;Q.forEach(function(q){if(q.c===HOT)delete S.answers[q.id]})}
  trackChapterSkips(HOT);
  S.step=FIRST[HOT+1];save();ask();pills();progress();window.scrollTo(0,0);main.querySelector('[data-focus]').focus({preventScroll:true});
}
function ask(){
  var st=STEPS[S.step],c=CH[st.c],q=st.q,isHot=st.c===HOT;
  if(q&&isHot&&!S.over18){S.step=FIRST[HOT];st=STEPS[S.step];q=null}
  trackChapterOnce(st.c);
  document.body.classList.remove('night');main.textContent='';
  var chTitle=c.t[1]?[c.t[0]+' ',el('i',{text:c.t[1]})]:[el('i',{text:c.t[0]})];
  var side=el('aside',{class:'side'},el('img',{src:'/editions/rosedale/01/assets/img/'+c.img+'.jpg',alt:'',style:'object-position:'+c.pos}),
    el('div',{class:'side-in'},el('div',{class:'side-n',text:c.n}),el('div',{class:'side-b'},el('div',{class:'side-t'+(c.t.join('').length>18?' sm':'')},chTitle),el('p',{text:c.tease}))));
  var body;
  if(!q){body=el('div',{class:'qa'},el('div',{class:'qmeta'},el('span',{class:'k ch06-kicker',text:'Chapter 04 · Strictly 18+'})),
    el('h1',{class:'qt big18','data-focus':true,tabindex:'-1'},'Pull the ',el('i',{text:'curtains.'})),
    el('p',{class:'aside',text:'Five grown-up questions about desire, frequency, and the quiet trade-offs inside long-term relationships. Paired with published Canadian sexologists and relationship researchers, answered anonymously, and never linked to your name.'}),
    el('p',{class:'ch06-silence',text:"Skipping any question is completely fine. We only count aggregate skip rates, so your answers stay anonymous."}),
    renderExpert(EXPERTS.gate),
    el('div',{class:'gate18'},el('button',{type:'button',class:'sbtn em',id:'over18',onclick:function(){S.over18=true;save();go(1)}},'I am 18 or older ',arrow()),
      el('button',{type:'button',class:'sbtn ghost',id:'skip18',onclick:function(){leaveHot(true)},text:'Skip chapter'})),
    el('div',{class:'ctl'},el('button',{type:'button',class:'tlk',id:'back',onclick:function(){go(-1)},text:'Back'})))}
  else{
    body=el('div',{class:'qa'},el('div',{class:'qmeta'},el('span',{class:'k'+(isHot?' ch06-kicker':''),text:'Question '+(Q.indexOf(q)+1)+' of '+TOTAL}),
      isHot?el('button',{type:'button',class:'tlk skipch',id:'skipch',onclick:function(){leaveHot(false)},text:'Skip chapter'}):q.w?el('span',{class:'k',text:'Optional'}):el('span',{class:'k mob',text:c.t.join(' ').trim()})),
      el('h1',{class:'qt'+(q.q.length>85?' long':''),id:'qt','data-focus':true,tabindex:'-1',text:q.q}),el('p',{class:'aside',text:q.a}));
    if(isHot)body.appendChild(el('p',{class:'ch06-silence',text:"Skipping any question is completely fine. We only count aggregate skip rates, so your answers stay anonymous."}));
    if(isHot&&EXPERTS[q.id])body.appendChild(renderExpert(EXPERTS[q.id]));
    if(q.m)body.appendChild(el('div',{class:'pickrow'},el('span',{class:'pickn',id:'pickn',text:'Pick up to '+q.m}),el('span',{class:'picknote',id:'picknote',role:'status'})));
    if(q.o){body.appendChild(el('div',{class:'opts'+(q.m?' multi':'')+(q.o.length>6?' wide':''),role:'group','aria-labelledby':q.m?'qt pickn':'qt'},q.o.map(function(o,i){
      return el('button',{type:'button',class:'opt','data-id':o[0],'aria-pressed':has(q,o[0])?'true':'false',onclick:function(){pick(q,o[0])}},el('span',{class:'kb','aria-hidden':'true',text:String(i+1)}),el('span',{class:'ol',text:o[1]}),el('span',{class:'box','aria-hidden':'true'},el('span',{class:'tick'})))})))}
    else{var left=el('span',{class:'c',id:'left'}),ta=el('textarea',{maxlength:String(q.w),rows:'4',placeholder:q.ph,'aria-labelledby':'qt','aria-describedby':'left'});
      ta.value=S.answers[q.id]||'';var cnt=function(){left.textContent=(q.w-ta.value.length)+' characters left. Please leave out names and addresses.'};cnt();
      ta.addEventListener('input',function(){if(ta.value.trim())S.answers[q.id]=ta.value;else delete S.answers[q.id];save();cnt();controls(q);progress();pills()});
      body.appendChild(el('div',{class:'write'},ta,left))}
    body.appendChild(el('div',{class:'ctl'},el('button',{type:'button',class:'tlk',id:'back',onclick:function(){go(-1)},text:'Back'}),
      el('span',{class:'hint c'},q.o?'Keys 1 to '+q.o.length+' to '+(q.m?'pick':'answer')+', arrows to move':''),
      el('button',{type:'button',class:'tlk',id:'skip',onclick:function(){go(1)},text:'Skip'}),
      el('button',{type:'button',class:'sbtn',id:'next',onclick:function(){go(1)}},q.m?'Continue ':'Next ',arrow())));
    if(st.c===HEALTH)body.appendChild(renderSponsor('chapter'))}
  main.appendChild(el('section',{class:'askgrid'},side,body));if(q)controls(q);
}
document.addEventListener('keydown',function(e){
  if(view!=='ask'||e.ctrlKey||e.metaKey||e.altKey||/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))return;
  var st=STEPS[S.step],q=st.q;
  if(e.key==='ArrowLeft'){e.preventDefault();go(-1)}
  else if(!q)return;
  else if(e.key==='ArrowRight'){e.preventDefault();go(1)}
  else if(e.key==='Enter'&&!/^(BUTTON|A)$/.test(e.target.tagName)&&answered(q)){e.preventDefault();go(1)}
  else if(q.o&&!e.repeat&&/^[1-9]$/.test(e.key)&&q.o[+e.key-1]){e.preventDefault();pick(q,q.o[+e.key-1][0])}
});

/* review */
function review(){
  var n=count(),list=el('ol',{class:'rv'},CH.map(function(c,i){var qs=CORE.filter(function(q){return q.c===i}),d=qs.filter(answered).length;
    return el('li',{},el('button',{type:'button',onclick:function(){jump(i)}},el('span',{class:'rvn',text:c.n}),el('span',{class:'rvt',text:c.t.join(' ').trim()}),el('span',{class:'dots','aria-hidden':'true'},qs.map(function(q){return el('i',{class:answered(q)?'on':''})})),el('span',{class:'c',text:d+' of '+qs.length})))}));
  var activeProf=S.profile||(typeof S.answers.q25==='string'?S.answers.q25:null);
  var prof=el('div',{class:'prof',role:'group','aria-labelledby':'pl'},[['woman','Woman'],['man','Man'],['undisclosed','Prefer not to say']].map(function(p){
    return el('button',{type:'button',class:'pp','data-id':p[0],'aria-pressed':activeProf===p[0]?'true':'false',onclick:function(){S.profile=S.profile===p[0]?null:p[0];if(S.profile)S.answers.q25=S.profile;else delete S.answers.q25;save();Array.prototype.forEach.call(prof.children,function(b){b.setAttribute('aria-pressed',b.dataset.id===S.profile?'true':'false')})},text:p[1]})}));
  main.appendChild(el('section',{class:'panel wrap rvgrid'},
    el('div',{},el('div',{class:'k',text:'Last page'}),el('h1',{class:'ph1','data-focus':true,tabindex:'-1'},n===TOTAL?'You told us ':'Well, that was ',el('i',{text:n===TOTAL?'everything.':'honest.'})),
      el('p',{class:'bign'},el('b',{text:String(n)}),' of '+TOTAL+' answered'),el('p',{class:'aside',text:n===TOTAL?'Not one skip. We are a little impressed.':'Skips are fine. Tap a chapter to fill in a gap.'}),
      el('div',{class:'profbox'},el('div',{class:'k',id:'pl'},'I am a ',el('span',{class:'opttag',text:'Optional'})),el('p',{class:'c',text:'Only used to compare women and men. It travels with your answers, never with your name.'}),prof),
      el('div',{class:'row'},el('button',{type:'button',class:'sbtn em',id:'to-gate',disabled:n===0,onclick:function(){show('gate')}},'Review & Unlock Results ',arrow()),el('button',{type:'button',class:'tlk',onclick:function(){show('ask')},text:'Back'})),
      n===0?el('p',{class:'c',text:'Answer at least one question first.'}):null),list));
}

/* gate */
var POST=/^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]\d[ABCEGHJ-NPRSTV-Z]\d$/,MAIL=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function field(id,label,o){var err=el('span',{class:'err',id:id+'-e',role:'alert'}),i=el('input',Object.assign({id:id,name:id,type:'text','aria-describedby':id+'-e'},o));if(o.required)i.setAttribute('aria-required','true');i.removeAttribute('required');
  i.addEventListener('input',function(){err.textContent='';i.removeAttribute('aria-invalid')});
  return el('div',{class:'f'},el('label',{for:id},label,o.required?null:el('span',{class:'opttag',text:'Optional'})),i,err)}
function gate(){
  var opt=el('input',{type:'checkbox',id:'optin',name:'optIn'}),msg=el('p',{class:'err',role:'alert',id:'formerr'}),btn=el('button',{type:'submit',class:'sbtn em',id:'unlock'},'Unlock the results ',arrow());
  var form=el('form',{class:'gform',novalidate:true},
    el('div',{class:'two'},field('firstName','First name',{required:true,autocomplete:'given-name',maxlength:'60'}),field('lastName','Last name',{autocomplete:'family-name',maxlength:'60'})),
    field('email','Email',{required:true,type:'email',inputmode:'email',autocomplete:'email',maxlength:'254'}),
    field('postalCode','Postal code',{required:true,autocomplete:'postal-code',maxlength:'8',placeholder:'M4W 1A1',autocapitalize:'characters',spellcheck:'false'}),
    el('label',{class:'chk',for:'optin'},opt,el('span',{text:'Email me the March Results Issue and occasional Friday teasers from The Birch.'})),btn,msg,
    el('p',{class:'priv',text:'Your answers stay anonymous. Your email unlocks results and never sits beside your individual responses.'}),
    API?null:el('p',{class:'c pvnote'},el('span',{class:'pvb',text:'Preview mode'}),' Nothing is sent. Answers stay in this browser, and your email is not saved.'));
  main.appendChild(el('section',{class:'gategrid'},el('div',{class:'gpic'},el('img',{src:'/editions/rosedale/01/assets/img/group.jpg',alt:'Four neighbours and a white dog walking through snowy birches'})),
    el('div',{class:'gbody'},el('div',{class:'k',text:count()?count()+' of '+TOTAL+' answered':'Already answered?'}),el('h1',{class:'ph1','data-focus':true,tabindex:'-1'},'Unlock ',el('i',{text:'the Results'})),
    el('p',{class:'aside',text:'Enter your details to view the neighbourhood breakdown. Tick the box to get the March Results Issue when it drops.'}),form)));
  var pc=form.postalCode;pc.addEventListener('blur',function(){var v=pc.value.toUpperCase().replace(/[\s-]/g,'');if(v.length===6)pc.value=v.slice(0,3)+' '+v.slice(3)});
  var busy=false;
  form.addEventListener('submit',function(e){e.preventDefault();if(busy)return;msg.textContent='';
    var fn=form.firstName.value.trim(),ln=form.lastName.value.trim(),em=form.email.value.trim(),p=pc.value.toUpperCase().replace(/[\s-]/g,''),bad=[];
    function fail(id,t){$('#'+id+'-e').textContent=t;$('#'+id).setAttribute('aria-invalid','true');bad.push(id)}
    if(!fn)fail('firstName','Your first name, please.');if(!MAIL.test(em))fail('email','That email does not look right.');if(!POST.test(p))fail('postalCode','Use a Canadian postal code, like M4W 1A1.');
    if(bad.length){$('#'+bad[0]).focus();return}
    var fsa=p.slice(0,3),done=function(tok){S.unlocked={firstName:fn,fsa:fsa,token:tok||null};save();trackEvent('survey_unlock');show('results')};
    if(!API){if(!S.submitted&&Q.some(answered)){Q.forEach(trackQuestionSkip);trackEvent('survey_submit')}return done()}
    busy=true;btn.disabled=true;
    var first=Promise.resolve();
    if(!S.submitted&&Q.some(answered)){S.submissionId=S.submissionId||uuid();save();Q.forEach(trackQuestionSkip);first=post('/submit',payload(fsa),'omit').then(function(){S.submitted=true;save();trackEvent('survey_submit')})}
    first.then(function(){return post('/unlock',{surveyId:SURVEY_ID,firstName:fn,lastName:ln,email:em,postalCode:p.slice(0,3)+' '+p.slice(3),optIn:opt.checked},'same-origin')})
      .then(function(r){done(r&&r.resultsToken)}).catch(function(){busy=false;btn.disabled=false;msg.textContent='That did not go through. Your answers are safe here. Please try again.'})});
}
/* the anonymous half: no name, no email, no full postal code */
function payload(fsa){var a={},w={};Q.forEach(function(q){if(!answered(q)||(q.c===HOT&&!S.over18))return;if(q.w)w[q.id]=S.answers[q.id].trim();else if(q.m)a[q.id]=q.o.map(function(o){return o[0]}).filter(function(x){return has(q,x)});else a[q.id]=S.answers[q.id]});
  var pfx=(S.answers.q24==='M4W'||S.answers.q24==='M4T'||S.answers.q24==='Other')?S.answers.q24:(fsa==='M4W'||fsa==='M4T'?fsa:'Other');
  var prof=S.profile||(typeof S.answers.q25==='string'?S.answers.q25:'undisclosed');
  return{surveyId:SURVEY_ID,version:VERSION,submissionId:S.submissionId,postalPrefix:pfx,profile:prof,answers:a,writeIns:w}}
function post(path,body,cred){return fetch(API+path,{method:'POST',headers:{'Content-Type':'application/json'},credentials:cred,referrerPolicy:'no-referrer',body:JSON.stringify(body)}).then(function(r){if(!r.ok)throw new Error('http '+r.status);return r.json().catch(function(){return{}})})}

/* Client-side illustrative preview dataset (rendered ONLY while real n < 10; never stored in or mixed with API data). */
var PREVIEW_LABEL='Illustrative preview \u00b7 Example data';
var PREVIEW_NOTE='Example figures showing the layout only. Real Rosedale results replace this automatically once enough neighbours weigh in.';
var EXAMPLE_HEADLINES=[
  {accent:'em',kicker:'Ch. 02 \u00b7 Health & Fitness \u00b7 Example',stat:'64%',copy:'Train four or more days a week, with Pilates and ravine runs leading the weekly mix.',foot:'Example figure \u00b7 M4W vs M4T preview'},
  {accent:'bl',kicker:'Ch. 01 \u00b7 Money & Home \u00b7 Example',stat:'58%',copy:'Paid over asking or moved quietly off-market for a street they refused to lose.',foot:'Example figure \u00b7 Real Estate & trades'},
  {accent:'bl',kicker:'Ch. 03 \u00b7 Toronto & the Hedge \u00b7 Example',stat:'34%',copy:'Name auto theft and local safety first among the Toronto issues keeping them up at night.',foot:'Example figure \u00b7 M4W vs M4T preview'},
  {accent:'em',kicker:'Ch. 04 \u00b7 After Nine \u00b7 Example',stat:'47%',copy:'Name exhaustion and late-night phones as the fastest way to cool the room.',foot:'Example figure \u00b7 Strictly 18+ anonymous chapter'}
];
var EXAMPLE_WONT_SAY=[
  {questionId:'q17',skipRate:34},
  {questionId:'q4',skipRate:26},
  {questionId:'q20',skipRate:23},
  {questionId:'q23',skipRate:19},
  {questionId:'q21',skipRate:18}
];
var EXAMPLE_SHARES={
  q4:{all:[19,33,27,12,9],M4W:[15,31,30,15,9],M4T:[23,35,24,9,9],woman:[20,33,26,11,10],man:[18,33,28,13,8],under45:[26,37,22,7,8],'45plus':[13,30,31,16,10]},
  q5:{all:[34,24,18,24],M4W:[37,25,17,21],M4T:[31,23,19,27],woman:[32,25,19,24],man:[36,23,17,24],under45:[39,27,16,18],'45plus':[30,21,20,29]},
  q7:{all:[8,28,42,22],M4W:[7,26,44,23],M4T:[9,30,40,21],woman:[8,29,43,20],man:[8,27,41,24],under45:[7,25,45,23],'45plus':[9,31,39,21]},
  q8:{all:[48,44,39,34,27],M4W:[46,47,36,38,28],M4T:[50,41,42,30,26],woman:[40,61,36,27,29],man:[56,27,42,41,25],under45:[54,49,45,28,20],'45plus':[42,39,33,40,34]},
  q13:{all:[12,38,31,8,11],M4W:[10,35,35,10,10],M4T:[14,41,27,6,12],woman:[13,39,28,7,13],man:[11,37,34,9,9],under45:[14,40,26,6,14],'45plus':[10,36,36,10,8]},
  q16:{all:[13,29,49,9],M4W:[11,28,54,7],M4T:[15,30,44,11],woman:[14,31,46,9],man:[12,27,52,9],under45:[10,22,58,10],'45plus':[16,35,41,8]},
  q23:{all:[34,15,17,16,9,9],M4W:[37,15,18,14,8,8],M4T:[31,15,16,18,10,10],woman:[35,12,15,18,12,8],man:[33,18,19,14,6,10],under45:[28,14,16,20,13,9],'45plus':[39,16,18,13,5,9]},
  q17:{all:[14,26,31,19,4,6],M4W:[15,27,31,18,3,6],M4T:[13,25,31,20,5,6],woman:[15,27,30,18,3,7],man:[13,25,32,20,5,5],under45:[10,22,35,24,5,4],'45plus':[18,30,27,14,3,8]},
  q18:{all:[47,14,13,11,9,6],M4W:[46,15,13,11,9,6],M4T:[48,13,13,11,9,6],woman:[45,14,19,10,7,5],man:[49,14,7,12,11,7],under45:[51,15,13,9,8,4],'45plus':[43,13,13,13,10,8]},
  q19:{all:[32,23,36,9],M4W:[31,23,37,9],M4T:[33,23,35,9],woman:[21,35,36,8],man:[43,11,36,10],under45:[31,22,40,7],'45plus':[33,24,32,11]},
  q20:{all:[22,27,19,16,16],M4W:[22,28,18,16,16],M4T:[22,26,20,16,16],woman:[24,25,18,11,22],man:[20,29,20,21,10],under45:[21,28,19,17,15],'45plus':[23,26,19,15,17]},
  q21:{all:[16,22,45,17],M4W:[18,21,44,17],M4T:[14,23,46,17],woman:[17,24,42,17],man:[15,20,48,17],under45:[11,19,54,16],'45plus':[21,25,36,18]},
  q24:{all:[54,34,12],woman:[55,33,12],man:[53,35,12],under45:[49,38,13],'45plus':[58,31,11]},
  q25:{all:[52,44,4],M4W:[53,43,4],M4T:[51,45,4],under45:[54,42,4],'45plus':[50,46,4]},
  q1:{all:[6,18,29,25,15,7],M4W:[5,15,27,27,18,8],M4T:[7,21,31,23,12,6],woman:[6,19,30,24,14,7],man:[6,17,28,26,16,7]}
};

/* results */
var filt='all',split='all',data=null,VIEWS=[['all','All'],['postal','M4W vs M4T'],['gender','Women vs Men'],['age','Under 45 vs 45+']];
var SEG={all:[['all','All answers','e']],postal:[['M4W','M4W','e'],['M4T','M4T','b']],gender:[['woman','Women','e'],['man','Men','b']],age:[['under45','Under 45','e'],['45plus','45+','b']]};
function realSampleCount(){
  if(!API||!data)return 0;
  if(data.wontSay&&typeof data.wontSay.sampleCount==='number')return data.wontSay.sampleCount;
  var mx=0;
  if(data.questions){for(var k in data.questions){var qd=data.questions[k];if(qd&&qd.all&&typeof qd.all.n==='number'&&qd.all.n>mx)mx=qd.all.n}}
  return mx;
}
function isExampleMode(){
  if(!API)return true;
  if(!data)return false;
  return realSampleCount()<MIN_Q;
}
function examplePct(q,segKey,idx){
  var entry=EXAMPLE_SHARES[q.id];
  var list=entry&&(entry[segKey]||entry.all);
  if(list&&typeof list[idx]==='number')return list[idx];
  return Math.round(100/Math.max(1,q.o.length));
}
function renderPreviewBanner(){
  var realN=realSampleCount();
  var statusText=API?'Showing example layout \u00b7 Real answers collected so far: '+realN:'Showing example layout';
  return el('section',{class:'pv-banner',id:'preview-banner','aria-label':'Illustrative results preview notice'},
    el('div',{class:'pv-banner-top'},
      el('span',{class:'pv-pill'},el('span',{class:'dot em'}),PREVIEW_LABEL),
      el('span',{class:'pv-real',text:statusText})),
    el('p',{class:'pv-banner-note',text:PREVIEW_NOTE}));
}
function renderExampleHeadlines(){
  return el('section',{class:'pv-headlines','aria-label':'Example headline insights'},
    el('div',{class:'pv-hl-head'},
      el('div',{},
        el('div',{class:'k ws-k',text:PREVIEW_LABEL}),
        el('h2',{},'Example ',el('i',{text:'headlines'}))),
      el('p',{class:'pv-hl-sub',text:'A preview of how the neighbourhood insights will read once real postal-prefix data arrives.'})),
    el('div',{class:'pv-hl-grid'},EXAMPLE_HEADLINES.map(function(h){
      return el('article',{class:'pv-hl'+(h.accent==='bl'?' bl':'')},
        el('div',{class:'pv-hl-k',text:h.kicker}),
        el('div',{class:'pv-hl-stat',text:h.stat}),
        el('p',{class:'pv-hl-copy',text:h.copy}),
        el('div',{class:'pv-hl-foot',text:h.foot}));
    })));
}
function renderCheckBack(){
  var cbShare=el('button',{type:'button',class:'sbtn em',text:'Share with a neighbour'});
  cbShare.addEventListener('click',function(){trackEvent('share_click',{target_key:'results_checkback_share'});shareSurvey(cbShare,SHARE_TEXT)});
  var cbCopy=el('button',{type:'button',class:'sbtn ghost',text:'Copy survey link'});
  cbCopy.addEventListener('click',function(){trackEvent('share_click',{target_key:'results_checkback_copy'});copySurveyUrl(cbCopy)});
  return el('section',{class:'pv-checkback','aria-label':'Weekly results drops'},
    el('div',{},
      el('div',{class:'k pv-cb-k',text:'Weekly drops \u00b7 January & February'}),
      el('h2',{class:'pv-cb-h'},'Check back as ',el('i',{text:'Rosedale fills in'})),
      el('p',{class:'pv-cb-copy',text:'Real postal-prefix breakdowns unlock automatically as M4W and M4T neighbours weigh in. Bookmark this page or pass the survey along to help open the first live drop.'})),
    el('div',{class:'pv-cb-acts'},cbShare,cbCopy));
}
function results(){
  var n=count(),u=S.unlocked,charts=el('div',{id:'charts'}),bar=el('div',{class:'rbar'});
  var shareBtn=el('button',{type:'button',class:'sbtn em',id:'share',text:'Dare a neighbour'});
  shareBtn.addEventListener('click',function(){trackEvent('share_click',{target_key:'results_share'});shareSurvey(shareBtn,SHARE_TEXT)});
  var bandShareBtn=el('button',{type:'button',class:'sbtn em',text:'Send to a neighbour'});
  bandShareBtn.addEventListener('click',function(){trackEvent('share_click',{target_key:'results_share'});shareSurvey(bandShareBtn,SHARE_TEXT)});
  var bandCopyBtn=el('button',{type:'button',class:'sbtn ghost',text:'Copy short link'});
  bandCopyBtn.addEventListener('click',function(){trackEvent('share_click',{target_key:'results_copy'});copySurveyUrl(bandCopyBtn)});
  main.appendChild(el('section',{class:'wrap panel res'},
    el('div',{class:'rhead'},el('div',{class:'fsa'},el('span',{class:'k',text:'Your prefix'}),el('b',{text:u.fsa})),
      el('div',{},el('h1',{class:'ph1','data-focus':true,tabindex:'-1'},n?'Your survey ':'Results, ',el('i',{text:n?'is in.':'unlocked.'})),el('p',{class:'aside',text:n?'Thank you, '+u.firstName+'. '+n+' of '+TOTAL+' answered.':'Hello, '+u.firstName+'. Take the survey to pin your own answers here.'})),
      el('div',{class:'ract'},shareBtn,API&&S.submitted?null:el('button',{type:'button',class:'tlk',onclick:function(){n?show('review'):show('ask')},text:n?'Change my answers':'Take the survey'}))),
    el('div',{class:'sv-share-band',role:'region','aria-label':'Send this to a neighbour'},
      el('div',{class:'sv-share-copy'},el('span',{class:'k',text:'Send this to a neighbour'}),el('p',{text:'\u201c'+SHARE_TEXT+'\u201d'})),
      el('div',{class:'sv-share-acts'},bandShareBtn,bandCopyBtn)),
    bar,charts));
  function draw(){
    var ex=isExampleMode();
    bar.textContent='';
    bar.appendChild(el('div',{class:'fp',role:'group','aria-label':'Chapter'},[['all','All']].concat(CH.filter(function(c){return c.id!=='off-the-record'}).map(function(c){return[c.id,c.s]})).map(function(f){return el('button',{type:'button',class:'pp','aria-pressed':filt===f[0]?'true':'false','data-f':f[0],onclick:function(){filt=f[0];draw();$('[data-f="'+f[0]+'"]').focus({preventScroll:true})},text:f[1]})})));
    bar.appendChild(el('div',{class:'vt',role:'group','aria-label':'Compare'},VIEWS.map(function(v){var label=v[0]==='all'&&ex?'All (Example)':v[1];return el('button',{type:'button','aria-pressed':split===v[0]?'true':'false','data-v':v[0],onclick:function(){split=v[0];draw();$('[data-v="'+v[0]+'"]').focus({preventScroll:true})},text:label})})));
    paint(charts);
  }
  draw();
  if(API){data=null;paint(charts);load(draw)}
}
function load(onReady){
  fetch(API+'/results',{credentials:'same-origin',referrerPolicy:'no-referrer',headers:S.unlocked.token?{Authorization:'Bearer '+S.unlocked.token}:{}})
  .then(function(r){if(r.status===401||r.status===403){S.unlocked=null;save();show('gate');return null}if(!r.ok)throw 0;return r.json()})
  .then(function(d){if(d===null)return;if(!d||typeof d.questions!=='object'||!d.questions)throw 0;data=d;if(view==='results'){if(onReady)onReady();else paint($('#charts'))}})
  .catch(function(){if(view!=='results')return;var b=$('#charts');b.textContent='';b.appendChild(el('div',{class:'empty'},el('p',{class:'aside',text:'The results did not load.'}),el('button',{type:'button',class:'sbtn',onclick:function(){b.textContent='';paint(b);load(onReady)},text:'Try again'})))})
}
function seg(q,key){var d=data&&data.questions[q.id];if(!d)return null;var s=key==='all'?d.all:d.segments&&d.segments[key];var min=key==='all'?MIN_Q:MIN_SPLIT;
  if(!s||s.withheld||!s.options||!(s.n>=min))return null;return s}
function renderWontSay(ex){
  var ws=API&&data&&data.wontSay?data.wontSay:null;
  var byId={};Q.forEach(function(q){byId[q.id]=q});
  if(ex){
    var exHead=el('div',{class:'ws-head'},
      el('div',{},
        el('div',{class:'k ws-k',text:PREVIEW_LABEL+' \u00b7 Aggregate skip rates'}),
        el('h2',{class:'ws-h'},'Questions ',el('i',{text:'left blank'}))),
      el('p',{class:'ws-sub',text:'Even hesitation is a neighbourhood signal. Example skip rates below show how unanswered questions will rank once live.'}));
    return el('section',{class:'wontsay',id:'skipped-most','aria-label':'Questions left blank, illustrative example'},
      exHead,
      el('ol',{class:'ws-list'},EXAMPLE_WONT_SAY.filter(function(item){return !!byId[item.questionId]}).map(function(item){
        var q=byId[item.questionId],ch=CH[q.c];
        var pct=item.skipRate;
        return el('li',{class:'ws-row'},
          el('div',{class:'ws-meta'},
            el('span',{class:'k ws-ch',text:'Ch. '+ch.n+' \u00b7 '+ch.s}),
            el('span',{class:'ws-cnt',text:'Example skip rate'})),
          el('div',{class:'ws-q',text:q.q}),
          el('div',{class:'br'},
            el('div',{class:'trk'},el('span',{class:q.c===HOT?'b':'e',style:'--w:'+pct+'%'})),
            el('b',{'aria-label':'Example '+pct+' percent skipped',text:pct+'%'})));
      })),
      el('p',{class:'c ws-foot',text:'Example figures showing the layout only. The questions the neighbourhood skipped most will unlock here once enough neighbours weigh in.'}));
  }
  var head=el('div',{class:'ws-head'},
    el('div',{},
      el('div',{class:'k ws-k',text:'Aggregate skip rates · Minimum '+MIN_Q+' responses'}),
      el('h2',{class:'ws-h'},'Questions ',el('i',{text:'left blank'}))),
    el('p',{class:'ws-sub',text:'Even hesitation is a neighbourhood signal. We count aggregate skip rates only, never individual choices.'}));
  if(!ws||ws.withheld){
    return el('section',{class:'wontsay',id:'skipped-most','aria-label':'Questions left blank'},
      head,
      el('p',{class:'ws-wait',text:'The questions the neighbourhood skipped most will unlock here once enough neighbours weigh in.'}));
  }
  var top=(ws.questions||[]).filter(function(item){return item.skipCount>0&&byId[item.questionId]}).slice(0,5);
  if(!top.length){
    return el('section',{class:'wontsay',id:'skipped-most','aria-label':'Questions left blank'},
      head,
      el('p',{class:'ws-wait',text:'Not a single question was skipped yet. Honestly, we are a little impressed.'}));
  }
  return el('section',{class:'wontsay',id:'skipped-most','aria-label':'Questions left blank'},
    head,
    el('ol',{class:'ws-list'},top.map(function(item){
      var q=byId[item.questionId],ch=CH[q.c];
      var pct=Math.max(0,Math.min(100,Number(item.skipRate)||0));
      return el('li',{class:'ws-row'},
        el('div',{class:'ws-meta'},
          el('span',{class:'k ws-ch',text:'Ch. '+ch.n+' · '+ch.s}),
          el('span',{class:'ws-cnt',text:item.skipCount+' of '+ws.sampleCount+' skipped'})),
        el('div',{class:'ws-q',text:q.q}),
        el('div',{class:'br'},
          el('div',{class:'trk'},el('span',{class:q.c===HOT?'b':'e',style:'--w:'+pct+'%'})),
          el('b',{'aria-label':pct+' percent skipped',text:pct+'%'})));
    })),
    el('p',{class:'c ws-foot',text:'Ranked by share of submitted surveys that left each question blank. Individual responses and skips are never tied to a name.'}));
}
function paint(box){
  box.textContent='';
  box.classList.remove('lit');
  if(API&&!data){box.appendChild(el('p',{class:'aside empty',text:'Counting the neighbours...'}));return}
  var ex=isExampleMode();
  if(ex){
    box.appendChild(renderPreviewBanner());
    if(filt==='all')box.appendChild(renderExampleHeadlines());
  }
  if(filt==='all')box.appendChild(renderWontSay(ex));
  CH.forEach(function(c,ci){
    if(c.id==='off-the-record'||(filt!=='all'&&filt!==c.id))return;
    var g=el('div',{class:'cards'});
    if(ci===HOT&&!S.over18)g.appendChild(el('div',{class:'rcard curtain'},el('h3',{text:'Behind the curtain.'}),el('p',{class:'c',text:'This chapter is strictly 18+.'}),el('button',{type:'button',class:'sbtn em',id:'reveal18',onclick:function(){S.over18=true;save();paint(box)},text:'I am 18 or older'})));
    else Q.forEach(function(q){
      if(q.c!==ci||!q.o)return;
      if((split==='age'&&q.id==='q1')||(split==='postal'&&q.id==='q24')||(split==='gender'&&q.id==='q25'))return;
      g.appendChild(card(q,ex));
    });
    var chHeading=c.t[1]?[c.t[0]+' ',el('i',{text:c.t[1]})]:[el('i',{text:c.t[0]})];
    box.appendChild(el('section',{class:'rch','aria-label':c.t.join(' ').trim()},el('div',{class:'rcht'},el('span',{text:c.n}),el('h2',{},chHeading),el('p',{text:c.tease})),g,ci===HEALTH?renderSponsor('results'):null))});
  if(ex)box.appendChild(renderCheckBack());
  if(filt==='all')box.appendChild(el('p',{class:'aside offrec',text:'Off the Record stays off this page. A few lines may run in Issue 02, unsigned.'}));
  if(!calm)requestAnimationFrame(function(){requestAnimationFrame(function(){box.classList.add('lit')})});else box.classList.add('lit');
}
function card(q,ex){
  var segs=SEG[split],live=!!API&&!ex,got=segs.map(function(s){return live?seg(q,s[0]):null}),open=ex||got.every(Boolean);
  var k=el('article',{class:'rcard'},
    el('div',{class:'rcard-top'},
      el('div',{class:'qno k',text:'Question '+(Q.indexOf(q)+1)}),
      ex?el('span',{class:'pv-tag',text:'Example data'}):null),
    el('h3',{text:q.q}));
  if(segs.length>1)k.appendChild(el('div',{class:'leg'},segs.map(function(s){return el('span',{},el('i',{class:s[2]}),s[1])})));
  k.appendChild(el('ul',{class:'bars'},q.o.map(function(o,oi){
    var me=has(q,o[0]);
    return el('li',{class:me?'me':''},el('div',{class:'bl2'},el('span',{text:o[1]}),me?el('span',{class:'you',text:'You'}):null),
      !open?null:segs.map(function(s,i){var pct=ex?examplePct(q,s[0],oi):Math.round(100*(Number(got[i].options[o[0]])||0)/got[i].n);
        return el('div',{class:'br'},el('div',{class:'trk'},el('span',{class:segs.length===1&&!me?'n':s[2],style:'--w:'+Math.max(0,Math.min(100,pct))+'%'})),el('b',{'aria-label':(ex?'Example ':'')+s[1]+' '+pct+' percent',text:pct+'%'}))} ))})));
  k.appendChild(el('p',{class:'c foot2',text:(q.m?'Neighbours pick up to '+q.m+'. ':'')+(ex?'Illustrative preview \u00b7 Example figures only':open?segs.map(function(s,i){return s[1]+': '+got[i].n+' answers'}).join(' \u00b7 '):split==='all'?'Opens once '+MIN_Q+' neighbours answer.':'Opens once '+MIN_SPLIT+' neighbours on each side answer.')}));
  return k}
function copySurveyUrl(btn){
  var u=SHARE_URL;
  var prev=btn?btn.textContent:'';
  function ok(){
    toast('Link copied: birchreserve.net/thebirch/rosedale/survey');
    if(btn){btn.textContent='Link copied';clearTimeout(btn._t);btn._t=setTimeout(function(){btn.textContent=prev},2400)}
  }
  function old(){var t=el('textarea',{style:'position:fixed;opacity:0'});t.value=u;document.body.appendChild(t);t.select();var y=false;try{y=document.execCommand('copy')}catch(e){}t.remove();y?ok():toast(u)}
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(u).then(ok,old);else old()
}
function shareSurvey(btn,text){
  var payload={title:SHARE_TITLE,text:text||SHARE_TEXT,url:SHARE_URL};
  if(navigator.share){
    navigator.share(payload).then(function(){toast('Shared with a neighbour.')}).catch(function(err){
      if(err&&err.name==='AbortError')return;
      copySurveyUrl(btn);
    });
    return;
  }
  copySurveyUrl(btn);
}

$('#pvtop').hidden=!!API;
trackEvent('page_view');
route();
})();
