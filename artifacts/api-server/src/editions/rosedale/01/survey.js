/* The Rosedale Survey. Answers and identity are kept apart by design. */
(function(){
'use strict';
var SURVEY_ID='rosedale-01', KEY='birch.rosedale01.survey', MIN_Q=10, MIN_SPLIT=25;
var API=typeof window.BIRCH_SURVEY_API==='string'&&window.BIRCH_SURVEY_API?window.BIRCH_SURVEY_API.replace(/\/+$/,''):null;
var calm=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;

var CH=[
{id:'money',n:'01',t:['Money &','Quiet Flex'],s:'Money',tease:'What everyone wonders over wine.',img:'objects',pos:'50% 50%'},
{id:'hedge',n:'02',t:['Behind','the Hedge'],s:'Hedge',tease:'How the houses actually run.',img:'home',pos:'40% 50%'},
{id:'table',n:'03',t:['Table &','Cellar'],s:'Table',tease:'What we are actually ordering.',img:'dinner',pos:'30% 50%'},
{id:'body',n:'04',t:['Body &','Ritual'],s:'Body',tease:'Sweat, sleep & the quiet obsession.',img:'pilates',pos:'50% 40%'},
{id:'after-nine',n:'05',t:['After','Nine'],s:'After Nine',tease:'Strictly 18+. Pull the curtains.',img:'couple',pos:'35% 50%'},
{id:'escapes',n:'06',t:['Escapes &','Status'],s:'Escapes',tease:'Where we vanish to on Fridays.',img:'spa',pos:'65% 50%'}
];
var Q=[
{id:'q1',c:0,q:'Honest annual household spend on home upgrades, landscaping & contractors?',a:'The second stone wall counts.',o:[['under_25k','Under $25k'],['25k_75k','$25k-$75k'],['75k_200k','$75k-$200k'],['200k_plus','$200k+'],['no_comment','No comment']]},
{id:'q2',c:0,q:'Paid above asking, or quietly off-market, for a street you refused to miss?',a:'Your agent will never know.',o:[['yes_zero_regrets','Yes, zero regrets'],['yes_check_comps','Yes, and I still check comps'],['almost','Almost pulled the trigger'],['never','Never, patience wins']]},
{id:'q3',c:0,q:'One monthly spend you refuse to defend to anyone?',a:'You do not have to start now.',o:[['trainer_pilates','Private trainer or Pilates'],['wine','Wine cellar & delivery'],['chef_housekeeping','Chef help & housekeeping'],['skin_beauty','Skin, facials & beauty'],['camps_tutors','Kids\u2019 camps & tutors']]},
{id:'q4',c:1,q:'Weekday alarm vs. when your feet actually hit the floor?',a:'We want the feet, not the alarm.',o:[['before_6','Before 6 AM'],['6_7','6-7 AM'],['7_8','7-8 AM'],['after_8','After 8 AM'],['dog','When the dog decides']]},
{id:'q5',c:1,q:'How many nights a week does someone else handle dinner?',a:'Delivery is someone else.',o:[['almost_never','Almost never, all us'],['1_2','1-2 nights'],['3_4','3-4 nights'],['most','Most nights'],['pass','Pass']]},
{id:'q6',c:1,q:'Biggest unspoken Rosedale crime?',a:'Self-incrimination is allowed.',o:[['contractor_convoys','Spring contractor convoys'],['yonge_hazards','Hazards on Yonge \u201cfor two minutes\u201d'],['basement_dig','Three-year dig for a basement gym'],['leaf_blowers','Leaf blowers before 8 AM']]},
{id:'q7',c:2,q:'Where do you vanish when you do not want to bump into half the neighbourhood?',a:'We will not send anyone after you.',o:[['west_of_avenue','A quiet booth west of Avenue'],['ossington_dundas','Ossington or Dundas West'],['yorkville_corner','Yorkville, back corner'],['home','Strictly dinner at home']]},
{id:'q8',c:2,q:'Honest weeknight open-bottle floor at home?',a:'A Tuesday bottle. Not the one for guests.',o:[['under_25','Under $25'],['25_45','$25-$45'],['45_80','$45-$80'],['80_plus','$80+'],['zero_proof','Zero proof lately']]},
{id:'q9',c:2,q:'One overrated local staple you would quietly trade out?',a:'Optional. Say it here instead of at school pickup.',w:160,ph:'No names needed, just the honest take...'},
{id:'q10',c:3,q:'Recovery ritual you are genuinely hooked on right now?',a:'The one you bring up unprompted.',o:[['sauna_plunge','Sauna & cold plunge'],['pilates_strength','Private Pilates or strength'],['longevity_labs','Longevity labs & tracking'],['sleep','Sleep above all else'],['wine_walk','Still just wine & a good walk']]},
{id:'q11',c:3,q:'What is tracking your sleep tonight?',a:'A spouse with opinions does not count.',o:[['oura','Oura Ring'],['whoop','WHOOP'],['watch','Apple Watch or Garmin'],['nothing','Nothing, I trust my mirror']]},
{id:'q12',c:3,q:'Real hours of sleep on a typical weeknight?',a:'Hours asleep. Not hours in bed.',o:[['under_6','Under 6'],['6_7','6-7'],['7_8','7-8'],['8_plus','8+'],['kids','Depends on the kids']]},
{id:'q13',c:4,q:'How often do you and your partner talk about something other than kids, logistics, or renovations after 9 PM?',a:'The tile samples are logistics.',o:[['almost_nightly','Almost nightly'],['weekly','Once or twice a week'],['weekends_away','Only on weekends away'],['rarely','Honestly? Rarely']]},
{id:'q14',c:4,q:'What is actually keeping you up past midnight more often?',a:'Nobody is reading over your shoulder. Check.',o:[['second_glass','Second glass & real conversation'],['scrolling','Scrolling in separate rooms'],['better_things','Better things than scrolling'],['work_email','Work email I swore I would skip']]},
{id:'q15',c:4,q:'Which neighbour confession at 10 PM would surprise you least?',a:'You already thought of someone.',o:[['separate_bedrooms','Separate bedrooms (and loving it)'],['edible','A weeknight edible over Pinot'],['hotel_night','Solo boutique hotel night for silence'],['still_obsessed','Still weirdly obsessed with their partner']]},
{id:'confession',c:4,extra:true,q:'One honest confession for the March Results Issue (no names, no streets).',a:'Optional. Deny everything later.',w:240,ph:'It was me who...'},
{id:'q16',c:5,q:'Where do you actually disappear to when winter breaks you?',a:'Where you go. Not where you say you go.',o:[['muskoka_georgian','Muskoka or Georgian Bay'],['collingwood_blue','Collingwood or Blue Mountain'],['pec_niagara','Prince Edward County or Niagara'],['south','South (Florida or Caribbean)'],['europe_ski','Europe or ski West']]},
{id:'q17',c:5,q:'One quiet luxury worth every single dollar?',a:'The one you would keep if the rest had to go.',o:[['in_home_massage','In-home massage or physio'],['tailor_organizer','A brilliant tailor or organizer'],['direct_flights','Direct flights & calm lounges'],['spa_north','Three nights north at a real spa']]},
{id:'q18',c:5,q:'Would you ever trade the driveway for a world-class Yonge mid-rise?',a:'Whisper it. The driveway can hear you.',o:[['eyeing','Already eyeing it'],['five_years','In five years, maybe'],['lock_leave','Only as a lock-and-leave'],['never','Never']]}
];
var CORE=Q.filter(function(q){return !q.extra});
var STEPS=[];Q.forEach(function(q,i){if(q.id==='q13')STEPS.push({gate:true,c:4});STEPS.push({q:q,c:q.c})});
var FIRST=CH.map(function(_,c){for(var i=0;i<STEPS.length;i++)if(STEPS[i].c===c)return i});

/* state */
function fresh(){return{answers:{},step:0,started:false,over18:false,profile:null,submitted:false,submissionId:null,unlocked:null}}
var S=fresh();
try{var raw=JSON.parse(localStorage.getItem(KEY)||'null');if(raw&&typeof raw==='object'&&raw.answers&&typeof raw.answers==='object'){S=Object.assign(fresh(),raw);S.step=Math.max(0,Math.min(STEPS.length-1,parseInt(S.step,10)||0))}}catch(e){}
function save(){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}}
function answered(q){var v=S.answers[q.id];return typeof v==='string'&&v.trim()!==''}
function count(){return CORE.filter(answered).length}
function uuid(){if(window.crypto&&crypto.randomUUID)return crypto.randomUUID();var b=new Uint8Array(16);crypto.getRandomValues(b);return Array.prototype.map.call(b,function(x){return('0'+x.toString(16)).slice(-2)}).join('')}

/* dom helpers: text only, never markup from data */
function el(tag,attrs){var n=document.createElement(tag),k;for(k in attrs||{}){var v=attrs[k];if(v===null||v===undefined||v===false)continue;if(k==='class')n.className=v;else if(k==='text')n.textContent=v;else if(k.slice(0,2)==='on')n.addEventListener(k.slice(2),v);else n.setAttribute(k,v===true?'':v)}
for(var i=2;i<arguments.length;i++){var c=arguments[i];if(c===null||c===undefined||c===false)continue;(Array.isArray(c)?c:[c]).forEach(function(x){if(x!==null&&x!==undefined&&x!==false)n.appendChild(typeof x==='string'?document.createTextNode(x):x)})}return n}
function arrow(){return el('span',{class:'ar','aria-hidden':'true',text:'\u2192'})}
function $(s){return document.querySelector(s)}
var toastT;function toast(m){var t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toastT);toastT=setTimeout(function(){t.classList.remove('on')},2600)}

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
  if(v==='hero')hero();if(v==='ask')ask();if(v==='review')review();if(v==='gate')gate();if(v==='results')results();
  if(v!=='ask')document.body.classList.remove('night');
  pills();progress();window.scrollTo(0,0);
  if(v!=='hero'){var h=main.querySelector('[data-focus]');if(h)h.focus({preventScroll:true})}
}
function route(){if(location.hash==='#how'&&view==='hero'){hero();pills();return}var h=location.hash.slice(1),c=CH.map(function(x){return x.id}).indexOf(h);
  if(c>-1){S.step=FIRST[c];S.started=true;save();show('ask',false)}
  else if(h==='survey')show('ask',false);else if(h==='review')show('review',false);else if(h==='unlock')show('gate',false);else if(h==='results')show('results',false);
  else show('hero',false)}
window.addEventListener('popstate',route);

function progress(){var p=view==='hero'?0:view==='ask'?(S.step+(STEPS[S.step].q&&answered(STEPS[S.step].q)?1:0))/STEPS.length:1;
  $('#bar span').style.transform='scaleX('+p+')';$('#bar').setAttribute('aria-valuenow',Math.round(p*100))}
function pills(){var nav=$('#pills');nav.textContent='';nav.hidden=view==='gate'||view==='results';
  CH.forEach(function(c,i){var qs=CORE.filter(function(q){return q.c===i}),done=qs.every(answered),cur=view==='ask'&&STEPS[S.step].c===i;
    nav.appendChild(el('button',{type:'button',class:'cp'+(done?' done':''),'aria-current':cur?'step':null,onclick:function(){jump(i)}},el('span',{class:'cpn',text:c.n}),el('span',{text:c.s}),done?el('span',{class:'sr',text:', complete'}):null))});
  var a=nav.querySelector('[aria-current]');if(a)nav.scrollLeft=a.offsetLeft-nav.clientWidth/2+a.clientWidth/2}
function jump(c){S.step=FIRST[c];S.started=true;save();show('ask')}

/* hero */
var tick;
function hero(){
  var b=$('#start-label');b.textContent=S.unlocked?'See your results':S.started&&count()?'Pick up where you left off':'Start the survey';
  $('#restart').hidden=!(S.started&&!(API&&S.submitted));
}
$('#start').addEventListener('click',function(){if(S.unlocked)return show('results');S.started=true;save();show('ask')});
$('#restart').addEventListener('click',function(){S=fresh();save();toast('Clean slate.');show('hero',false)});
$('#home').addEventListener('click',function(e){if(view!=='hero'){e.preventDefault();show('hero')}});
Array.prototype.forEach.call(document.querySelectorAll('[data-unlock]'),function(a){a.addEventListener('click',function(e){e.preventDefault();show(S.unlocked?'results':'gate')})});
Array.prototype.forEach.call(document.querySelectorAll('[data-ch]'),function(a){a.addEventListener('click',function(e){e.preventDefault();jump(+a.getAttribute('data-ch'))})});
if(!calm){var ws=document.querySelectorAll('.whisper'),wi=0;setInterval(function(){if(view!=='hero'||document.hidden)return;ws[wi].classList.remove('on');wi=(wi+1)%ws.length;ws[wi].classList.add('on')},3400)}

/* questions */
function go(d){clearTimeout(timer);var n=S.step+d;if(n<0)return show('hero');if(n>=STEPS.length)return show('review');S.step=n;save();ask();pills();progress();window.scrollTo(0,0);var h=main.querySelector('[data-focus]');if(h)h.focus({preventScroll:true})}
function pick(q,id){S.answers[q.id]=id;save();
  Array.prototype.forEach.call(main.querySelectorAll('.opt'),function(b){b.setAttribute('aria-pressed',b.dataset.id===id?'true':'false')});
  controls(q);pills();progress();clearTimeout(timer);var at=S.step;timer=setTimeout(function(){if(view==='ask'&&S.step===at)go(1)},calm?250:480)}
function controls(q){var n=$('#next'),s=$('#skip');if(!n)return;var ok=answered(q);n.disabled=!ok;s.hidden=ok}
function ask(){
  var st=STEPS[S.step],c=CH[st.c],q=st.q,night=st.c===4;
  if(q&&night&&!S.over18){S.step=FIRST[4];st=STEPS[S.step];q=null}
  document.body.classList.toggle('night',night);main.textContent='';
  var side=el('aside',{class:'side'},el('img',{src:'/editions/rosedale/01/assets/img/'+c.img+'.jpg',alt:'',style:'object-position:'+c.pos}),
    el('div',{class:'side-in'},el('div',{class:'side-n',text:c.n}),el('div',{class:'side-b'},el('div',{class:'side-t'},c.t[0]+' ',el('i',{text:c.t[1]})),el('p',{text:c.tease}))));
  var body;
  if(!q){body=el('div',{class:'qa'},el('div',{class:'qmeta'},el('span',{class:'k',text:'Strictly 18+'})),
    el('h1',{class:'qt big18','data-focus':true,tabindex:'-1'},'Pull the ',el('i',{text:'curtains.'})),
    el('p',{class:'aside',text:'Three questions about what happens after 9 PM, and one optional confession. Grown-ups only. Nothing here you could not say at a good dinner.'}),
    el('div',{class:'gate18'},el('button',{type:'button',class:'sbtn em',id:'over18',onclick:function(){S.over18=true;save();go(1)}},'I am 18 or older ',arrow()),
      el('button',{type:'button',class:'sbtn ghost',id:'skip18',onclick:function(){S.over18=false;['q13','q14','q15','confession'].forEach(function(k){delete S.answers[k]});S.step=FIRST[5];save();ask();pills();progress();main.querySelector('[data-focus]').focus({preventScroll:true})},text:'Skip to Escapes'})),
    el('div',{class:'ctl'},el('button',{type:'button',class:'tlk',id:'back',onclick:function(){go(-1)},text:'Back'})))}
  else{
    var num=CORE.indexOf(q);
    body=el('div',{class:'qa'},el('div',{class:'qmeta'},el('span',{class:'k',text:q.extra?'A confession':'Question '+(num+1)+' of 18'}),el('span',{class:'k mob',text:c.t.join(' ')})),
      el('h1',{class:'qt'+(q.q.length>85?' long':''),id:'qt','data-focus':true,tabindex:'-1',text:q.q}),el('p',{class:'aside',text:q.a}));
    if(q.o){body.appendChild(el('div',{class:'opts',role:'group','aria-labelledby':'qt'},q.o.map(function(o,i){
      return el('button',{type:'button',class:'opt','data-id':o[0],'aria-pressed':S.answers[q.id]===o[0]?'true':'false',style:'--i:'+i,onclick:function(){pick(q,o[0])}},el('span',{class:'kb','aria-hidden':'true',text:String(i+1)}),el('span',{class:'ol',text:o[1]}),el('span',{class:'tick','aria-hidden':'true'}))})))}
    else{var left=el('span',{class:'c',id:'left'}),ta=el('textarea',{maxlength:String(q.w),rows:'4',placeholder:q.ph,'aria-labelledby':'qt','aria-describedby':'left'});
      ta.value=S.answers[q.id]||'';var cnt=function(){left.textContent=(q.w-ta.value.length)+' characters left. Please leave out names and addresses.'};cnt();
      ta.addEventListener('input',function(){if(ta.value.trim())S.answers[q.id]=ta.value;else delete S.answers[q.id];save();cnt();controls(q);progress();pills()});
      body.appendChild(el('div',{class:'write'},ta,left))}
    body.appendChild(el('div',{class:'ctl'},el('button',{type:'button',class:'tlk',id:'back',onclick:function(){go(-1)},text:'Back'}),
      el('span',{class:'hint c'},q.o?'Keys 1-'+q.o.length+' to answer, arrows to move':''),
      el('button',{type:'button',class:'tlk',id:'skip',onclick:function(){go(1)},text:'Skip'}),
      el('button',{type:'button',class:'sbtn',id:'next',onclick:function(){go(1)}},'Next ',arrow())))}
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
    return el('button',{type:'button',class:'pp','data-id':p[0],'aria-pressed':S.profile===p[0]?'true':'false',onclick:function(e){S.profile=S.profile===p[0]?null:p[0];save();Array.prototype.forEach.call(prof.children,function(b){b.setAttribute('aria-pressed',b.dataset.id===S.profile?'true':'false')})},text:p[1]})}));
  main.appendChild(el('section',{class:'panel wrap rvgrid'},
    el('div',{},el('div',{class:'k',text:'Last page'}),el('h1',{class:'ph1','data-focus':true,tabindex:'-1'},n===18?'You told us ':'Well, that was ',el('i',{text:n===18?'everything.':'honest.'})),
      el('p',{class:'bign'},el('b',{text:String(n)}),' of 18 answered'),el('p',{class:'aside',text:n===18?'Not one skip. We are a little impressed.':'Skips are fine. Tap a chapter to fill in a gap.'}),
      el('div',{class:'profbox'},el('div',{class:'k',id:'pl'},'I am a ',el('span',{class:'opttag',text:'Optional'})),el('p',{class:'c',text:'Only used for the women and men split. It travels with your answers, never with your name.'}),prof),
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
    el('div',{class:'gbody'},el('div',{class:'k',text:count()?count()+' of 18 answered':'Already answered?'}),el('h1',{class:'ph1','data-focus':true,tabindex:'-1'},'Unlock ',el('i',{text:'the Results'})),
    el('p',{class:'aside',text:'Enter your details to view the neighbourhood breakdown. Tick the box to get the March Results Issue when it drops.'}),form)));
  var pc=form.postalCode;pc.addEventListener('blur',function(){var v=pc.value.toUpperCase().replace(/[\s-]/g,'');if(v.length===6)pc.value=v.slice(0,3)+' '+v.slice(3)});
  var busy=false;
  form.addEventListener('submit',function(e){e.preventDefault();if(busy)return;msg.textContent='';
    var fn=form.firstName.value.trim(),ln=form.lastName.value.trim(),em=form.email.value.trim(),p=pc.value.toUpperCase().replace(/[\s-]/g,''),bad=[];
    function fail(id,t){$('#'+id+'-e').textContent=t;$('#'+id).setAttribute('aria-invalid','true');bad.push(id)}
    if(!fn)fail('firstName','Your first name, please.');if(!MAIL.test(em))fail('email','That email does not look right.');if(!POST.test(p))fail('postalCode','Use a Canadian postal code, like M4W 1A1.');
    if(bad.length){$('#'+bad[0]).focus();return}
    var fsa=p.slice(0,3),done=function(tok){S.unlocked={firstName:fn,fsa:fsa,token:tok||null};save();show('results')};
    if(!API)return done();
    busy=true;btn.disabled=true;
    var first=Promise.resolve();
    if(!S.submitted&&Q.some(answered)){S.submissionId=S.submissionId||uuid();save();first=post('/submit',payload(fsa),'omit').then(function(){S.submitted=true;save()})}
    first.then(function(){return post('/unlock',{surveyId:SURVEY_ID,firstName:fn,lastName:ln,email:em,postalCode:p.slice(0,3)+' '+p.slice(3),optIn:opt.checked},'same-origin')})
      .then(function(r){done(r&&r.resultsToken)}).catch(function(){busy=false;btn.disabled=false;msg.textContent='That did not go through. Your answers are safe here. Please try again.'})});
}
/* the anonymous half: no name, no email, no full postal code */
function payload(fsa){var a={},w={};Q.forEach(function(q){if(!answered(q)||(q.c===4&&!S.over18))return;if(q.w)w[q.id]=S.answers[q.id].trim();else a[q.id]=S.answers[q.id]});
  return{surveyId:SURVEY_ID,version:1,submissionId:S.submissionId,postalPrefix:fsa==='M4W'||fsa==='M4T'?fsa:'Other',profile:S.profile||'undisclosed',answers:a,writeIns:w}}
function post(path,body,cred){return fetch(API+path,{method:'POST',headers:{'Content-Type':'application/json'},credentials:cred,referrerPolicy:'no-referrer',body:JSON.stringify(body)}).then(function(r){if(!r.ok)throw new Error('http '+r.status);return r.json().catch(function(){return{}})})}

/* results */
var filt='all',split='all',data=null,VIEWS=[['all','All'],['postal','M4W vs M4T'],['gender','Women vs Men']];
var SEG={all:[['all','All answers','e']],postal:[['M4W','M4W','e'],['M4T','M4T','b']],gender:[['woman','Women','e'],['man','Men','b']]};
function shape(s){for(var h=7,i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))>>>0;return 24+(h%64)}
function results(){
  var n=count(),u=S.unlocked,charts=el('div',{id:'charts'}),bar=el('div',{class:'rbar'});
  main.appendChild(el('section',{class:'wrap panel res'},
    el('div',{class:'rhead'},el('div',{class:'fsa'},el('span',{class:'k',text:'Your prefix'}),el('b',{text:u.fsa})),
      el('div',{},el('h1',{class:'ph1','data-focus':true,tabindex:'-1'},n?'Your survey ':'Results, ',el('i',{text:n?'is in.':'unlocked.'})),el('p',{class:'aside',text:n?'Thank you, '+u.firstName+'. '+n+' of 18 answered.':'Hello, '+u.firstName+'. Take the survey to pin your own answers here.'})),
      el('div',{class:'ract'},el('button',{type:'button',class:'sbtn em',id:'share',onclick:share,text:'Copy link to dare a neighbour'}),API&&S.submitted?null:el('button',{type:'button',class:'tlk',onclick:function(){n?show('review'):show('ask')},text:n?'Change my answers':'Take the survey'}))),
    API?null:el('div',{class:'sample',id:'sample'},el('p',{},el('b',{text:'Sample layout preview'}),' \u00b7 Real Rosedale results appear here live once Issue 01 opens and neighbours respond.'),
      el('details',{},el('summary',{text:'What you are looking at'}),el('p',{class:'c',text:'The striped bars are placeholder shapes, not survey data. Only your own pins are real. Live, a question opens once '+MIN_Q+' neighbours answer it, and a postal prefix or women and men split opens once '+MIN_SPLIT+' neighbours on each side do.'}))),
    bar,charts));
  function draw(){bar.textContent='';
    bar.appendChild(el('div',{class:'fp',role:'group','aria-label':'Chapter'},[['all','All']].concat(CH.map(function(c){return[c.id,c.s]})).map(function(f){return el('button',{type:'button',class:'pp','aria-pressed':filt===f[0]?'true':'false','data-f':f[0],onclick:function(){filt=f[0];draw();$('[data-f="'+f[0]+'"]').focus({preventScroll:true})},text:f[1]})})));
    bar.appendChild(el('div',{class:'vt',role:'group','aria-label':'Compare'},VIEWS.map(function(v){return el('button',{type:'button','aria-pressed':split===v[0]?'true':'false','data-v':v[0],onclick:function(){split=v[0];draw();$('[data-v="'+v[0]+'"]').focus({preventScroll:true})},text:v[1]})})));
    paint(charts)}
  draw();
  if(API){data=null;paint(charts);load(charts)}
}
function load(box){
  fetch(API+'/results',{credentials:'same-origin',referrerPolicy:'no-referrer',headers:S.unlocked.token?{Authorization:'Bearer '+S.unlocked.token}:{}})
  .then(function(r){if(r.status===401||r.status===403){S.unlocked=null;save();show('gate');return null}if(!r.ok)throw 0;return r.json()})
  .then(function(d){if(d===null)return;if(!d||typeof d.questions!=='object'||!d.questions)throw 0;data=d;if(view==='results')paint($('#charts'))})
  .catch(function(){if(view!=='results')return;var b=$('#charts');b.textContent='';b.appendChild(el('div',{class:'empty'},el('p',{class:'aside',text:'The results did not load.'}),el('button',{type:'button',class:'sbtn',onclick:function(){b.textContent='';paint(b);load(b)},text:'Try again'})))})
}
function seg(q,key){var d=data&&data.questions[q.id];if(!d)return null;var s=key==='all'?d.all:d.segments&&d.segments[key];var min=key==='all'?MIN_Q:MIN_SPLIT;
  if(!s||s.withheld||!s.options||!(s.n>=min))return null;return s}
function paint(box){
  box.textContent='';
  if(API&&!data){box.appendChild(el('p',{class:'aside empty',text:'Counting the neighbours...'}));return}
  CH.forEach(function(c,ci){
    if(filt!=='all'&&filt!==c.id)return;
    var g=el('div',{class:'cards'});
    if(ci===4&&!S.over18)g.appendChild(el('div',{class:'rcard curtain'},el('h3',{text:'Behind the curtain.'}),el('p',{class:'c',text:'This chapter is strictly 18+.'}),el('button',{type:'button',class:'sbtn em',id:'reveal18',onclick:function(){S.over18=true;save();paint(box)},text:'I am 18 or older'})));
    else Q.forEach(function(q){if(q.c===ci&&q.o)g.appendChild(card(q))});
    box.appendChild(el('section',{class:'rch','aria-label':c.t.join(' ')},el('div',{class:'rcht'},el('span',{text:c.n}),el('h2',{},c.t[0]+' ',el('i',{text:c.t[1]})),el('p',{text:c.tease})),g))});
  if(!calm)requestAnimationFrame(function(){requestAnimationFrame(function(){box.classList.add('lit')})});else box.classList.add('lit');
}
function card(q){
  var segs=SEG[split],mine=S.answers[q.id],live=!!API,got=segs.map(function(s){return live?seg(q,s[0]):null}),open=!live||got.every(Boolean);
  var k=el('article',{class:'rcard'},el('div',{class:'qno k',text:'Question '+q.id.slice(1)}),el('h3',{text:q.q}));
  if(segs.length>1)k.appendChild(el('div',{class:'leg'},segs.map(function(s){return el('span',{},el('i',{class:s[2]}),s[1])})));
  k.appendChild(el('ul',{class:'bars'+(live?'':' smp')},q.o.map(function(o){
    var me=mine===o[0];
    return el('li',{class:me?'me':''},el('div',{class:'bl2'},el('span',{text:o[1]}),me?el('span',{class:'you',text:'You'}):null),
      !open?null:segs.map(function(s,i){var pct=live?Math.round(100*(Number(got[i].options[o[0]])||0)/got[i].n):shape(q.id+s[0]+o[0]);
        return el('div',{class:'br'},el('div',{class:'trk'},el('span',{class:segs.length===1&&!me?'n':s[2],style:'--w:'+Math.max(0,Math.min(100,pct))+'%'})),live?el('b',{'aria-label':s[1]+' '+pct+' percent',text:pct+'%'}):null)}))})));
  k.appendChild(el('p',{class:'c foot2',text:!live?'Illustrative preview shape':open?segs.map(function(s,i){return s[1]+': '+got[i].n+' answers'}).join(' \u00b7 '):split==='all'?'Opens once '+MIN_Q+' neighbours answer.':'Opens once '+MIN_SPLIT+' neighbours on each side answer.'}));
  return k}
function share(){var u=location.origin+location.pathname,ok=function(){toast('Link copied. Choose your neighbour.')};
  function old(){var t=el('textarea',{style:'position:fixed;opacity:0'});t.value=u;document.body.appendChild(t);t.select();var y=false;try{y=document.execCommand('copy')}catch(e){}t.remove();y?ok():toast(u)}
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(u).then(ok,old);else old()}

$('#pvtop').hidden=!!API;
route();
})();
