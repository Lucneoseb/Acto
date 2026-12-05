/**
 * js/media-perm.js — « Autoriser la caméra », en un bouton quand c'est
 * possible, et en trois gestes nommés quand ça ne l'est pas.
 *
 * POURQUOI. Toutes les pages qui filment (défi reçu, filmage d'un direct,
 * enregistreur du match rapide) butaient sur le même mur : l'utilisateur
 * manque la demande d'autorisation — il la ferme, touche à côté, ou répond
 * « non » par réflexe — et il n'y a plus de retour en arrière depuis la page.
 * L'ancien écran disait « autorise la caméra puis réessaie » sans dire où,
 * et le bouton « Réessayer » rappelait getUserMedia, qui échouait aussitôt :
 * la même phrase, en boucle, jusqu'à l'abandon.
 *
 * CE QUE LE NAVIGATEUR PERMET VRAIMENT. Aucune page ne peut rouvrir la
 * fenêtre d'autorisation à volonté : seul un appel à getUserMedia la
 * déclenche, et seulement si la décision n'est pas déjà mémorisée.
 *   · Demande FERMÉE ou ignorée (le cas le plus fréquent, et celui qui amène
 *     ici) → l'état reste « prompt » : un nouvel appel REMONTRE la fenêtre.
 *     C'est exactement ce que fait le bouton. Chrome finit par bloquer tout
 *     seul après trois fermetures, d'où la suite.
 *   · Refus MÉMORISÉ (« Bloquer », ou un réglage de site mis sur « Bloquer »)
 *     → l'état passe à « denied », getUserMedia échoue sans rien afficher, et
 *     RECHARGER N'Y CHANGE RIEN. Seuls les réglages du site rétablissent la
 *     chose, soit en remettant « Autoriser », soit en réinitialisant
 *     l'autorisation — ce qui fait revenir la fenêtre au rechargement
 *     suivant. C'est un geste de l'utilisateur, aucune page ne peut le faire
 *     à sa place, et le panneau doit donc le NOMMER, pas le suggérer.
 * L'API Permissions sert à distinguer les deux : sans elle (vieux Safari,
 * Firefox selon les versions) on reste sur la version optimiste, qui est la
 * bonne dans le doute.
 *
 * CE QUE LE PANNEAU MONTRE, ET POURQUOI DANS CET ORDRE. Première version :
 * le bouton « J'ai autorisé — réessayer » en premier et en doré, les étapes
 * repliées sous « Le bouton ne change rien ? ». À l'essai, sur un refus
 * mémorisé, c'était un piège : le seul bouton bien visible ne pouvait rien
 * faire, et les deux gestes annoncés étaient cachés. Donc, quand c'est
 * bloqué : les étapes sont NUMÉROTÉES et VISIBLES, « Recharger la page »
 * devient l'action principale (c'est le dernier geste, celui qui applique le
 * réglage), et « Réessayer sans recharger » passe en second. Quand ce n'est
 * pas bloqué, à l'inverse, le bouton SUFFIT : il est seul et en avant, et les
 * étapes restent repliées pour qui en aurait besoin.
 *
 * LE CONFORT EN PLUS. Quand l'API Permissions répond, on écoute son
 * événement `change` : l'utilisateur part dans les réglages du navigateur,
 * autorise, revient — et la page redémarre d'elle-même, sans rechargement ni
 * clic. On ne relance JAMAIS getUserMedia à l'aveugle pour sonder l'état :
 * ce serait faire surgir une demande d'autorisation que personne n'a
 * demandée, au retour sur l'onglet.
 *
 * STYLE INJECTÉ, comme js/impro-tool.js : `/js/*` est servi en no-cache
 * (voir _headers), une règle ajoutée à styles.css n'atteindrait les
 * utilisateurs qu'avec un ?v= bumpé sur les quatorze pages.
 *
 * USAGE
 *   var detacher = window.actoMediaPerm.afficher(element, {
 *     err: e,                      // l'erreur de getUserMedia (facultative)
 *     onRetry: function () { … }   // relance la demande (et le reste)
 *   });
 *   detacher();                    // à la sortie de l'écran (facultatif :
 *                                  // un nouvel afficher() détache le précédent)
 *
 * Traductions : clés perm* de js/suite/i18n.js, avec le français en repli
 * dans ce fichier — le module doit fonctionner sur une page qui n'a pas
 * encore chargé le dictionnaire du Studio. Les modes d'emploi sont une étape
 * par ligne (\n) : c'est la liste numérotée affichée.
 */
(function () {
  "use strict";

  var LOCALE_KEY = "impro-studio:locale:v1";

  /* ─── traductions ──────────────────────────────────────────────────────── */
  function locale() {
    try { return (localStorage.getItem(LOCALE_KEY) || "fr").trim() || "fr"; } catch (e) { return "fr"; }
  }
  // Le Studio (window.ActoSuite.t) d'abord : c'est lui qui porte les clés
  // perm*. Sinon le dictionnaire des pages classiques. Sinon le repli FR.
  function t(cle, repli) {
    try {
      if (window.ActoSuite && window.ActoSuite.t) {
        var v = window.ActoSuite.t(cle);
        if (typeof v === "string" && v && v !== cle) return v;
      }
    } catch (e) { /* ignore */ }
    try {
      var all = (window.IMPRO_BUNDLE && window.IMPRO_BUNDLE.ui) || {};
      var d = all[locale()] || all.fr || {};
      if (typeof d[cle] === "string" && d[cle]) return d[cle];
    } catch (e) { /* ignore */ }
    return repli;
  }

  /* ─── plateforme ───────────────────────────────────────────────────────────
     Uniquement pour choisir le MODE D'EMPLOI affiché : aucune décision
     fonctionnelle ne dépend de l'agent utilisateur. Sur iOS, tous les
     navigateurs sont WebKit et passent par les réglages de site de Safari. */
  function plateforme() {
    var ua = navigator.userAgent || "";
    var touches = navigator.maxTouchPoints || 0;
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touches > 1)) return "ios";
    if (/Android/.test(ua)) return "android";
    if (/Firefox\//.test(ua)) return "firefox";
    var chromium = /Chrome\/|Chromium\/|Edg\/|OPR\//.test(ua);
    if (!chromium && /Safari\//.test(ua)) return "safari";
    return "desktop";
  }
  /* Une étape par ligne. L'icône de la barre d'adresse n'est PAS nommée
     « cadenas » : Chrome l'a remplacée par deux curseurs, Firefox montre une
     caméra barrée, et un utilisateur qui cherche un cadenas absent est bloqué
     net. On décrit donc ce qu'il peut y avoir, à la place où le regarder. */
  function modeEmploi() {
    switch (plateforme()) {
      case "ios":     return t("permStepsIos", "Touche « ᴀA » à gauche de l'adresse, puis « Réglages du site web ».\nMets Caméra et Microphone sur « Demander » ou « Autoriser ».\nReviens ici et recharge la page.");
      case "android": return t("permStepsAndroid", "Touche l'icône à gauche de l'adresse du site (deux curseurs, ou un cadenas selon la version).\nOuvre « Autorisations », puis remets Caméra et Micro sur « Autoriser » — ou touche « Réinitialiser les autorisations » pour que la demande réapparaisse.\nReviens ici et recharge la page.");
      case "firefox": return t("permStepsFirefox", "Clique sur l'icône de caméra barrée dans la barre d'adresse.\nClique sur le ✕ à côté de « Bloqué » pour annuler le blocage.\nRecharge la page : la demande réapparaît.");
      case "safari":  return t("permStepsSafari", "Menu Safari → « Réglages pour ce site web… ».\nMets Caméra et Microphone sur « Demander » ou « Autoriser ».\nRecharge la page. Si rien ne change : Réglages Système → Confidentialité et sécurité → Caméra.");
      default:        return t("permStepsDesktop", "Clique sur l'icône à gauche de l'adresse du site (deux curseurs, un cadenas, ou une caméra barrée).\nRemets Caméra et Micro sur « Autoriser » — ou choisis « Réinitialiser l'autorisation » pour que la demande réapparaisse.\nReviens ici et recharge la page.");
    }
  }

  /* ─── contexte et erreurs ──────────────────────────────────────────────── */
  function securise() {
    try {
      if (typeof window.isSecureContext === "boolean") return window.isSecureContext;
      return location.protocol === "https:" || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
    } catch (e) { return true; }
  }
  // Le cas, pas le nom d'erreur : c'est lui qui choisit le texte et les boutons.
  function classer(err) {
    if (!securise()) return "https";
    var n = (err && (err.name || err.code)) ? String(err.name || err.code) : "";
    if (/NotFound|DevicesNotFound|OverconstrainedError|ConstraintNotSatisfied/.test(n)) return "introuvable";
    if (/NotReadable|TrackStart|AbortError/.test(n)) return "occupee";
    if (/NotAllowed|PermissionDenied|SecurityError/.test(n)) return "permission";
    if (!n && !(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) return "introuvable";
    return "permission";   // dans le doute : le refus est la cause de loin la plus fréquente
  }

  /* ─── état des permissions ─────────────────────────────────────────────────
     Renvoie des PermissionStatus (pour écouter `change`) ou null quand le
     navigateur ne sait pas répondre — Firefox lève même une TypeError
     synchrone sur un nom qu'il ne connaît pas, d'où le try autour de l'appel. */
  function interroger(nom) {
    try {
      if (!navigator.permissions || !navigator.permissions.query) return Promise.resolve(null);
      var p = navigator.permissions.query({ name: nom });
      return Promise.resolve(p).then(function (s) { return s || null; }, function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }
  function etat() {
    return Promise.all([interroger("camera"), interroger("microphone")]).then(function (r) {
      var statuts = r.filter(Boolean);
      var noms = statuts.map(function (s) { return s.state; });
      return {
        statuts: statuts,
        connu: statuts.length > 0,
        bloque: noms.indexOf("denied") >= 0,
        // « accordé » demande que TOUS les statuts lisibles le soient : une
        // caméra autorisée mais un micro bloqué, c'est encore une vidéo muette.
        accorde: statuts.length > 0 && noms.every(function (s) { return s === "granted"; })
      };
    });
  }

  /* ─── CSS ──────────────────────────────────────────────────────────────── */
  var CSS = [
    ".acto-perm{max-width:30rem;margin:0 auto;padding:1rem 0;text-align:center;color:var(--ink,#f5f0ea)}",
    ".acto-perm-ico{font-size:2.6rem;line-height:1;margin-bottom:.5rem}",
    ".acto-perm-titre{margin:0 0 .5rem;font:700 1.35rem/1.2 Inter,system-ui,sans-serif;color:var(--ink,#f5f0ea)}",
    ".acto-perm-txt{margin:0 0 1rem;font-size:.95rem;line-height:1.5;color:var(--ink-muted,rgba(245,240,234,.72))}",
    ".acto-perm-actions{display:flex;flex-direction:column;gap:.5rem;align-items:stretch}",
    ".acto-perm-btn{width:100%;padding:.8rem 1.1rem;border-radius:999px;cursor:pointer;",
      "font:700 1rem/1.2 Inter,system-ui,sans-serif;color:var(--ink,#f5f0ea);",
      "background:rgba(255,255,255,.07);border:1px solid rgba(245,196,81,.3)}",
    ".acto-perm-btn:hover{border-color:var(--gold,#f5c451);background:rgba(255,255,255,.12)}",
    ".acto-perm-btn[hidden]{display:none!important}",
    ".acto-perm-btn-main{color:#1a1026;border:0;",
      "background:linear-gradient(135deg,var(--gold,#f5c451),var(--gold-soft,#fde08a))}",
    ".acto-perm-btn-main:hover{filter:brightness(1.06)}",
    /* Le mode d'emploi du cas bloqué : toujours visible, numéroté, au-dessus
       des boutons — c'est lui, le travail à faire. */
    ".acto-perm-bloc{margin:0 0 1rem;padding:.85rem .95rem;border-radius:14px;text-align:left;",
      "background:rgba(0,0,0,.3);border:1px solid rgba(245,196,81,.28)}",
    ".acto-perm-bloc[hidden]{display:none!important}",
    ".acto-perm-bloc-t{margin:0 0 .3rem;font:700 .95rem/1.3 Inter,system-ui,sans-serif;color:var(--gold,#f5c451)}",
    ".acto-perm-steps{margin:0;padding:0 0 0 1.35rem;text-align:left;",
      "font-size:.9rem;line-height:1.55;color:var(--ink-muted,rgba(245,240,234,.78))}",
    ".acto-perm-steps>li{margin:0 0 .4rem;padding-left:.15rem}",
    ".acto-perm-steps>li::marker{color:var(--gold,#f5c451);font-weight:700}",
    ".acto-perm-steps>li:last-child{margin-bottom:0}",
    /* Le même mode d'emploi, replié, quand le bouton suffit. */
    ".acto-perm-aide{margin:1rem 0 0;text-align:left}",
    ".acto-perm-aide[hidden]{display:none!important}",
    ".acto-perm-aide>summary{cursor:pointer;font:600 .9rem/1.3 Inter,system-ui,sans-serif;",
      "color:var(--gold,#f5c451);list-style:none;padding:.35rem 0}",
    ".acto-perm-aide>summary::-webkit-details-marker{display:none}",
    ".acto-perm-aide>summary::before{content:'\\203A  ';display:inline-block}",
    ".acto-perm-aide[open]>summary::before{content:'\\2304  '}",
    ".acto-perm-aide .acto-perm-steps{margin-top:.3rem;padding:.7rem .85rem .7rem 2rem;border-radius:12px;",
      "background:rgba(0,0,0,.28);border:1px solid rgba(245,240,234,.12)}",
    ".acto-perm-note{margin:.75rem 0 0;font-size:.8rem;line-height:1.4;",
      "color:var(--ink-faint,rgba(245,240,234,.52))}",
    ".acto-perm-note[hidden]{display:none!important}"
  ].join("");

  function injecterCss() {
    if (document.getElementById("acto-perm-css")) return;
    var s = document.createElement("style");
    s.id = "acto-perm-css";
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  /* ─── panneau ──────────────────────────────────────────────────────────── */
  function gabarit() {
    return '<div class="acto-perm">' +
      '<div class="acto-perm-ico" data-perm="ico">🎥</div>' +
      '<h2 class="acto-perm-titre" data-perm="titre"></h2>' +
      '<p class="acto-perm-txt" data-perm="intro"></p>' +
      '<div class="acto-perm-bloc" data-perm="bloc" hidden>' +
        '<p class="acto-perm-bloc-t" data-perm="blocTitre"></p>' +
        '<ol class="acto-perm-steps" data-perm="stepsBloc"></ol>' +
      '</div>' +
      '<div class="acto-perm-actions">' +
        '<button type="button" class="acto-perm-btn acto-perm-btn-main" data-perm="go"></button>' +
        '<button type="button" class="acto-perm-btn" data-perm="reload" hidden></button>' +
      '</div>' +
      '<details class="acto-perm-aide" data-perm="aide" hidden>' +
        '<summary data-perm="aideTitre"></summary>' +
        '<ol class="acto-perm-steps" data-perm="stepsAide"></ol>' +
      '</details>' +
      '<p class="acto-perm-note" data-perm="note" hidden></p>' +
    '</div>';
  }

  // Un seul panneau vivant à la fois : le précédent est détaché, même si
  // l'appelant a oublié de le faire (les écrans sont réécrits par innerHTML).
  var _detacherPrecedent = null;

  function afficher(hote, opts) {
    opts = opts || {};
    if (!hote) return function () {};
    if (_detacherPrecedent) { try { _detacherPrecedent(); } catch (e) { /* ignore */ } }

    injecterCss();
    hote.innerHTML = gabarit();
    var q = function (nom) { return hote.querySelector('[data-perm="' + nom + '"]'); };
    var cas = classer(opts.err);
    var vivant = true, relance = false;
    var statuts = [];

    function poser(nom, texte) { var el = q(nom); if (el) el.textContent = texte; }
    // textContent sur chaque <li> : rien de ce qui vient d'une traduction
    // n'est interprété comme du HTML.
    function etapes(nom, texte) {
      var ol = q(nom); if (!ol) return;
      ol.innerHTML = "";
      String(texte || "").split("\n").forEach(function (ligne) {
        if (!ligne.trim()) return;
        var li = document.createElement("li");
        li.textContent = ligne.trim();
        ol.appendChild(li);
      });
    }

    // Version affichée tout de suite, sans attendre l'API Permissions : la
    // demande fermée par mégarde est le cas qui amène ici, et son bouton
    // marche vraiment.
    function rendre(bloque, connu) {
      var go = q("go"), rl = q("reload"), bloc = q("bloc"), aide = q("aide");
      if (cas !== "permission") {
        if (cas === "occupee") {
          poser("ico", "⏳");
          poser("titre", t("permBusyTitle", "Caméra déjà utilisée"));
          poser("intro", t("permBusyIntro", "Une autre application ou un autre onglet occupe la caméra (visio, Photo Booth…). Ferme-la, puis réessaie."));
        } else if (cas === "https") {
          poser("ico", "🔒");
          poser("titre", t("permHttpsTitle", "Connexion non sécurisée"));
          poser("intro", t("permHttpsIntro", "Un navigateur n'ouvre la caméra qu'en HTTPS. Ouvre le site en https://, puis réessaie."));
        } else {
          poser("ico", "📷");
          poser("titre", t("permNoneTitle", "Aucune caméra trouvée"));
          poser("intro", t("permNoneIntro", "Branche une caméra et vérifie qu'elle n'est pas désactivée, puis réessaie."));
        }
        poser("go", "↻ " + t("permTryAgainBtn", "Réessayer"));
        return;
      }

      if (bloque) {
        /* Refus mémorisé. Le bouton ne peut rien tant que le réglage n'a pas
           bougé : les étapes passent devant, et l'action principale devient le
           rechargement, qui est leur dernier geste. */
        poser("ico", "🔒");
        poser("titre", t("permDeniedTitle", "Caméra et micro bloqués pour ce site"));
        poser("intro", t("permDeniedIntro", "Le navigateur ne redemandera plus rien de lui-même, même en rechargeant : le refus est enregistré pour ce site. Il faut le lever à la main, c'est l'affaire de trois gestes."));
        if (bloc) bloc.hidden = false;
        poser("blocTitre", t("permStepsTitle", "Pour le débloquer :"));
        etapes("stepsBloc", modeEmploi());
        if (aide) aide.hidden = true;
        if (rl) {
          rl.hidden = false;
          rl.textContent = "⟳ " + t("permReloadBtn", "Recharger la page");
          rl.classList.add("acto-perm-btn-main");
          rl.style.order = "1";
        }
        if (go) {
          go.textContent = "↻ " + t("permRetryBtn", "Réessayer sans recharger");
          go.classList.remove("acto-perm-btn-main");
          go.style.order = "2";
        }
        return;
      }

      /* Demande manquée : le bouton SUFFIT. Il reste seul et en avant, le
         mode d'emploi se replie sous une question que seul un utilisateur
         coincé ira ouvrir. */
      poser("ico", "🎥");
      poser("titre", t("permPromptTitle", "Caméra et micro non autorisés"));
      poser("intro", t("permPromptIntro", "L'autorisation n'a pas été donnée. Clique ci-dessous : la demande du navigateur réapparaît."));
      if (bloc) bloc.hidden = true;
      if (go) {
        go.textContent = "🎥 " + t("permAllowBtn", "Autoriser la caméra et le micro");
        go.classList.add("acto-perm-btn-main");
        go.style.order = "1";
      }
      // État inconnu : le rechargement reste offert en second, parce qu'il
      // ramène la demande là où l'API Permissions ne sait pas répondre (iOS).
      if (rl) {
        rl.hidden = !!connu;
        rl.textContent = "⟳ " + t("permReloadBtn", "Recharger la page");
        rl.classList.remove("acto-perm-btn-main");
        rl.style.order = "2";
      }
      if (aide) {
        aide.hidden = false;
        poser("aideTitre", t("permHelpToggle", "Le bouton ne change rien ?"));
        etapes("stepsAide", modeEmploi());
      }
    }
    rendre(false, false);

    function relancer() {
      if (!vivant || relance) return;
      relance = true;                       // une seule relance par panneau
      detacher();
      try { if (typeof opts.onRetry === "function") opts.onRetry(); } catch (e) { /* ignore */ }
    }

    var bGo = q("go"), bRl = q("reload");
    if (bGo) bGo.onclick = function () { relance = false; relancer(); };
    if (bRl) bRl.onclick = function () { try { location.reload(); } catch (e) { /* ignore */ } };

    /* Reprise automatique : l'utilisateur autorise dans les réglages du
       navigateur et la page repart sans qu'il ait à revenir cliquer ici. Sur
       Safari, getUserMedia peut exiger un geste — si la relance échoue, le
       panneau se réaffiche et le bouton reste. */
    function surChangement() {
      if (!vivant) return;
      if (!document.contains(hote)) { detacher(); return; }   // écran déjà remplacé
      var noms = statuts.map(function (s) { return s.state; });
      if (noms.length && noms.every(function (s) { return s === "granted"; })) relancer();
      else rendre(noms.indexOf("denied") >= 0, true);
    }
    function detacher() {
      vivant = false;
      statuts.forEach(function (s) {
        try { s.removeEventListener("change", surChangement); } catch (e) { s.onchange = null; }
      });
      statuts = [];
      if (_detacherPrecedent === detacher) _detacherPrecedent = null;
    }
    _detacherPrecedent = detacher;

    if (cas === "permission") {
      etat().then(function (e) {
        if (!vivant) return;
        statuts = e.statuts;
        statuts.forEach(function (s) {
          try { s.addEventListener("change", surChangement); } catch (err) { s.onchange = surChangement; }
        });
        if (e.accorde) { relancer(); return; }   // déjà autorisé : l'échec venait d'ailleurs
        rendre(e.bloque, e.connu);
        var note = q("note");
        if (note && e.connu) { note.hidden = false; note.textContent = t("permAutoNote", "Dès que l'autorisation est donnée, la page repart toute seule."); }
      }, function () { /* état inconnu : la version optimiste reste */ });
    }

    return detacher;
  }

  window.actoMediaPerm = {
    afficher: afficher,
    etat: etat,
    classer: classer,
    securise: securise
  };
})();
