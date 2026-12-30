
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
var PEOPLE=[["varghesejerrinjoe@gmail.com","Jerrin"],["jobintv@gmail.com","Jobin"]],votesByEmail={},myEmail="",allRows=[];
function voteIcon(v){return v==="buy"?"🟢 Buy":v==="sell"?"🔴 Sell":"—"}
function myVote(sym){var d=votesByEmail[myEmail];return d&&d.votes&&d.votes[sym]?d.votes[sym].vote:""}
function voteCell(sym){var mine=myVote(sym);var md=votesByEmail[myEmail];var myComment=md&&md.votes&&md.votes[sym]?(md.votes[sym].comment||""):"";
var who=PEOPLE.map(function(pe){var d=votesByEmail[pe[0]];var v=d&&d.votes&&d.votes[sym]?d.votes[sym]:null;return esc(pe[1]+": "+voteIcon(v?v.vote:"")+(v&&v.comment?" \u201c"+v.comment+"\u201d":""))}).join("<br>");
return "<td class='vote-cell'><button class='vote-btn buy"+(mine==="buy"?" on":"")+"' data-vote='buy' data-sym='"+esc(sym)+"'>🟢 Buy</button><button class='vote-btn sell"+(mine==="sell"?" on":"")+"' data-vote='sell' data-sym='"+esc(sym)+"'>🔴 Sell</button><div class='vote-comment'><input class='comment-input' data-sym='"+esc(sym)+"' maxlength='140' placeholder='Why? comment…' value='"+esc(myComment)+"'><button class='comment-save' data-sym='"+esc(sym)+"'>Save</button></div><span class='vote-who'>"+who+"</span></td>"}
function renderRows(el,rows){el.innerHTML=rows.map(function(r){return "<tr><td>"+esc(r.sym)+"</td><td>"+Number(r.qty).toFixed(3)+"</td><td>"+money(r.avg)+"</td><td>"+money(r.price)+"</td><td>"+money(r.val)+"</td><td class='"+cls(r.pl)+"'>"+money(r.pl)+"</td>"+voteCell(r.sym)+"</tr>"}).join("")}
function rerenderVotes(){if(!allRows.length)return;var ae=document.activeElement;if(ae&&ae.classList&&ae.classList.contains("comment-input"))return;renderRows($("jRows"),allRows.filter(function(r){return r.own==="J"}));renderRows($("jjRows"),allRows.filter(function(r){return r.own==="JJ"}))}
function saveVote(sym,vote){var inp=document.querySelector(".comment-input[data-sym='"+sym+"']");var comment=inp?inp.value.trim().slice(0,140):"";
var upd={};upd["votes."+sym]={vote:vote,comment:comment,at:new Date().toISOString()};upd.lastSym=sym;upd.lastVote=vote;upd.lastComment=comment;upd.updatedAt=firebase.firestore.FieldValue.serverTimestamp();
db.collection("jj_votes").doc(myEmail).set(upd,{merge:true}).catch(function(err){$("dashMsg").textContent="Vote not saved — publish updated Firestore rules (jj_votes). "+err.message})}
document.addEventListener("click",function(e){if(!myEmail)return;
var cs=e.target.closest?e.target.closest(".comment-save"):null;
if(cs){var s2=cs.getAttribute("data-sym");saveVote(s2,myVote(s2)||"buy");return}
var b=e.target.closest?e.target.closest(".vote-btn"):null;if(!b)return;saveVote(b.getAttribute("data-sym"),b.getAttribute("data-vote"));return;
var sym=b.getAttribute("data-sym"),vote=b.getAttribute("data-vote");
var upd={};upd["votes."+sym]={vote:vote,at:new Date().toISOString()};upd.lastSym=sym;upd.lastVote=vote;upd.updatedAt=firebase.firestore.FieldValue.serverTimestamp();
db.collection("jj_votes").doc(myEmail).set(upd,{merge:true}).catch(function(err){$("dashMsg").textContent="Vote not saved — publish updated Firestore rules (jj_votes). "+err.message})});
var votesUnsub=null;
function watchVotes(seq){if(votesUnsub)votesUnsub();votesUnsub=db.collection("jj_votes").onSnapshot(function(snap){if(seq!==authSeq)return;votesByEmail={};snap.forEach(function(doc){votesByEmail[doc.id.toLowerCase()]=doc.data()});
var other=PEOPLE.filter(function(pe){return pe[0]!==myEmail})[0];var od=other?votesByEmail[other[0]]:null;
if(od&&od.lastSym){var seen="";try{seen=localStorage.getItem("jjSeenVote:"+myEmail)||""}catch(e){}
var stamp=od.updatedAt&&od.updatedAt.toMillis?String(od.updatedAt.toMillis()):(od.votes&&od.votes[od.lastSym]?od.votes[od.lastSym].at:"");
var key=od.lastSym+":"+od.lastVote+":"+stamp;
$("voteBanner").hidden=false;$("voteBanner").textContent=(seen===key?"🔔 ":"🔔 New vote · ")+other[1]+" feels "+voteIcon(od.lastVote)+" on "+od.lastSym+(od.lastComment?" \u201c"+od.lastComment+"\u201d":"");
try{localStorage.setItem("jjSeenVote:"+myEmail,key)}catch(e){}}
rerenderVotes()},function(err){$("dashMsg").textContent="Votes unavailable — publish updated Firestore rules (jj_votes). "+err.message})}
function card(label,value,pl){return "<article class='card'><div class='label'>"+label+"</div><div class='big'>"+money(value)+"</div><div class='"+cls(pl)+"'>"+money(pl)+" profit</div></article>"}
var authSeq=0;
auth.onAuthStateChanged(function(user){var seq=++authSeq;
  if(!user){$("userBox").hidden=true;show("loginView");return}
  var email=(user.email||"").trim().toLowerCase();
  var allowed=(window.JJ_ALLOWED_EMAILS||[]).map(function(e){return String(e).trim().toLowerCase()});
  if(!user.emailVerified||allowed.indexOf(email)<0){$("userBox").hidden=true;$("deniedMsg").textContent=(email||"No email")+(user.emailVerified?"":" · email not verified");show("deniedView");return}
  $("userEmail").textContent=email;myEmail=email;watchVotes(seq);$("userBox").hidden=false;show("loading");
  db.collection("jj_dashboard").doc("current").get().then(function(doc){if(seq!==authSeq)return;
    if(!doc.exists){show("dashView");$("dashMsg").textContent="No data seeded yet. See SETUP.md.";return}
    var d=doc.data(),rows=d.rows||[];
    if((!rows||!rows.length)&&d.rowsJson){
      try{var parsed=JSON.parse(d.rowsJson);rows=Array.isArray(parsed)?parsed:(parsed.rows||[]);if(!d.updatedAt&&parsed.updatedAt)d.updatedAt=parsed.updatedAt;}
      catch(e){show("dashView");$("dashMsg").textContent="Seed data rowsJson is not valid JSON.";return}
    }
    var j=rows.filter(function(r){return r.own==="J"}),jj=rows.filter(function(r){return r.own==="JJ"});
    var sum=function(a,k){return a.reduce(function(s,r){return s+Number(r[k]||0)},0)};
    var jv=sum(j,"val"),jp=sum(j,"pl"),mv=sum(jj,"val"),mp=sum(jj,"pl");
    $("cards").innerHTML=card("Jerrin total",mv/2,mp/2)+card("Jobin total",jv+mv/2,jp+mp/2)+card("Jobin only",jv,jp)+card("Mutual · 50/50",mv,mp);
    $("jTotal").innerHTML=money(jv)+" · <span class='"+cls(jp)+"'>"+money(jp)+"</span>";
    $("jjTotal").innerHTML=money(mv)+" · <span class='"+cls(mp)+"'>"+money(mp)+"</span>";
    allRows=rows;renderRows($("jRows"),j);renderRows($("jjRows"),jj);
    $("updated").textContent=d.updatedAt?("Updated "+d.updatedAt):"";
    show("dashView");
  }).catch(function(e){if(seq!==authSeq)return;show("dashView");$("dashMsg").textContent="Could not load data: "+e.message});
});
})();
