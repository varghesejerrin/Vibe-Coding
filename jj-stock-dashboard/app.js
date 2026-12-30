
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
function renderRows(el,rows){el.innerHTML=rows.map(function(r){return "<tr><td>"+esc(r.sym)+"</td><td>"+Number(r.qty).toFixed(3)+"</td><td>"+money(r.avg)+"</td><td>"+money(r.price)+"</td><td>"+money(r.val)+"</td><td class='"+cls(r.pl)+"'>"+money(r.pl)+"</td></tr>"}).join("")}
function card(label,value,pl){return "<article class='card'><div class='label'>"+label+"</div><div class='big'>"+money(value)+"</div><div class='"+cls(pl)+"'>"+money(pl)+" profit</div></article>"}
var authSeq=0;
auth.onAuthStateChanged(function(user){var seq=++authSeq;
  if(!user){$("userBox").hidden=true;show("loginView");return}
  var email=(user.email||"").trim().toLowerCase();
  var allowed=(window.JJ_ALLOWED_EMAILS||[]).map(function(e){return String(e).trim().toLowerCase()});
  if(!user.emailVerified||allowed.indexOf(email)<0){$("userBox").hidden=true;$("deniedMsg").textContent=(email||"No email")+(user.emailVerified?"":" · email not verified");show("deniedView");return}
  $("userEmail").textContent=email;$("userBox").hidden=false;show("loading");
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
    $("cards").innerHTML=card("Jobin total",jv+mv/2,jp+mp/2)+card("Jerrin · half mutual",mv/2,mp/2)+card("Jobin only",jv,jp)+card("Mutual · 50/50",mv,mp);
    $("jTotal").innerHTML=money(jv)+" · <span class='"+cls(jp)+"'>"+money(jp)+"</span>";
    $("jjTotal").innerHTML=money(mv)+" · <span class='"+cls(mp)+"'>"+money(mp)+"</span>";
    renderRows($("jRows"),j);renderRows($("jjRows"),jj);
    $("updated").textContent=d.updatedAt?("Updated "+d.updatedAt):"";
    show("dashView");
  }).catch(function(e){if(seq!==authSeq)return;show("dashView");$("dashMsg").textContent="Could not load data: "+e.message});
});
})();
