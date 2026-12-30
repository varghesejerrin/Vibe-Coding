
(function(){
"use strict";
var $=function(id){return document.getElementById(id)};
function show(id){["loginView","deniedView","dashView","loading"].forEach(function(x){var el=$(x);el.hidden=x!==id;el.style.display=x===id?"":"none"})}
function money(n){var s=n<0?"-$":"$";return s+Math.abs(n).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})}
function cls(n){return n>=0?"pos":"neg"}
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
firebase.initializeApp(window.JJ_FIREBASE_CONFIG);
var auth=firebase.auth(), db=firebase.firestore();
function friendly(e){
  var c=(e&&e.code)||"";
  if(c==="auth/internal-error"||c==="auth/missing-initial-state")return "Sign-in was blocked by this browser. Open this page directly in Safari or Chrome (not inside another app), then tap Continue with Google.";
  if(c==="auth/popup-blocked")return "Google popup was blocked. Allow popups for this site, or open this page directly in Safari or Chrome and try again.";
  if(c==="auth/popup-closed-by-user"||c==="auth/cancelled-popup-request")return "Google sign-in was closed before finishing. Tap Continue with Google to try again.";
  if(c==="auth/unauthorized-domain")return "This domain is not authorized in Firebase Authentication settings.";
  if(c==="auth/operation-not-allowed")return "This sign-in method is not enabled in Firebase yet.";
  if(c==="auth/invalid-credential"||c==="auth/wrong-password"||c==="auth/user-not-found")return "Email or password is incorrect, or this email account was not created in Firebase.";
  return (e&&e.message)||"Sign-in failed.";
}
auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(function(){});
try{Object.keys(sessionStorage).forEach(function(k){if(k.indexOf("firebase:redirect")===0||k.indexOf("firebase:pendingRedirect")===0)sessionStorage.removeItem(k)})}catch(e){}
$("googleBtn").onclick=function(){
  var p=new firebase.auth.GoogleAuthProvider();p.setCustomParameters({prompt:"select_account"});
  $("loginMsg").textContent="Opening Google…";
  auth.signInWithPopup(p).catch(function(e){$("loginMsg").textContent=friendly(e)});
};
$("emailBtn").onclick=function(){
  var em=$("email").value.trim();
  if(!em||!$("password").value){$("loginMsg").textContent="Enter email and password.";return}
  $("loginMsg").textContent="Signing in…";
  auth.signInWithEmailAndPassword(em,$("password").value).catch(function(e){$("loginMsg").textContent=friendly(e)});
};
$("password").addEventListener("keydown",function(e){if(e.key==="Enter")$("emailBtn").click()});
$("logoutBtn").onclick=$("deniedLogout").onclick=function(){auth.signOut()};
var PEOPLE=[["varghesejerrinjoe@gmail.com","Jerrin"],["jobintv@gmail.com","Jobin"]],votesByEmail={},myEmail="",allRows=[],pendingVotes={};
/* PR42: set(merge) with dotted keys ("votes.SYM") writes a LITERAL field, not nested votes map.
   PR43: that legacy literal field also RESURRECTED cleared/changed votes — clear deleted only
   nested votes.SYM, and normalize let the stale literal overwrite the newer nested vote
   (sell -> clear -> buy showed sell again). Fixes: nested always wins over legacy, a legacy-only
   vote for the last cleared symbol is suppressed, and every write deletes BOTH the nested
   votes.SYM and the literal "votes.SYM" field (FieldPath with one segment = literal name). */
function normalizeVotes(d){var out={votes:{}},nested={},legacy={};if(!d)return out;
Object.keys(d).forEach(function(k){if(k==="votes"&&d.votes&&typeof d.votes==="object"){Object.keys(d.votes).forEach(function(sym){nested[sym]=d.votes[sym]})}
else if(k.indexOf("votes.")===0){legacy[k.slice(6)]=d[k]}else out[k]=d[k]});
Object.keys(legacy).forEach(function(sym){out.votes[sym]=legacy[sym]});
Object.keys(nested).forEach(function(sym){out.votes[sym]=nested[sym]});
/* legacy predates any nested write; if last action cleared this symbol and no nested vote
   exists, the legacy copy is the cleared vote — do not resurrect it */
if(out.lastVote==="clear"&&out.lastSym&&!nested[out.lastSym])delete out.votes[out.lastSym];
Object.keys(out.votes).forEach(function(sym){var v=out.votes[sym];if(!v||typeof v!=="object"||!v.vote)delete out.votes[sym];else v.vote=String(v.vote).toLowerCase()});
return out}
function writeVote(sym,value,lastVote,comment,fallback){var ref=db.collection("jj_votes").doc(myEmail);
var FP=firebase.firestore.FieldPath,del=firebase.firestore.FieldValue.delete();
return ref.update(new FP("votes",sym),value,new FP("votes."+sym),del,
"lastSym",sym,"lastVote",lastVote,"lastComment",comment,
"updatedAt",firebase.firestore.FieldValue.serverTimestamp())
.catch(function(e){if(e&&(e.code==="not-found"||/no document/i.test(e.message||""))){
fallback.updatedAt=firebase.firestore.FieldValue.serverTimestamp();return ref.set(fallback,{merge:true})}throw e})}
function voteIcon(v){return v==="buy"?"🟢 Buy":v==="sell"?"🔴 Sell":"—"}
var toastTimer=null;function toast(msg){var t=$("toast");if(!t)return;t.textContent=msg;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(function(){t.hidden=true},2600)}
function myVote(sym){var d=votesByEmail[myEmail];return d&&d.votes&&d.votes[sym]?d.votes[sym].vote:""}
function voteCell(sym){var mine=myVote(sym);var md=votesByEmail[myEmail];var myComment=md&&md.votes&&md.votes[sym]?(md.votes[sym].comment||""):"";
var who=PEOPLE.map(function(pe){var d=votesByEmail[pe[0]];var v=d&&d.votes&&d.votes[sym]?d.votes[sym]:null;return esc(pe[1]+": "+voteIcon(v?v.vote:"")+(v&&v.comment?" \u201c"+v.comment+"\u201d":""))}).join("<br>");
var pend=pendingVotes[sym]||"";var buyDis=mine==="sell",sellDis=mine==="buy";return "<td class='vote-cell'><div class='vote-actions'><button "+(buyDis?"disabled title='Clear Sell first (tap Sell again)' ":"title='"+(mine==="buy"?"Tap again to clear":"")+"' ")+"aria-pressed='"+(mine==="buy")+"' class='vote-btn buy"+(mine==="buy"?" on pressed":"")+(pend==="buy"?" saving":"")+(buyDis?" disabled":"")+"' data-vote='buy' data-sym='"+esc(sym)+"'>🟢 Buy</button><button "+(sellDis?"disabled title='Clear Buy first (tap Buy again)' ":"title='"+(mine==="sell"?"Tap again to clear":"")+"' ")+"aria-pressed='"+(mine==="sell")+"' class='vote-btn sell"+(mine==="sell"?" on pressed":"")+(pend==="sell"?" saving":"")+(sellDis?" disabled":"")+"' data-vote='sell' data-sym='"+esc(sym)+"'>🔴 Sell</button></div><div class='vote-comment'><input class='comment-input' data-sym='"+esc(sym)+"' maxlength='140' placeholder='Why? comment…' value='"+esc(myComment)+"'><button class='comment-save' data-sym='"+esc(sym)+"'>Save</button></div><span class='vote-who'>"+who+"</span></td>"}
function rowVoteClass(sym){var vs=PEOPLE.map(function(pe){var d=votesByEmail[pe[0]];return d&&d.votes&&d.votes[sym]?d.votes[sym].vote:""}).filter(Boolean);
if(vs.length===2&&vs[0]==="buy"&&vs[1]==="buy")return "vote-both-buy";
if(vs.length===2&&vs[0]==="sell"&&vs[1]==="sell")return "vote-both-sell";
if(vs.length===1&&vs[0]==="buy")return "vote-one-buy";
if(vs.length===1&&vs[0]==="sell")return "vote-one-sell";
if(vs.length===2)return "vote-split";
return "vote-none"}
function renderRows(el,rows){el.innerHTML=rows.map(function(r){return "<tr class='"+rowVoteClass(r.sym)+"'><td>"+esc(r.sym)+"</td><td>"+Number(r.qty).toFixed(3)+"</td><td>"+money(r.avg)+"</td><td>"+money(r.price)+"</td><td>"+money(r.val)+"</td><td class='"+cls(r.pl)+"'>"+money(r.pl)+"</td>"+voteCell(r.sym)+"</tr>"}).join("")}
function rerenderVotes(){if(!allRows.length)return;var ae=document.activeElement;if(ae&&ae.classList&&ae.classList.contains("comment-input"))return;renderRows($("jRows"),allRows.filter(function(r){return r.own==="J"}));renderRows($("jjRows"),allRows.filter(function(r){return r.own==="JJ"}))}
function clearVote(sym){
if(votesByEmail[myEmail]&&votesByEmail[myEmail].votes)delete votesByEmail[myEmail].votes[sym];if(votesByEmail[myEmail]){votesByEmail[myEmail].lastSym=sym;votesByEmail[myEmail].lastVote="clear";votesByEmail[myEmail].lastComment=""}pendingVotes[sym]="clear";toast("Clearing "+sym+" vote…");if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();rerenderVotes();
writeVote(sym,firebase.firestore.FieldValue.delete(),"clear","",{lastSym:sym,lastVote:"clear",lastComment:""}).then(function(){delete pendingVotes[sym];toast("Cleared "+sym+" vote");rerenderVotes()}).catch(function(err){delete pendingVotes[sym];rerenderVotes();toast("Vote not cleared");$("dashMsg").textContent="Vote not cleared — publish updated Firestore rules (jj_votes). "+err.message})}
function saveVote(sym,vote,keep){if(!keep&&myVote(sym)===vote){clearVote(sym);return}if(!keep&&myVote(sym)&&myVote(sym)!==vote)return;var inp=document.querySelector(".comment-input[data-sym='"+sym+"']");var comment=inp?inp.value.trim().slice(0,140):"";
var voteObj={vote:vote,comment:comment,at:new Date().toISOString()};
if(!votesByEmail[myEmail])votesByEmail[myEmail]={votes:{}};if(!votesByEmail[myEmail].votes)votesByEmail[myEmail].votes={};votesByEmail[myEmail].votes[sym]=voteObj;votesByEmail[myEmail].lastSym=sym;votesByEmail[myEmail].lastVote=vote;votesByEmail[myEmail].lastComment=comment;pendingVotes[sym]=vote;toast("Saving "+sym+" "+voteIcon(vote)+"…");if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();rerenderVotes();
writeVote(sym,voteObj,vote,comment,{votes:(function(){var v={};v[sym]=voteObj;return v})(),lastSym:sym,lastVote:vote,lastComment:comment}).then(function(){delete pendingVotes[sym];toast("Saved "+sym+" "+voteIcon(vote));rerenderVotes()}).catch(function(err){delete pendingVotes[sym];rerenderVotes();toast("Vote not saved");$("dashMsg").textContent="Vote not saved — publish updated Firestore rules (jj_votes). "+err.message})}
document.addEventListener("click",function(e){if(!myEmail)return;
var cs=e.target.closest?e.target.closest(".comment-save"):null;
if(cs){var s2=cs.getAttribute("data-sym");saveVote(s2,myVote(s2)||"buy",true);return}
var b=e.target.closest?e.target.closest(".vote-btn"):null;if(!b||b.disabled)return;saveVote(b.getAttribute("data-sym"),b.getAttribute("data-vote"))});
var votesUnsub=null;
function watchVotes(seq){if(votesUnsub)votesUnsub();votesUnsub=db.collection("jj_votes").onSnapshot(function(snap){if(seq!==authSeq)return;var localMine=votesByEmail[myEmail];votesByEmail={};snap.forEach(function(doc){votesByEmail[doc.id.toLowerCase()]=normalizeVotes(doc.data())});
/* keep optimistic vote/color until server snapshot confirms it */
Object.keys(pendingVotes).forEach(function(sym){if(!votesByEmail[myEmail])votesByEmail[myEmail]={votes:{}};if(!votesByEmail[myEmail].votes)votesByEmail[myEmail].votes={};
if(pendingVotes[sym]==="clear")delete votesByEmail[myEmail].votes[sym];
else if(localMine&&localMine.votes&&localMine.votes[sym])votesByEmail[myEmail].votes[sym]=localMine.votes[sym]});
var other=PEOPLE.filter(function(pe){return pe[0]!==myEmail})[0];var od=other?votesByEmail[other[0]]:null;
if(od&&od.lastSym){var seen="";try{seen=localStorage.getItem("jjSeenVote:"+myEmail)||""}catch(e){}
var stamp=od.updatedAt&&od.updatedAt.toMillis?String(od.updatedAt.toMillis()):(od.votes&&od.votes[od.lastSym]?od.votes[od.lastSym].at:"");
var key=od.lastSym+":"+od.lastVote+":"+stamp;
$("voteBanner").hidden=false;$("voteBanner").textContent=(seen===key?"🔔 ":"🔔 New vote · ")+other[1]+(od.lastVote==="clear"?" cleared vote on ":" feels "+voteIcon(od.lastVote)+" on ")+od.lastSym+(od.lastComment?" \u201c"+od.lastComment+"\u201d":"");
try{localStorage.setItem("jjSeenVote:"+myEmail,key)}catch(e){}}
rerenderVotes()},function(err){$("dashMsg").textContent="Votes unavailable — publish updated Firestore rules (jj_votes). "+err.message})}
function card(label,value,pl,sub){return "<article class='card'><div class='label'>"+label+"</div><div class='big'>"+money(value)+"</div><div class='"+cls(pl)+"'>"+money(pl)+" profit</div>"+(sub?"<div class='muted'>"+sub+"</div>":"")+"</article>"}

function renderDashboard(rows,label){
    var j=rows.filter(function(r){return r.own==="J"}),jj=rows.filter(function(r){return r.own==="JJ"});
    var sum=function(a,k){return a.reduce(function(s,r){return s+Number(r[k]||0)},0)};
    var jv=sum(j,"val"),jp=sum(j,"pl"),mv=sum(jj,"val"),mp=sum(jj,"pl");
    var costOf=function(a){return a.reduce(function(s,r){return s+(r.cost!=null?Number(r.cost):Number(r.qty||0)*Number(r.avg||0))},0)};
    var jc=costOf(j),mc=costOf(jj);
    var isJobin=myEmail===PEOPLE[1][0];
    var shareCard=isJobin
      ?card("Jobin share",jv+mv/2,jp+mp/2,"Jobin stocks + half mutual · invested "+money(jc+mc/2))
      :card("Jerrin share",mv/2,mp/2,"Half mutual · invested "+money(mc/2));
    $("cards").innerHTML=card("Total investment",jc+mc,jp+mp,"Current value "+money(jv+mv))+shareCard;
    $("jTotal").innerHTML=money(jv)+" · <span class='"+cls(jp)+"'>"+money(jp)+"</span>";
    $("jjTotal").innerHTML=money(mv)+" · <span class='"+cls(mp)+"'>"+money(mp)+"</span>";
    allRows=rows;renderRows($("jRows"),j);renderRows($("jjRows"),jj);
    $("updated").textContent=label||"";show("dashView");
}
function fetchTimeout(url,ms){var c=("AbortController" in window)?new AbortController():null;var t=c?setTimeout(function(){c.abort()},ms):null;
  return fetch(url,c?{signal:c.signal}:{}).then(function(r){if(t)clearTimeout(t);if(!r.ok)throw new Error("HTTP "+r.status);return r}).catch(function(e){if(t)clearTimeout(t);throw e})}
function applyPrice(r,price){price=Number(price);if(!isFinite(price)||price<=0)return false;
  r.price=price;r.val=Number(r.qty)*price;var cost=(r.cost!=null?Number(r.cost):Number(r.qty)*Number(r.avg));r.cost=cost;r.pl=r.val-cost;
  if(r.prev!=null&&isFinite(Number(r.prev)))r.day=Number(r.qty)*(price-Number(r.prev));return true}
function updateLivePrices(rows){
  var crypto={BTC:"bitcoin",DOGE:"dogecoin",SHIB:"shiba-inu"};
  var eq=rows.filter(function(r){return !crypto[r.sym]&&/^[A-Z.]{1,6}$/.test(r.sym)});
  var jobs=[],updated=0;
  if(eq.length){
    var syms=eq.map(function(r){return r.sym.toLowerCase().replace(".","-")+".us"}).join(",");
    var stooq="https://stooq.com/q/l/?s="+encodeURIComponent(syms)+"&f=sd2t2ohlcv&h&e=csv";
    // Stooq sends no CORS header; allorigins proxy adds it. Only tickers are sent, no amounts.
    jobs.push(fetchTimeout("https://api.allorigins.win/raw?url="+encodeURIComponent(stooq),12000)
      .then(function(r){return r.text()}).then(function(csv){
        var bySym={};eq.forEach(function(r){bySym[r.sym]=r});
        csv.trim().split(/\r?\n/).slice(1).forEach(function(line){var f=line.split(",");
          var sym=(f[0]||"").replace(/\.US$/i,"").replace("-",".").toUpperCase();
          if(bySym[sym]&&applyPrice(bySym[sym],f[6]))updated++});
      }).catch(function(){}));
  }
  var held=rows.filter(function(r){return crypto[r.sym]});
  if(held.length){
    var ids=held.map(function(r){return crypto[r.sym]}).join(",");
    jobs.push(fetchTimeout("https://api.coingecko.com/api/v3/simple/price?ids="+ids+"&vs_currencies=usd",12000)
      .then(function(r){return r.json()}).then(function(j){
        held.forEach(function(r){var q=j[crypto[r.sym]];if(q&&applyPrice(r,q.usd))updated++});
      }).catch(function(){}));
  }
  return Promise.all(jobs).then(function(){return updated});
}
function loadData(seq,live){
  var btn=$("refreshBtn");if(btn){btn.disabled=true;btn.textContent="↻ Refreshing…"}
  if(live)$("refreshMsg").textContent="Reloading saved data, then live prices…";
  return db.collection("jj_dashboard").doc("current").get().then(function(doc){if(seq!==authSeq)return;
    if(!doc.exists){show("dashView");$("dashMsg").textContent="No data seeded yet. See SETUP.md.";return}
    var d=doc.data(),rows=d.rows||[];
    if((!rows||!rows.length)&&d.rowsJson){
      try{var parsed=JSON.parse(d.rowsJson);rows=Array.isArray(parsed)?parsed:(parsed.rows||[]);if(!d.updatedAt&&parsed.updatedAt)d.updatedAt=parsed.updatedAt;}
      catch(e){show("dashView");$("dashMsg").textContent="Seed data rowsJson is not valid JSON.";return}
    }
    rows=rows.map(function(r){return Object.assign({},r)});
    var baseLabel=d.updatedAt?("Saved data updated "+d.updatedAt):"Saved data";
    if(!live){renderDashboard(rows,baseLabel);return}
    return updateLivePrices(rows).then(function(n){if(seq!==authSeq)return;
      var now=new Date().toLocaleString();
      if(n>0){renderDashboard(rows,"Live prices refreshed "+now+" · "+n+"/"+rows.length+" updated · "+baseLabel);
        $("refreshMsg").textContent="✓ Values updated just now."}
      else{renderDashboard(rows,baseLabel);
        $("refreshMsg").textContent="Live prices unavailable right now — showing saved Firestore values."}
    });
  }).catch(function(e){if(seq!==authSeq)return;show("dashView");$("dashMsg").textContent="Could not load data: "+e.message;
    if(live)$("refreshMsg").textContent="Refresh failed — values unchanged."})
  .then(function(){if(btn){btn.disabled=false;btn.textContent="↻ Refresh values"}});
}
$("refreshBtn").onclick=function(){if(myEmail)loadData(authSeq,true)};
var authSeq=0;
auth.onAuthStateChanged(function(user){var seq=++authSeq;
  if(!user){$("userBox").hidden=true;show("loginView");return}
  var email=(user.email||"").trim().toLowerCase();
  var allowed=(window.JJ_ALLOWED_EMAILS||[]).map(function(e){return String(e).trim().toLowerCase()});
  if(!user.emailVerified||allowed.indexOf(email)<0){$("userBox").hidden=true;$("deniedMsg").textContent=(email||"No email")+(user.emailVerified?"":" · email not verified");show("deniedView");return}
  $("userEmail").textContent=email;myEmail=email;watchVotes(seq);$("userBox").hidden=false;show("loading");loadData(seq,false);
});
})();
