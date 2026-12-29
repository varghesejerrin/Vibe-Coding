
(function(){
"use strict";
var $=function(id){return document.getElementById(id)};
function show(id){["loginView","deniedView","dashView","loading"].forEach(function(x){$(x).hidden=x!==id})}
function money(n){var s=n<0?"-$":"$";return s+Math.abs(n).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})}
function cls(n){return n>=0?"pos":"neg"}
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
firebase.initializeApp(window.JJ_FIREBASE_CONFIG);
var auth=firebase.auth(), db=firebase.firestore();
$("googleBtn").onclick=function(){var p=new firebase.auth.GoogleAuthProvider();p.setCustomParameters({prompt:"select_account"});auth.signInWithPopup(p).catch(function(e){$("loginMsg").textContent=e.message})};
$("emailBtn").onclick=function(){auth.signInWithEmailAndPassword($("email").value.trim(),$("password").value).catch(function(e){$("loginMsg").textContent=e.message})};
$("password").addEventListener("keydown",function(e){if(e.key==="Enter")$("emailBtn").click()});
$("logoutBtn").onclick=$("deniedLogout").onclick=function(){auth.signOut()};
function renderRows(el,rows){el.innerHTML=rows.map(function(r){return "<tr><td>"+esc(r.sym)+"</td><td>"+Number(r.qty).toFixed(3)+"</td><td>"+money(r.avg)+"</td><td>"+money(r.price)+"</td><td>"+money(r.val)+"</td><td class='"+cls(r.pl)+"'>"+money(r.pl)+"</td></tr>"}).join("")}
function card(label,value,pl){return "<article class='card'><div class='label'>"+label+"</div><div class='big'>"+money(value)+"</div><div class='"+cls(pl)+"'>"+money(pl)+" profit</div></article>"}
auth.onAuthStateChanged(function(user){
  if(!user){$("userBox").hidden=true;show("loginView");return}
  var email=(user.email||"").toLowerCase();
  if(!user.emailVerified||window.JJ_ALLOWED_EMAILS.indexOf(email)<0){$("userBox").hidden=true;show("deniedView");return}
  $("userEmail").textContent=email;$("userBox").hidden=false;show("loading");
  db.collection("jj_dashboard").doc("current").get().then(function(doc){
    if(!doc.exists){show("dashView");$("dashMsg").textContent="No data seeded yet. See SETUP.md.";return}
    var d=doc.data(),rows=d.rows||[];
    var j=rows.filter(function(r){return r.own==="J"}),jj=rows.filter(function(r){return r.own==="JJ"});
    var sum=function(a,k){return a.reduce(function(s,r){return s+Number(r[k]||0)},0)};
    var jv=sum(j,"val"),jp=sum(j,"pl"),mv=sum(jj,"val"),mp=sum(jj,"pl");
    $("cards").innerHTML=card("Jobin total",jv+mv/2,jp+mp/2)+card("Jerrin · half mutual",mv/2,mp/2)+card("Jobin only",jv,jp)+card("Mutual · 50/50",mv,mp);
    $("jTotal").innerHTML=money(jv)+" · <span class='"+cls(jp)+"'>"+money(jp)+"</span>";
    $("jjTotal").innerHTML=money(mv)+" · <span class='"+cls(mp)+"'>"+money(mp)+"</span>";
    renderRows($("jRows"),j);renderRows($("jjRows"),jj);
    $("updated").textContent=d.updatedAt?("Updated "+d.updatedAt):"";
    show("dashView");
  }).catch(function(e){show("dashView");$("dashMsg").textContent="Could not load data: "+e.message});
});
})();
