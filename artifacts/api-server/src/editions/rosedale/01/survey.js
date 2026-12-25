/* The Rosedale Survey. Answers and identity are kept apart by design. */
(function(){
'use strict';
var SURVEY_ID='rosedale-01', VERSION=2, KEY='birch_survey_v2_'+SURVEY_ID, HEALTH=2, HOT=5, MIN_Q=10, MIN_SPLIT=25;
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
function initVercelAnalytics(){
  if(dntOn())return;
  try{
    if(!window.va){window.va=function(){(window.vaq=window.vaq||[]).push(arguments)}}
    var h=location.hostname||'';
    if(!h||h==='localhost'||h==='127.0.0.1'||h==='::1')return;
    if(document.querySelector('script[src="/_vercel/insights/script.js"]'))return;
    var s=document.createElement('script');
    s.defer=true;s.src='/_vercel/insights/script.js';
    s.onerror=function(){};
    document.head.appendChild(s);
  }catch(e){}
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
{"id":"who-you-are","n":"01","t":["Who","You Are"],"s":"You","tease":"Just enough context to make the neighbourhood splits interesting.","img":"cover","pos":"50% 25%"},
{"id":"money","n":"02","t":["Money &","Quiet Flex"],"s":"Money","tease":"The numbers everyone guesses over a second glass.","img":"objects","pos":"50% 50%"},
{"id":"health","n":"03","t":["Exercise &","Health"],"s":"Health","tease":"Sweat, recovery, and the tracker running your morning.","img":"pilates","pos":"50% 40%"},
{"id":"weekends","n":"04","t":["Interests &","Weekend Life"],"s":"Weekends","tease":"What actually gets you out of the house on a Friday.","img":"spa","pos":"65% 50%"},
{"id":"hedge","n":"05","t":["Behind","the Hedge"],"s":"Hedge","tease":"How these houses actually run once the front door closes.","img":"home","pos":"40% 50%"},
{"id":"intimacy","n":"06","t":["Partner & Couples","Intimacy"],"s":"Intimacy","tease":"Strictly 18+. Five candid questions, paired with published sexologists.","img":"couple","pos":"35% 50%"},
{"id":"off-the-record","n":"07","t":["Off","the Record"],"s":"Off the Record","tease":"One unsigned line. Never posted online.","img":"still","pos":"50% 60%"}
];

/* Verified independent published voices & research for Chapter 06 (none wrote for or endorsed The Birch, Rosedale). */
var EXPERTS={
  gate:{
    accent:'bl',
    kicker:'Independent published voice · Chapter 06 framing',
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
{"id":"q1","c":0,"q":"Honest age band?","a":"Not the one you put on the tennis ladder.","o":[["under_25","Under 25 (18-24)"],["25_34","25-34"],["35_44","35-44"],["45_54","45-54"],["55_64","55-64"],["65_plus","65+"]]},
{"id":"q2","c":0,"q":"Who is actually under your roof right now?","a":"The dog is assumed.","o":[["single","Single"],["living_apart","In a relationship, living apart"],["partnered_no_kids","Partnered or married, no kids at home"],["partnered_kids","Partnered or married, kids at home"],["starting_fresh","Divorced or starting fresh"]]},
{"id":"q3","c":0,"q":"How long have you lived in Rosedale or Summerhill?","a":"Around here, fifteen years still counts as settling in.","o":[["under_2","Under 2 years"],["2_5","2-5 years"],["6_15","6-15 years"],["15_plus","15+ years"],["born_raised","Born and raised"]]},
{"id":"q4","c":1,"q":"Honest annual spend on renovations, landscaping and trades?","a":"Yes, the heated walkway and second stone wall count.","o":[["under_25k","Under $25k"],["25k_75k","$25k-$75k"],["75k_200k","$75k-$200k"],["200k_plus","$200k+"],["no_comment","No comment"]]},
{"id":"q5","c":1,"q":"Did you pay over asking, or move quietly off-market, for a street you refused to lose?","a":"Your broker will never see this.","o":[["yes_no_regrets","Yes, no regrets"],["yes_check_comps","Yes, and I still check comps"],["almost","Almost"],["no_timed_well","No, I timed it well"]]},
{"id":"q6","c":1,"q":"One monthly spend you refuse to justify to anyone?","a":"No spreadsheets required.","o":[["trainer_pilates","Private trainer or Pilates"],["wine_cellar","The wine cellar"],["chef_housekeeping","Chef help & housekeeping"],["longevity_labs","Longevity labs"],["cars_club_dues","Cars & club dues"]]},
{"id":"q7","c":2,"q":"Days a week you genuinely break a sweat?","a":"Hauling Summerhill Market bags up the steps does not count.","o":[["0_1","0-1"],["2_3","2-3"],["4_5","4-5"],["6_7","6-7"]]},
{"id":"q8","c":2,"m":2,"q":"Your actual training mix right now?","a":"What you show up for, not the membership you keep meaning to pause.","o":[["strength","Strength"],["pilates_yoga","Pilates or yoga"],["run_cycle_ravine","Running or cycling the ravine"],["racquets_golf_ski","Racquets, golf or skiing"],["dog_walks","Long dog walks"]]},
{"id":"q9","c":2,"q":"Recovery or longevity habit you are quietly hooked on?","a":"The one you bring up unprompted at dinner.","o":[["sauna_plunge","Sauna & cold plunge"],["physio_osteo","Physio or osteo"],["supplements_labs","Supplements & lab work"],["sleep_optimization","Sleep, treated like a sport"],["none_vibing","None. Just vibing"]]},
{"id":"q10","c":2,"q":"What is scoring your sleep tonight?","a":"A partner with opinions does not count.","o":[["oura","Oura Ring"],["apple_watch","Apple Watch"],["whoop_garmin","WHOOP or Garmin"],["none","Nothing, I trust my mirror"]]},
{"id":"q11","c":3,"m":3,"q":"Pick the nights and weekends you actually say yes to.","a":"Not the version of you that exists in January.","o":[["hosting_dinners","Hosting dinners"],["wine_restaurants","Wine & restaurants"],["ski_muskoka","Skiing & Muskoka"],["art_design_theatre","Art, design & theatre"],["golf_tennis_pickleball","Golf, tennis or pickleball"],["live_music_late","Live music & late nights"],["investing_founders","Investing & business circles"],["wellness_travel","Wellness travel"]]},
{"id":"q12","c":3,"q":"Your Friday afternoon exit?","a":"Where the car is pointed by three o'clock.","o":[["muskoka_bay","Muskoka or Georgian Bay"],["blue_tremblant","Blue Mountain or Tremblant"],["pec","Prince Edward County"],["staying_put","Staying put, smugly"],["pearson_billy","Pearson or Billy Bishop"]]},
{"id":"q13","c":3,"q":"Honest weeknight bottle floor at home?","a":"Tuesday night for the two of you, not the bottle you bring out for guests.","o":[["under_25","Under $25"],["25_45","$25-$45"],["45_90","$45-$90"],["90_plus","$90+"],["na_af","Alcohol-free these days"]]},
{"id":"q14","c":4,"q":"How many nights a week does someone else handle dinner?","a":"Prepared counters and delivery both count as someone else.","o":[["0_1","0-1 nights"],["2_3","2-3 nights"],["4_5","4-5 nights"],["every_night","Every night"]]},
{"id":"q15","c":4,"q":"Biggest unspoken Rosedale offence?","a":"Self-incrimination is entirely welcome.","o":[["suv_line","The idling SUV line"],["leaf_blowers","Leaf blowers before 8 AM"],["year_three_reno","Year three of the same reno"],["unleashed_doodle","The unleashed doodle"],["no_ravine_wave","No wave back in the ravine"]]},
{"id":"q16","c":4,"q":"Would you trade the driveway for a great Yonge Street mid-rise?","a":"Keep your voice down. The snowblower can hear you.","o":[["eyeing_one","Already eyeing one"],["empty_nest","The day the nest empties"],["never_ravine","Never. The ravine wins"],["proper_terrace","Only with a proper terrace"]]},
{"id":"q17","c":5,"q":"Honest intimacy frequency right now?","a":"Not the dinner-party number. Just the real one.","o":[["under_monthly","Less than once a month"],["1_2_month","Once or twice a month"],["weekly","About once a week"],["2_3_week","2-3 times a week"],["4_plus_week","4 or more times a week"],["prefer_not","Prefer not to say"]]},
{"id":"q18","c":5,"q":"What cools the room faster than anything in your house?","a":"Long-term couples rarely lack affection. They lack margin.","o":[["exhaustion_phones","Exhaustion, then phones"],["house_logistics","House logistics"],["invisible_work","Who does the invisible work"],["same_routine","The same routine"],["alcohol_screens","One more glass, one more episode"],["all_good","Nothing. We are all good"]]},
{"id":"q19","c":5,"q":"Who usually makes the first move?","a":"Desire does not always arrive first. Sometimes it shows up after you start.","o":[["mostly_me","Mostly me"],["mostly_partner","Mostly my partner"],["pretty_even","Pretty even"],["who_remembers","Who remembers?"]]},
{"id":"q20","c":5,"q":"One thing you wish your partner knew, or tried, more often?","a":"Most people edit their wants before they ever say them out loud.","o":[["slow_down","Slow down"],["plan_night_away","Plan the night away"],["verbal_desire","Say it out loud"],["try_something_new","Try something new"],["mental_load","Carry more of the mental load"]]},
{"id":"q21","c":5,"q":"Separate bedrooms, or serious sleep-divorce curiosity?","a":"Far more common north of Bloor than anyone admits over dessert.","o":[["already_thriving","Already there, and thriving"],["seriously_tempted","Seriously tempted"],["never","Never"],["snoring_only","Only for the snoring"]]},
{"id":"q22","c":6,"w":280,"ph":"We actually love the neighbour’s loud dog.","q":"One honest thing you would never say out loud on your block.","a":"Never published online. No names, no streets. A handful may run in Issue 02, unsigned."}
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
  var slot=variant==='results'?'pub-rosedale-01.p04-survey-results':'pub-rosedale-01.p04-survey-ch3';
  return el('aside',{class:cls,'aria-label':'Calm Joints, sponsored','data-br-slot':slot,'data-br-pub-track':'calm_joints'},
    el('div',{class:'sv-spon-brand'},
      el('div',{class:'sv-spon-k'},el('span',{class:'dot em'}),'Sponsored \u00b7 Health & Fitness'),
      el('img',{class:'sv-spon-logo',src:SPONSOR_LOGO,alt:'Calm Joints',width:'1600',height:'437'})),
    el('p',{class:'sv-spon-copy',text:'Registered physios across Canada, by video or in clinic. No referral needed.'}),
    el('div',{class:'sv-spon-act'},
      el('a',{class:'sv-spon-link',href:SPONSOR_URL,target:'_blank',rel:'noopener noreferrer','data-sponsor-link':'calm_joints','data-br-pub-click':'calm_joints','data-sponsor-chapter':'3'},'Visit calmjoints.org ',arrow())));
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
  S.answers[q.id]=id;save();press(q);controls(q);pills();progress();clearTimeout(timer);var at=S.step;timer=setTimeout(function(){if(view==='ask'&&S.step===at)go(1)},calm?250:480)}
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
  var side=el('aside',{class:'side'},el('img',{src:'/editions/rosedale/01/assets/img/'+c.img+'.jpg',alt:'',style:'object-position:'+c.pos}),
    el('div',{class:'side-in'},el('div',{class:'side-n',text:c.n}),el('div',{class:'side-b'},el('div',{class:'side-t'+(c.t.join('').length>18?' sm':'')},c.t[0]+' ',el('i',{text:c.t[1]})),el('p',{text:c.tease}))));
  var body;
  if(!q){body=el('div',{class:'qa'},el('div',{class:'qmeta'},el('span',{class:'k ch06-kicker',text:'Chapter 06 · Strictly 18+'})),
    el('h1',{class:'qt big18','data-focus':true,tabindex:'-1'},'Pull the ',el('i',{text:'curtains.'})),
    el('p',{class:'aside',text:'Five grown-up questions about desire, frequency, and the quiet trade-offs inside long-term relationships. Paired with published Canadian sexologists and relationship researchers, answered anonymously, and never linked to your name.'}),
    el('p',{class:'ch06-silence',text:"Skipping any question is completely fine. We only count aggregate skip rates, so your answers stay anonymous."}),
    renderExpert(EXPERTS.gate),
    el('div',{class:'gate18'},el('button',{type:'button',class:'sbtn em',id:'over18',onclick:function(){S.over18=true;save();go(1)}},'I am 18 or older ',arrow()),
      el('button',{type:'button',class:'sbtn ghost',id:'skip18',onclick:function(){leaveHot(true)},text:'Skip chapter'})),
    el('div',{class:'ctl'},el('button',{type:'button',class:'tlk',id:'back',onclick:function(){go(-1)},text:'Back'})))}
  else{
    body=el('div',{class:'qa'},el('div',{class:'qmeta'},el('span',{class:'k'+(isHot?' ch06-kicker':''),text:'Question '+(Q.indexOf(q)+1)+' of '+TOTAL}),
      isHot?el('button',{type:'button',class:'tlk skipch',id:'skipch',onclick:function(){leaveHot(false)},text:'Skip chapter'}):q.w?el('span',{class:'k',text:'Optional'}):el('span',{class:'k mob',text:c.t.join(' ')})),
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
      el('span',{class:'hint c'},q.o?'Keys 1-'+q.o.length+' to '+(q.m?'pick':'answer')+', arrows to move':''),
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
    return el('li',{},el('button',{type:'button',onclick:function(){jump(i)}},el('span',{class:'rvn',text:c.n}),el('span',{class:'rvt',text:c.t.join(' ')}),el('span',{class:'dots','aria-hidden':'true'},qs.map(function(q){return el('i',{class:answered(q)?'on':''})})),el('span',{class:'c',text:d+' of '+qs.length})))}));
  var prof=el('div',{class:'prof',role:'group','aria-labelledby':'pl'},[['woman','Woman'],['man','Man'],['undisclosed','Prefer not to say']].map(function(p){
    return el('button',{type:'button',class:'pp','data-id':p[0],'aria-pressed':S.profile===p[0]?'true':'false',onclick:function(){S.profile=S.profile===p[0]?null:p[0];save();Array.prototype.forEach.call(prof.children,function(b){b.setAttribute('aria-pressed',b.dataset.id===S.profile?'true':'false')})},text:p[1]})}));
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
  return{surveyId:SURVEY_ID,version:VERSION,submissionId:S.submissionId,postalPrefix:fsa==='M4W'||fsa==='M4T'?fsa:'Other',profile:S.profile||'undisclosed',answers:a,writeIns:w}}
function post(path,body,cred){return fetch(API+path,{method:'POST',headers:{'Content-Type':'application/json'},credentials:cred,referrerPolicy:'no-referrer',body:JSON.stringify(body)}).then(function(r){if(!r.ok)throw new Error('http '+r.status);return r.json().catch(function(){return{}})})}

/* Client-side illustrative preview dataset (rendered ONLY while real n < 10; never stored in or mixed with API data). */
var PREVIEW_LABEL='Illustrative preview \u00b7 Example data';
var PREVIEW_NOTE='Example figures showing the layout only. Real Rosedale results replace this automatically once enough neighbours weigh in.';
var EXAMPLE_HEADLINES=[
  {accent:'em',kicker:'Ch. 03 \u00b7 Health & Fitness \u00b7 Example',stat:'64%',copy:'Train four or more days a week, with Pilates and ravine runs leading the weekly mix.',foot:'Example figure \u00b7 M4W vs M4T preview'},
  {accent:'bl',kicker:'Ch. 02 \u00b7 Money & Home \u00b7 Example',stat:'58%',copy:'Paid over asking or moved quietly off-market for a street they refused to lose.',foot:'Example figure \u00b7 Real Estate & trades'},
  {accent:'em',kicker:'Ch. 06 \u00b7 After Nine \u00b7 Example',stat:'47%',copy:'Name exhaustion and late-night phones as the fastest way to cool the room.',foot:'Example figure \u00b7 Strictly 18+ anonymous chapter'},
  {accent:'bl',kicker:'Ch. 05 \u00b7 Behind the Hedge \u00b7 Example',stat:'38%',copy:'Say they are already thriving in separate bedrooms or seriously curious about a sleep split.',foot:'Example figure \u00b7 Women vs Men & 45+ splits'}
];
var EXAMPLE_WONT_SAY=[
  {questionId:'q17',skipRate:34},
  {questionId:'q4',skipRate:26},
  {questionId:'q20',skipRate:23},
  {questionId:'q21',skipRate:18},
  {questionId:'q5',skipRate:14}
];
var EXAMPLE_SHARES={
  q1:{all:[6,18,29,25,15,7],M4W:[5,15,27,27,18,8],M4T:[7,21,31,23,12,6],woman:[6,19,30,24,14,7],man:[6,17,28,26,16,7]},
  q2:{all:[14,9,24,45,8],M4W:[12,8,26,47,7],M4T:[16,10,22,43,9],woman:[15,9,23,44,9],man:[13,9,25,46,7],under45:[18,13,22,42,5], '45plus':[10,6,26,48,10]},
  q3:{all:[11,22,36,24,7],M4W:[9,19,37,27,8],M4T:[13,25,35,21,6],woman:[12,22,35,24,7],man:[10,22,37,24,7],under45:[19,34,33,10,4],'45plus':[5,13,38,35,9]},
  q4:{all:[19,33,27,12,9],M4W:[15,31,30,15,9],M4T:[23,35,24,9,9],woman:[20,33,26,11,10],man:[18,33,28,13,8],under45:[26,37,22,7,8],'45plus':[13,30,31,16,10]},
  q5:{all:[34,24,18,24],M4W:[37,25,17,21],M4T:[31,23,19,27],woman:[32,25,19,24],man:[36,23,17,24],under45:[39,27,16,18],'45plus':[30,21,20,29]},
  q6:{all:[31,22,25,11,11],M4W:[29,23,27,10,11],M4T:[33,21,23,12,11],woman:[38,18,26,11,7],man:[24,26,24,11,15],under45:[36,20,23,13,8],'45plus':[26,24,27,9,14]},
  q7:{all:[8,28,42,22],M4W:[7,26,44,23],M4T:[9,30,40,21],woman:[8,29,43,20],man:[8,27,41,24],under45:[7,25,45,23],'45plus':[9,31,39,21]},
  q8:{all:[48,44,39,34,27],M4W:[46,47,36,38,28],M4T:[50,41,42,30,26],woman:[40,61,36,27,29],man:[56,27,42,41,25],under45:[54,49,45,28,20],'45plus':[42,39,33,40,34]},
  q9:{all:[26,29,18,17,10],M4W:[28,31,17,15,9],M4T:[24,27,19,19,11],woman:[23,32,20,16,9],man:[29,26,16,18,11],under45:[31,25,20,16,8],'45plus':[21,33,16,18,12]},
  q10:{all:[29,34,15,22],M4W:[31,33,14,22],M4T:[27,35,16,22],woman:[33,34,11,22],man:[25,34,19,22],under45:[35,36,18,11],'45plus':[23,32,12,33]},
  q11:{all:[58,54,46,38,35,19,24,22],M4W:[61,52,51,37,39,16,26,23],M4T:[55,56,41,39,31,22,22,21],woman:[60,55,44,45,30,19,19,26],man:[56,53,48,31,40,19,29,18],under45:[55,59,49,35,34,26,27,24],'45plus':[61,49,43,41,36,12,21,20]},
  q12:{all:[31,21,14,23,11],M4W:[36,22,12,20,10],M4T:[26,20,16,26,12],woman:[30,20,16,24,10],man:[32,22,12,22,12],under45:[28,24,17,20,11],'45plus':[34,18,11,26,11]},
  q13:{all:[12,38,31,8,11],M4W:[10,35,35,10,10],M4T:[14,41,27,6,12],woman:[13,39,28,7,13],man:[11,37,34,9,9],under45:[14,40,26,6,14],'45plus':[10,36,36,10,8]},
  q14:{all:[34,42,19,5],M4W:[31,44,20,5],M4T:[37,40,18,5],woman:[35,41,19,5],man:[33,43,19,5],under45:[29,45,21,5],'45plus':[39,39,17,5]},
  q15:{all:[28,24,19,18,11],M4W:[31,25,20,15,9],M4T:[25,23,18,21,13],woman:[29,23,19,19,10],man:[27,25,19,17,12],under45:[26,21,18,21,14],'45plus':[30,27,20,15,8]},
  q16:{all:[13,29,49,9],M4W:[11,28,54,7],M4T:[15,30,44,11],woman:[14,31,46,9],man:[12,27,52,9],under45:[10,22,58,10],'45plus':[16,35,41,8]},
  q17:{all:[14,26,31,19,4,6],M4W:[15,27,31,18,3,6],M4T:[13,25,31,20,5,6],woman:[15,27,30,18,3,7],man:[13,25,32,20,5,5],under45:[10,22,35,24,5,4],'45plus':[18,30,27,14,3,8]},
  q18:{all:[47,14,13,11,9,6],M4W:[46,15,13,11,9,6],M4T:[48,13,13,11,9,6],woman:[45,14,19,10,7,5],man:[49,14,7,12,11,7],under45:[51,15,13,9,8,4],'45plus':[43,13,13,13,10,8]},
  q19:{all:[32,23,36,9],M4W:[31,23,37,9],M4T:[33,23,35,9],woman:[21,35,36,8],man:[43,11,36,10],under45:[31,22,40,7],'45plus':[33,24,32,11]},
  q20:{all:[22,27,19,16,16],M4W:[22,28,18,16,16],M4T:[22,26,20,16,16],woman:[24,25,18,11,22],man:[20,29,20,21,10],under45:[21,28,19,17,15],'45plus':[23,26,19,15,17]},
  q21:{all:[16,22,45,17],M4W:[18,21,44,17],M4T:[14,23,46,17],woman:[17,24,42,17],man:[15,20,48,17],under45:[11,19,54,16],'45plus':[21,25,36,18]}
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
    bar.appendChild(el('div',{class:'fp',role:'group','aria-label':'Chapter'},[['all','All']].concat(CH.slice(0,-1).map(function(c){return[c.id,c.s]})).map(function(f){return el('button',{type:'button',class:'pp','aria-pressed':filt===f[0]?'true':'false','data-f':f[0],onclick:function(){filt=f[0];draw();$('[data-f="'+f[0]+'"]').focus({preventScroll:true})},text:f[1]})})));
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
    if(ci===CH.length-1||(filt!=='all'&&filt!==c.id))return;
    var g=el('div',{class:'cards'});
    if(ci===HOT&&!S.over18)g.appendChild(el('div',{class:'rcard curtain'},el('h3',{text:'Behind the curtain.'}),el('p',{class:'c',text:'This chapter is strictly 18+.'}),el('button',{type:'button',class:'sbtn em',id:'reveal18',onclick:function(){S.over18=true;save();paint(box)},text:'I am 18 or older'})));
    else Q.forEach(function(q){if(q.c===ci&&q.o&&!(split==='age'&&q.id==='q1'))g.appendChild(card(q,ex))});
    box.appendChild(el('section',{class:'rch','aria-label':c.t.join(' ')},el('div',{class:'rcht'},el('span',{text:c.n}),el('h2',{},c.t[0]+' ',el('i',{text:c.t[1]})),el('p',{text:c.tease})),g,ci===HEALTH?renderSponsor('results'):null))});
  if(ex)box.appendChild(renderCheckBack());
  if(filt==='all')box.appendChild(el('p',{class:'aside offrec',text:'Off the Record stays off this page. A few lines may run in Issue 02, unsigned.'}));
  if(!calm)requestAnimationFrame(function(){requestAnimationFrame(function(){box.classList.add('lit')})});else box.classList.add('lit');
}
function card(q,ex){
  var segs=SEG[split],live=!!API&&!ex,got=segs.map(function(s){return live?seg(q,s[0]):null}),open=ex||got.every(Boolean);
  var k=el('article',{class:'rcard'},
    el('div',{class:'rcard-top'},
      el('div',{class:'qno k',text:'Question '+q.id.slice(1)}),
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
initVercelAnalytics();
trackEvent('page_view');
route();
})();
