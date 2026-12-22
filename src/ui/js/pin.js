/* Code PIN et écran de verrouillage (docs/utilisateurs-et-pin.md). */
"use strict";

/* ─── Helpers PIN OTP (4 cases separees) ─── */
function _wirePinDigits() {
  const boxes = document.querySelectorAll(".pin-digit");
  boxes.forEach((b, i) => {
    b.value = "";
    b.oninput = () => {
      const v = b.value.replace(/\D/g, "").slice(-1);
      b.value = v;
      if (v && i < boxes.length - 1) boxes[i + 1].focus();
    };
    b.onkeydown = (e) => {
      if (e.key === "Backspace" && !b.value && i > 0) {
        boxes[i - 1].focus();
        boxes[i - 1].value = "";
        e.preventDefault();
      } else if (e.key === "ArrowLeft" && i > 0) {
        boxes[i - 1].focus();
      } else if (e.key === "ArrowRight" && i < boxes.length - 1) {
        boxes[i + 1].focus();
      }
    };
    b.onpaste = (e) => {
      const txt = (e.clipboardData || window.clipboardData).getData("text").replace(/\D/g, "");
      if (txt.length >= 4) {
        boxes.forEach((bx, k) => bx.value = txt[k] || "");
        boxes[3].focus();
        e.preventDefault();
      }
    };
  });
}

function getPinDigits() {
  const boxes = document.querySelectorAll(".pin-digit");
  return Array.from(boxes).map(b => b.value).join("");
}

function clearPinDigits() {
  const boxes = document.querySelectorAll(".pin-digit");
  boxes.forEach(b => b.value = "");
  if (boxes[0]) boxes[0].focus();
}

async function disablePinNow() {
  if (!(await confirmer("Désactiver le code PIN ?", { texte: "Il ne sera plus demandé à l'ouverture.", ok: "Désactiver" }))) return;
  const cur = await _askCurrentPin();
  if (cur === null) return;
  const ok = await _setPinServer("", null, cur);
  if (ok) {
    showToastModern("PIN désactivé", "ok");
    clearPinDigits();
    const st = document.getElementById("cfg-pin-state");
    if (st) st.textContent = "Aucun PIN";
    const btn = document.getElementById("btn-disable-pin");
    if (btn) btn.style.display = "none";
  }
}

/* ─── PIN via endpoints HTTP /pin/* ───
   Chaque utilisateur a SON code : les endpoints acceptent ?user=<slug>,
   et sans ce parametre ils repondent pour l'utilisateur actif. */

function _pinUserQS(slug) { return slug ? "&user=" + encodeURIComponent(slug) : ""; }

async function _isPinRequired(slug) {
  try {
    const r = await fetch(`http://127.0.0.1:${_PEA_PORT}/pin/required?t=` + Date.now() + _pinUserQS(slug), {cache: "no-store"});
    if (!r.ok) return false;
    const d = await r.json();
    return !!d.required;
  } catch (e) { return false; }
}

/* Le serveur ralentit chaque essai et bloque apres 10 echecs : on remonte
   le compte a rebours plutot que de laisser croire a un mauvais code. */
let _pinLockedFor = 0;

async function _verifyPin(pin, slug) {
  try {
    const r = await fetch(`http://127.0.0.1:${_PEA_PORT}/pin/check?pin=` + encodeURIComponent(pin) + "&t=" + Date.now() + _pinUserQS(slug), {cache: "no-store"});
    const d = await r.json().catch(() => ({}));
    _pinLockedFor = d.lockedFor || 0;
    if (!r.ok) return false;
    return !!d.match;
  } catch (e) { return false; }
}

/* Changer ou retirer un PIN existant demande l'ancien : le serveur refuse
   sinon (403 + needOld). Poser un premier PIN reste libre. */
async function _setPinServer(pin, slug, oldPin) {
  try {
    const qs = `http://127.0.0.1:${_PEA_PORT}/pin/set?pin=` + encodeURIComponent(pin)
             + "&old=" + encodeURIComponent(oldPin || "")
             + "&t=" + Date.now() + _pinUserQS(slug);
    const r = await fetch(qs, {cache: "no-store"});
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (d.needOld) showToastModern("Code actuel incorrect", "err");
      else if (r.status === 429) showToastModern(d.error || "Trop d'essais : réessaie dans une minute.", "err");
      return false;
    }
    return !!d.ok;
  } catch (e) { return false; }
}

/* Demande le code actuel quand il y en a un. Retourne "" si pas de PIN,
   null si l'utilisateur annule. */
async function _askCurrentPin(slug) {
  if (!(await _isPinRequired(slug))) return "";
  const v = await demander("Code PIN actuel", "", {type: "password", texte: "4 chiffres",
    attrs: 'inputmode="numeric" maxlength="4" autocomplete="off"'});
  if (v === null) return null;
  return (v || "").trim();
}

async function _checkPinLock() {
  const required = await _isPinRequired();
  if (!required) return true;

  // Qui est verrouille, et vers qui peut-on basculer sans son code ?
  let me = null, others = [];
  try {
    const st = await _loadUsers(true);
    if (st) {
      me = st.users.find(u => u.slug === st.active) || null;
      others = st.users.filter(u => u.slug !== st.active);
    }
  } catch (e) {}
  const canSwitch = !!(window.pywebview && window.pywebview.api && window.pywebview.api.set_active_user);

  return new Promise(resolve => {
    // Le code se tape dans la fenêtre : elle ne peut plus attendre la fin du
    // chargement derrière l'écran de chargement
    _appReady();
    const ov = document.createElement("div");
    ov.className = "lock-ecran";
    ov.innerHTML = `
      <div class="lock-ico"><i class="ph ph-lock-simple"></i></div>
      ${me ? `<div style="display:flex;align-items:center;gap:10px">
                ${userAvatarHtml(me)}
                <span style="font-size:20px;font-weight:700">${escHtml(me.label)}</span>
              </div>`
           : `<div style="font-size:20px;font-weight:700">Pilote</div>`}
      <div style="font-size:13px;color:var(--txt2)">Tape le code PIN de cet utilisateur</div>
      <div id="lock-boxes" style="display:flex;gap:14px">
        <input class="pin-digit lock-digit" type="password" inputmode="numeric" maxlength="1" data-i="0">
        <input class="pin-digit lock-digit" type="password" inputmode="numeric" maxlength="1" data-i="1">
        <input class="pin-digit lock-digit" type="password" inputmode="numeric" maxlength="1" data-i="2">
        <input class="pin-digit lock-digit" type="password" inputmode="numeric" maxlength="1" data-i="3">
      </div>
      <div id="lock-err" style="font-size:12px;color:var(--r);height:18px;font-weight:600"></div>
      ${(canSwitch && others.length) ? `
        <div style="display:flex;flex-direction:column;align-items:center;gap:9px;margin-top:.6rem">
          <span style="font-size:11px;color:var(--txt3)">ou ouvrir un autre compte</span>
          <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">
            ${others.map(u => `
              <button class="home-user" data-lock-user="${u.slug}">
                ${userAvatarHtml(u)}<span>${escHtml(u.label)}</span>
                ${u.hasPin ? '<i class="ph ph-lock-simple" title="Prot\u00e9g\u00e9 par un code"></i>' : ""}
              </button>`).join("")}
          </div>
        </div>` : ""}`;
    document.body.appendChild(ov);
    ov.querySelectorAll("[data-lock-user]").forEach(b => {
      b.onclick = () => switchUser(b.dataset.lockUser);
    });
    const boxes = ov.querySelectorAll(".lock-digit");
    const err   = ov.querySelector("#lock-err");
    setTimeout(() => boxes[0].focus(), 60);
    let attempts = 0;

    const collect = () => Array.from(boxes).map(b => b.value).join("");
    const reset   = () => { boxes.forEach(b => b.value = ""); boxes[0].focus(); };

    const tryUnlock = async () => {
      const v = collect();
      if (v.length !== 4 || !/^\d{4}$/.test(v)) return;
      const ok = await _verifyPin(v);
      if (ok) { ov.remove(); resolve(true); return; }
      attempts++;
      // Le vrai frein est cote serveur (_pinLockedFor) : ce compteur local
      // n'est qu'un confort d'affichage, il ne protege rien a lui seul.
      err.textContent = _pinLockedFor > 0
        ? `Trop d'essais : réessaie dans ${_pinLockedFor} s`
        : "Code incorrect" + (attempts >= 3 ? " — patientez 5 sec" : "");
      reset();
      if (attempts >= 3) {
        boxes.forEach(b => b.disabled = true);
        setTimeout(() => {
          boxes.forEach(b => b.disabled = false);
          attempts = 0; err.textContent = ""; reset();
        }, 5000);
      }
    };

    boxes.forEach((b, i) => {
      b.oninput = () => {
        const v = b.value.replace(/\D/g, "").slice(-1);
        b.value = v;
        if (v && i < boxes.length - 1) boxes[i + 1].focus();
        if (collect().length === 4) tryUnlock();
      };
      b.onkeydown = (e) => {
        if (e.key === "Backspace" && !b.value && i > 0) {
          boxes[i - 1].focus();
          boxes[i - 1].value = "";
          e.preventDefault();
        } else if (e.key === "ArrowLeft" && i > 0)  boxes[i - 1].focus();
        else if   (e.key === "ArrowRight" && i < boxes.length - 1) boxes[i + 1].focus();
        else if   (e.key === "Enter") tryUnlock();
      };
      b.onpaste = (e) => {
        const txt = (e.clipboardData || window.clipboardData).getData("text").replace(/\D/g, "");
        if (txt.length >= 4) {
          boxes.forEach((bx, k) => bx.value = txt[k] || "");
          boxes[3].focus();
          tryUnlock();
          e.preventDefault();
        }
      };
    });
  });
}
