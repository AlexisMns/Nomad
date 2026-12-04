// =====================================================
//  NOMAD - Front
//  Lit les données sur GET /api/data et parle à l'IA via POST /api/chat
// =====================================================
(function () {
  'use strict';

  // ---------- État ----------
  let DATA = null;            // contenu de data.json
  let derniereSynchro = null; // Date du dernier chargement réussi
  let meteoLive = null;       // météo Open-Meteo si disponible
  let membreChoisi = 'torse';
  let filtreMateriel = 'tous';
  const historiqueChat = [];  // [{ role, content }] envoyé au back
  let carte = null, coucheCarte = null;

  const prefs = chargerPrefs();

  // ---------- Outils ----------
  const $ = (id) => document.getElementById(id);
  const fmt = (n, dec = 1) => (n == null || isNaN(n) ? '—' : Number(n).toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }));
  const heure = (d = new Date()) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  function chargerPrefs() {
    try { return Object.assign({ auto: true, meteoLive: true }, JSON.parse(localStorage.getItem('nomad-prefs') || '{}')); }
    catch { return { auto: true, meteoLive: true }; }
  }
  function sauverPrefs() { try { localStorage.setItem('nomad-prefs', JSON.stringify(prefs)); } catch { /* stockage indisponible */ } }

  // Styles par état (mêmes couleurs que les maquettes)
  const ETATS = {
    normal:   { label: 'Nominal',   fill: '#2E7D4F', text: '#FFFFFF', badge: 'bg-vital-normal-container text-on-vital-normal-container',     dot: 'bg-vital-normal' },
    caution:  { label: 'Vigilance', fill: '#B4690E', text: '#101010', badge: 'bg-vital-caution-container text-on-vital-caution-container',   dot: 'bg-vital-caution' },
    cold:     { label: 'Froid',     fill: '#1E607A', text: '#FFFFFF', badge: 'bg-vital-cold-container text-on-vital-cold-container',         dot: 'bg-vital-cold' },
    critical: { label: 'Critique',  fill: '#BA1A1A', text: '#FFFFFF', badge: 'bg-vital-critical-container text-on-vital-critical-container', dot: 'bg-vital-critical' },
  };
  const GRAVITE = { normal: 0, cold: 1, caution: 1, critical: 2 };
  const badge = (etat, texte) => `<span class="badge ${ETATS[etat].badge}">${texte || ETATS[etat].label}</span>`;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- Calcul des états à partir des seuils ----------
  function etatValeur(v, seuil) {
    if (!seuil || v == null) return 'normal';
    const { min, max } = seuil;
    if ((min != null && v < min) || (max != null && v > max)) return 'critical';
    // proche d'un seuil → vigilance (10 % de la plage, ou 3 % de la valeur s'il n'y a qu'une borne)
    const marge = min != null && max != null ? (max - min) * 0.1 : Math.abs(min ?? max) * 0.03;
    if ((min != null && v < min + marge) || (max != null && v > max - marge)) return 'caution';
    return 'normal';
  }

  function etatMembre(cle, t) {
    const s = DATA.seuils?.membres || { vigilance: 35, froid: 33, critique: 32, chaleurVigilance: 37.5, chaleurCritique: 39 };
    // Chaleur (désert) : coup de chaleur / insolation
    if (s.chaleurCritique != null && t >= s.chaleurCritique) return 'critical';
    if (s.chaleurVigilance != null && t >= s.chaleurVigilance) return 'caution';
    // Froid
    if (cle === 'tete' || cle === 'torse') {
      const st = DATA.seuils?.temperature || { min: 35.5, max: 38 };
      if (t < s.critique + 2) return 'critical';
      if (t < st.min) return 'cold';
      return 'normal';
    }
    if (t < s.critique) return 'critical';
    if (t < s.froid) return 'cold';
    if (t < s.vigilance) return 'caution';
    return 'normal';
  }

  // Objets à l'unité (trousse, tente...) : pas de jauge, on affiche leur état
  const estObjet = (e) => ['kit', 'paire', 'unité'].includes(e.unite);

  function etatEquipement(e) {
    if (e.seuilAlerte == null || estObjet(e)) return 'normal';
    if (e.niveau <= e.seuilAlerte) return 'critical';
    if (e.niveau <= e.seuilAlerte * 1.5) return 'caution';
    return 'normal';
  }

  // Liste de toutes les alertes en cours
  function calculerAlertes() {
    if (!DATA) return [];
    const alertes = [];
    const v = DATA.vitals || {};
    for (const def of VITAUX) {
      const etat = etatValeur(v[def.cle], DATA.seuils?.[def.cle]);
      if (etat !== 'normal') alertes.push({ etat, titre: def.nom, detail: `${def.format(v[def.cle])}`, prompt: `Mon ${def.nom.toLowerCase()} est à ${def.format(v[def.cle])}. Que dois-je faire ?` });
    }
    for (const [cle, m] of Object.entries(DATA.membres || {})) {
      const etat = etatMembre(cle, m.temperature);
      if (etat !== 'normal') alertes.push({ etat, titre: m.nom, detail: `${fmt(m.temperature)} °C · ${m.note || ''}`, prompt: `Ma zone "${m.nom}" est à ${fmt(m.temperature)} °C. Quels risques et que dois-je faire ?` });
    }
    for (const e of DATA.equipment || []) {
      const etat = etatEquipement(e);
      if (etat !== 'normal') alertes.push({ etat, titre: e.nom, detail: `${fmt(e.niveau, e.niveau % 1 ? 1 : 0)} ${e.unite} restant(s)`, prompt: `Mon niveau de ${e.nom.toLowerCase()} est bas (${e.niveau} ${e.unite}). Que me conseilles-tu ?` });
    }
    return alertes.sort((a, b) => GRAVITE[b.etat] - GRAVITE[a.etat]);
  }

  // ---------- Définition des cartes de signes vitaux ----------
  const VITAUX = [
    { cle: 'temperature', nom: 'Temp. corps', icone: 'thermostat', format: (x) => `${fmt(x)} °C` },
    { cle: 'rythmeCardiaque', nom: 'Pouls', icone: 'favorite', format: (x) => `${fmt(x, 0)} bpm` },
    { cle: 'spo2', nom: 'SpO₂', icone: 'pulmonology', format: (x) => `${fmt(x, 0)} %` },
    { cle: 'frequenceRespiratoire', nom: 'Respiration', icone: 'airwave', format: (x) => `${fmt(x, 0)} /min` },
  ];

  // ---------- Chargement des données ----------
  async function chargerDonnees() {
    try {
      const res = await fetch('/api/data', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      DATA = await res.json();
      derniereSynchro = new Date();
      majLiaison(true);
      toutAfficher();
    } catch (err) {
      console.error('Chargement /api/data :', err);
      majLiaison(false);
    }
  }

  async function chargerMeteo() {
    if (!prefs.meteoLive || !DATA?.explorateur?.position) { meteoLive = null; afficherMeteo(); return; }
    const { lat, lon } = DATA.explorateur.position;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      '&current=temperature_2m,apparent_temperature,wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code,surface_pressure,visibility,uv_index&wind_speed_unit=kmh';
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const c = (await res.json()).current;
      meteoLive = {
        meteo: libelleMeteo(c.weather_code), code: c.weather_code,
        temperatureExt: c.temperature_2m, ressenti: c.apparent_temperature,
        vent: c.wind_speed_10m, rafales: c.wind_gusts_10m, directionVent: directionCardinale(c.wind_direction_10m),
        pression: c.surface_pressure, visibilite: c.visibility, indiceUV: c.uv_index,
      };
    } catch (err) {
      console.warn('Open-Meteo indisponible, on garde data.json :', err.message);
      meteoLive = null;
    }
    afficherMeteo();
  }

  function libelleMeteo(code) {
    const t = { 0: 'Ciel clair', 1: 'Peu nuageux', 2: 'Partiellement nuageux', 3: 'Couvert', 45: 'Brouillard', 48: 'Brouillard givrant',
      51: 'Bruine faible', 53: 'Bruine', 55: 'Bruine forte', 56: 'Bruine verglaçante', 57: 'Bruine verglaçante', 61: 'Pluie faible', 63: 'Pluie', 65: 'Pluie forte',
      66: 'Pluie verglaçante', 67: 'Pluie verglaçante', 71: 'Neige faible', 73: 'Neige', 75: 'Neige forte', 77: 'Grains de neige',
      80: 'Averses', 81: 'Averses', 82: 'Averses violentes', 85: 'Averses de neige', 86: 'Fortes averses de neige', 95: 'Orage', 96: 'Orage et grêle', 99: 'Orage et grêle' };
    return t[code] || 'Conditions variables';
  }
  function iconeMeteo(label = '') {
    const l = label.toLowerCase();
    if (l.includes('neige')) return 'weather_snowy';
    if (l.includes('orage')) return 'thunderstorm';
    if (l.includes('pluie') || l.includes('bruine') || l.includes('averse')) return 'rainy';
    if (l.includes('brouillard')) return 'foggy';
    if (l.includes('clair')) return 'sunny';
    return 'cloud';
  }
  function directionCardinale(deg) {
    if (deg == null) return '';
    return ['N', 'N-NE', 'NE', 'E-NE', 'E', 'E-SE', 'SE', 'S-SE', 'S', 'S-SO', 'SO', 'O-SO', 'O', 'O-NO', 'NO', 'N-NO'][Math.round(deg / 22.5) % 16];
  }

  // ---------- Affichage ----------
  function toutAfficher() {
    if (!DATA) return;
    afficherEntete();
    afficherVitaux();
    afficherCorps();
    afficherHistorique();
    afficherMeteo();
    afficherPied();
    afficherAlertesAssistant();
    afficherMateriel();
    afficherParametres();
    if (vueActive() === 'carte') afficherCarte();
  }

  function majLiaison(ok) {
    $('h-link-dot').className = 'inline-block w-2 h-2 rounded-full ' + (ok ? 'bg-vital-normal' : 'bg-vital-critical');
    $('h-link-text').textContent = ok
      ? `Liaison ${DATA?.systeme?.liaison || 'serveur'} active · ${heure()} `
      : 'Liaison perdue · nouvelle tentative…';
    $('s-liaison').textContent = ok ? 'OK' : 'Hors ligne';
  }

  function afficherEntete() {
    const ex = DATA.explorateur || {};
    $('h-explorer-id').textContent = ex.id || 'Explorateur';
    const alertes = calculerAlertes();
    const pire = alertes[0]?.etat || 'normal';
    const b = $('h-alerts');
    b.className = `hidden sm:inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full font-label text-label-sm ${ETATS[pire].badge}`;
    $('h-alerts-dot').className = `w-2 h-2 rounded-full ${ETATS[pire].dot}`;
    $('h-alerts-text').textContent = alertes.length === 0 ? 'Tout est nominal' : `${alertes.length} alerte${alertes.length > 1 ? 's' : ''}`;
  }

  function afficherVitaux() {
    const ex = DATA.explorateur || {};
    $('d-explorer-name').textContent = [ex.prenom, ex.nom].filter(Boolean).join(' ') || '—';
    const v = DATA.vitals || {};
    let html = VITAUX.map((def) => {
      const etat = etatValeur(v[def.cle], DATA.seuils?.[def.cle]);
      const s = DATA.seuils?.[def.cle];
      const cible = s ? `Plage ${s.min ?? '—'}${s.max != null ? '–' + s.max : '+'} ${s.unite || ''}` : '';
      return `
        <article class="card flex flex-col gap-gutter-sm">
          <header class="flex items-center justify-between gap-gutter-xs">
            <div class="flex items-center gap-gutter-xs">
              <span class="material-symbols-outlined text-title-sm text-light-primary" aria-hidden="true">${def.icone}</span>
              <h3 class="font-label text-label-lg">${def.nom}</h3>
            </div>
            ${badge(etat)}
          </header>
          <p class="font-metric text-metric-lg tabular-nums">${def.format(v[def.cle])}</p>
          <span class="font-body text-body-sm text-light-on-surface-variant">${esc(cible)}</span>
        </article>`;
    }).join('');

    const eau = (DATA.equipment || []).find((e) => e.nom.toLowerCase() === 'eau');
    html += `
      <article class="card flex flex-col gap-gutter-sm">
        <header class="flex items-center gap-gutter-xs">
          <span class="material-symbols-outlined text-title-sm text-light-primary" aria-hidden="true">water_drop</span>
          <h3 class="font-label text-label-lg">Corps</h3>
        </header>
        <div class="grid grid-cols-2 gap-gutter-sm">
          <div class="tile"><span class="tile-label">Hydratation</span><span class="font-metric text-metric-md tabular-nums">${fmt(v.hydratation, 0)} %</span></div>
          <div class="tile"><span class="tile-label">Fatigue</span><span class="font-metric text-metric-md tabular-nums">${fmt(v.fatigue, 0)} %</span></div>
          <div class="tile"><span class="tile-label">Tension</span><span class="font-metric text-metric-sm tabular-nums">${v.tensionSystolique ?? '—'}/${v.tensionDiastolique ?? '—'}</span></div>
          <div class="tile"><span class="tile-label">Eau</span><span class="font-metric text-metric-sm tabular-nums">${eau ? fmt(eau.niveau) + ' ' + eau.unite : '—'}</span></div>
        </div>
      </article>`;
    $('d-vitals').innerHTML = html;
  }

  function afficherCorps() {
    const membres = DATA.membres || {};
    document.querySelectorAll('.limb-zone').forEach((g) => {
      const cle = g.dataset.limb;
      const m = membres[cle];
      if (!m) return;
      const st = ETATS[etatMembre(cle, m.temperature)];
      g.querySelector('.limb-shape').setAttribute('fill', st.fill);
      const t = g.querySelector('.limb-text');
      t.textContent = `${fmt(m.temperature)}°`;
      t.setAttribute('fill', st.text);
      const t2 = g.querySelector('.limb-text2');
      if (t2) { t2.textContent = `${fmt(DATA.vitals?.rythmeCardiaque, 0)} bpm`; t2.setAttribute('fill', st.text); }
      g.classList.toggle('selected', cle === membreChoisi);
    });
    afficherDetailMembre();
  }

  function afficherDetailMembre() {
    const m = DATA.membres?.[membreChoisi];
    if (!m) return;
    const etat = etatMembre(membreChoisi, m.temperature);
    $('limb-name').textContent = m.nom;
    $('limb-badge').className = `badge ${ETATS[etat].badge}`;
    $('limb-badge').textContent = ETATS[etat].label;
    $('limb-temp').textContent = `${fmt(m.temperature)} °C`;
    $('limb-note').textContent = m.note || '';
  }

  function afficherHistorique() {
    const h = DATA.historiqueVitals || [];
    const svg = $('hist-chart');
    if (h.length < 2) { svg.innerHTML = ''; return; }
    const vals = h.map((p) => p.rythmeCardiaque);
    const min = Math.min(...vals) - 5, max = Math.max(...vals) + 5;
    const pts = vals.map((val, i) => `${(i / (vals.length - 1)) * 296 + 2},${56 - ((val - min) / (max - min)) * 52}`);
    const dernier = pts[pts.length - 1].split(',');
    svg.innerHTML = `
      <polyline points="${pts.join(' ')}" fill="none" stroke="#23422A" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"></polyline>
      <circle cx="${dernier[0]}" cy="${dernier[1]}" r="3" fill="#23422A"></circle>`;
    $('hist-range').textContent = `${Math.min(...vals)}–${Math.max(...vals)} bpm`;
  }

  function afficherMeteo() {
    if (!DATA) return;
    const w = meteoLive || DATA.environnement || {};
    $('w-source').textContent = meteoLive ? 'Open-Meteo · direct' : 'Capteurs · data.json';
    $('w-label').textContent = w.meteo || '—';
    $('w-icon').textContent = iconeMeteo(w.meteo);
    $('w-visi').textContent = w.visibilite != null ? `Vis. ${w.visibilite >= 1000 ? fmt(w.visibilite / 1000) + ' km' : Math.round(w.visibilite) + ' m'}` : '';
    $('w-temp').textContent = `${fmt(w.temperatureExt)} °C`;
    $('w-feel').textContent = [w.ressenti != null ? `Ressenti ${fmt(w.ressenti)} °C` : '', w.indiceUV != null ? `UV ${fmt(w.indiceUV, 0)}` : ''].filter(Boolean).join(' · ');
    const chaud = (w.temperatureExt ?? 0) >= 30, froid = (w.temperatureExt ?? 0) <= 0;
    $('w-temp-icon').textContent = chaud ? 'local_fire_department' : froid ? 'ac_unit' : 'thermostat';
    $('w-temp-icon').className = 'material-symbols-outlined text-title-sm ' + (chaud ? 'text-vital-critical' : froid ? 'text-vital-cold' : 'text-light-primary');
    $('w-wind').textContent = `${fmt(w.vent, 0)} km/h`;
    $('w-gust').textContent = w.rafales != null ? `Rafales ${fmt(w.rafales, 0)} km/h` : '';
    $('w-dir').textContent = w.directionVent || '';
    $('w-alt').textContent = `${(DATA.explorateur?.position?.altitude ?? 0).toLocaleString('fr-FR')} m`;
    $('w-press').textContent = w.pression != null ? `${fmt(w.pression, 0)} hPa` : '—';
  }

  function afficherPied() {
    const eq = DATA.equipment || [];
    const combi = eq.find((e) => /combinaison/i.test(e.nom));
    const tab = eq.find((e) => /tablette/i.test(e.nom));
    $('f-combi').textContent = combi ? `${fmt(combi.niveau, 0)} %` : '—';
    $('f-combi-icon').className = 'material-symbols-outlined text-title-sm ' + (combi && etatEquipement(combi) !== 'normal' ? 'text-vital-critical' : 'text-vital-normal');
    $('f-tablet').textContent = tab ? `${fmt(tab.niveau, 0)} %` : '—';
    $('f-signal').textContent = DATA.systeme?.signalDbm != null ? `${DATA.systeme.signalDbm} dBm` : '—';
    const p = DATA.explorateur?.position;
    $('f-pos').textContent = p ? formatPosition(p.lat, p.lon) : '—';
  }

  function formatPosition(lat, lon) {
    return `${fmt(Math.abs(lat), 4)}° ${lat >= 0 ? 'N' : 'S'} · ${fmt(Math.abs(lon), 4)}° ${lon >= 0 ? 'E' : 'O'}`;
  }

  function majSynchro() {
    if (!derniereSynchro) return;
    const s = Math.round((Date.now() - derniereSynchro) / 1000);
    $('f-sync').textContent = `Synchro ${s} s`;
  }

  // ---------- Assistant IA ----------
  function afficherAlertesAssistant() {
    const alertes = calculerAlertes();
    const zone = $('a-alerts');
    if (alertes.length === 0) {
      zone.innerHTML = `
        <article class="card flex items-center gap-gutter-sm">
          <span class="material-symbols-outlined text-title-sm text-vital-normal" aria-hidden="true">check_circle</span>
          <span class="font-body text-body-md">Aucune alerte en cours.</span>
        </article>`;
      return;
    }
    zone.innerHTML = alertes.slice(0, 4).map((a, i) => `
      <article class="card flex flex-col gap-gutter-sm">
        <header class="flex items-center justify-between gap-gutter-xs">
          <span class="font-label text-label-lg">${esc(a.titre)}</span>
          ${badge(a.etat)}
        </header>
        <span class="font-body text-body-sm text-light-on-surface-variant">${esc(a.detail)}</span>
        <button type="button" class="chip self-start" data-alert="${i}">
          <span class="material-symbols-outlined text-title-sm" aria-hidden="true">smart_toy</span>Que faire ?
        </button>
      </article>`).join('');
    zone.querySelectorAll('[data-alert]').forEach((btn) => {
      btn.addEventListener('click', () => envoyerQuestion(alertes[Number(btn.dataset.alert)].prompt));
    });
  }

  function ajouterMessage(texte, auteur, extra = {}) {
    const liste = $('chat-messages');
    const div = document.createElement('div');
    const estUser = auteur === 'user';
    const alerte = !estUser && /alerte/i.test(texte.slice(0, 20));
    div.className = estUser
      ? 'flex flex-col gap-gutter-xs bg-light-primary text-light-on-primary rounded-md p-gutter-md ml-8'
      : `flex flex-col gap-gutter-xs rounded-md p-gutter-md border mr-8 ${alerte ? 'bg-vital-critical-container border-vital-critical text-on-vital-critical-container' : 'bg-light-surface-container-low border-light-outline-variant'}`;
    div.innerHTML = `
      <div class="flex items-center justify-between gap-gutter-sm">
        ${estUser
          ? `<span class="font-label text-label-sm">${esc(DATA?.explorateur?.prenom || 'Vous')}</span>`
          : `<div class="flex items-center gap-gutter-xs"><span class="material-symbols-outlined text-title-sm ${alerte ? '' : 'text-light-primary'}" aria-hidden="true">smart_toy</span><span class="font-label text-label-sm ${alerte ? '' : 'text-light-primary'}">Assistant Nomad</span></div>`}
        <span class="font-body text-body-sm opacity-75 tabular-nums">${heure()}</span>
      </div>
      <p class="msg-text font-body text-body-md"></p>
      ${extra.outils?.length ? `<span class="font-label text-label-sm opacity-75">Données consultées : ${esc([...new Set(extra.outils)].join(', '))}</span>` : ''}`;
    div.querySelector('.msg-text').textContent = texte;
    liste.appendChild(div);
    liste.scrollTop = liste.scrollHeight;
    return div;
  }

  function ajouterAttente() {
    const liste = $('chat-messages');
    const div = document.createElement('div');
    div.className = 'flex items-center gap-gutter-sm bg-light-surface-container-low border border-light-outline-variant rounded-md p-gutter-md mr-8';
    div.innerHTML = '<span class="material-symbols-outlined text-title-sm text-light-primary" aria-hidden="true">smart_toy</span><span class="font-body text-body-sm text-light-on-surface-variant">Analyse des données</span><span class="typing"><span></span><span></span><span></span></span>';
    liste.appendChild(div);
    liste.scrollTop = liste.scrollHeight;
    return div;
  }

  let envoiEnCours = false;
  async function envoyerQuestion(question) {
    question = (question || '').trim();
    if (!question || envoiEnCours) return;
    if (vueActive() !== 'assistant') location.hash = 'assistant';
    envoiEnCours = true;
    $('chat-send').disabled = true;
    $('chat-input').value = '';

    ajouterMessage(question, 'user');
    historiqueChat.push({ role: 'user', content: question });
    const attente = ajouterAttente();

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: historiqueChat.slice(-12) }), // on garde les 12 derniers messages
      });
      const json = await res.json().catch(() => ({}));
      attente.remove();
      if (!res.ok || json.error) throw new Error(json.error || 'HTTP ' + res.status);
      const reponse = json.reply || '(réponse vide)';
      historiqueChat.push({ role: 'assistant', content: reponse });
      ajouterMessage(reponse, 'ia', { outils: json.outils });
    } catch (err) {
      attente.remove();
      historiqueChat.pop(); // on retire la question restée sans réponse
      ajouterMessage(`Je n'arrive pas à joindre l'IA pour le moment (${err.message}). Les données des capteurs restent consultables sur les autres écrans.`, 'ia');
    } finally {
      envoiEnCours = false;
      $('chat-send').disabled = false;
    }
  }

  // ---------- Carte GPS ----------
  function afficherCarte() {
    if (!DATA || typeof L === 'undefined') return;
    const p = DATA.explorateur.position;
    const suivi = DATA.suivi || [];
    const trips = DATA.trips || [];
    const enCours = trips.find((t) => t.statut === 'en cours');

    if (!carte) {
      carte = L.map('map', { zoomControl: true }).setView([p.lat, p.lon], 11);
      const satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 17, attribution: 'Imagerie &copy; Esri',
      });
      const plan = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 17, attribution: '&copy; OpenStreetMap',
      });
      satellite.addTo(carte);
      L.control.layers({ 'Satellite': satellite, 'Plan': plan }, null, { position: 'topright' }).addTo(carte);
    }
    if (coucheCarte) coucheCarte.remove();
    coucheCarte = L.layerGroup().addTo(carte);

    // Trajet parcouru aujourd'hui
    if (suivi.length > 1) {
      L.polyline(suivi.map((s) => [s.lat, s.lon]), { color: '#FFFFFF', weight: 4 }).addTo(coucheCarte);
    }
    // Reste de l'étape en cours
    if (enCours) {
      L.polyline([[p.lat, p.lon], [enCours.destination.lat, enCours.destination.lon]], { color: '#FDA94A', weight: 3, dashArray: '7 6' }).addTo(coucheCarte);
    }
    // Camps
    const camps = new Map();
    trips.forEach((t) => { camps.set(t.depart.nom, t.depart); camps.set(t.destination.nom, t.destination); });
    camps.forEach((c) => {
      L.circleMarker([c.lat, c.lon], { radius: 7, color: '#FFFFFF', weight: 2, fillColor: '#8A5100', fillOpacity: 1 })
        .bindTooltip(c.nom).addTo(coucheCarte);
    });
    // Explorateur
    const pire = calculerAlertes()[0]?.etat || 'normal';
    L.circleMarker([p.lat, p.lon], { radius: 16, stroke: false, fillColor: ETATS[pire].fill, fillOpacity: 0.25 }).addTo(coucheCarte);
    L.circleMarker([p.lat, p.lon], { radius: 8, color: '#FFFFFF', weight: 3, fillColor: ETATS[pire].fill, fillOpacity: 1 })
      .bindTooltip(`${DATA.explorateur.id} · ${p.altitude} m`, { permanent: true, direction: 'top', offset: [0, -10] }).addTo(coucheCarte);

    setTimeout(() => carte.invalidateSize(), 50);

    // Panneau télémétrie
    $('m-lieu').textContent = p.lieu || '—';
    $('m-pos').textContent = formatPosition(p.lat, p.lon);
    $('m-alt').textContent = `${p.altitude.toLocaleString('fr-FR')} m`;
    $('m-maj').textContent = p.derniereMaj ? `MAJ ${heure(new Date(p.derniereMaj))}` : '';
    if (suivi.length > 1) {
      const a = suivi[suivi.length - 2], b = suivi[suivi.length - 1];
      const km = distanceKm(a, b);
      const h = (new Date(b.heure) - new Date(a.heure)) / 3600000;
      $('m-cap').textContent = `${directionCardinale(cap(a, b))} ${Math.round(cap(a, b))}°`;
      $('m-speed').textContent = h > 0 ? `${fmt(km / h)} km/h` : '—';
    }

    const statutEtat = { 'terminé': 'normal', 'en cours': 'caution', 'prévu': 'cold' };
    $('m-trips').innerHTML = trips
      .slice().sort((x, y) => x.date.localeCompare(y.date))
      .map((t) => {
        const reste = distanceKm(p, t.destination);
        return `
        <div class="flex flex-col gap-gutter-xs p-gutter-sm rounded bg-light-surface-container-low">
          <div class="flex items-center justify-between gap-gutter-sm">
            <span class="font-body text-body-md">${esc(t.nom)}</span>
            ${badge(statutEtat[t.statut] || 'normal', esc(t.statut))}
          </div>
          <div class="flex items-center justify-between font-metric text-label-sm text-light-on-surface-variant tabular-nums">
            <span>${esc(t.destination.nom)} · ${t.distanceKm} km · ${t.dureeEstimeeH} h · D+ ${t.denivelePositif} m</span>
            ${t.statut !== 'terminé' ? `<span class="text-light-secondary">à ${fmt(reste)} km</span>` : ''}
          </div>
          <div class="h-1.5 rounded-full bg-light-surface-container-high overflow-hidden">
            <div class="h-full bg-light-primary" style="width:${t.progression || 0}%"></div>
          </div>
        </div>`;
      }).join('');
  }

  function distanceKm(a, b) {
    const R = 6371, rad = (x) => (x * Math.PI) / 180;
    const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function cap(a, b) {
    const rad = (x) => (x * Math.PI) / 180;
    const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
    const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  }

  // ---------- Matériel ----------
  const ICONES_CATEGORIE = { 'survie': 'health_and_safety', 'énergie': 'battery_charging_full', 'communication': 'satellite_alt', 'médical': 'medical_services', 'matériel': 'hiking' };

  function afficherMateriel() {
    const eq = DATA.equipment || [];
    const categories = ['tous', ...new Set(eq.map((e) => e.categorie))];
    $('e-filters').innerHTML = categories.map((c) =>
      `<button type="button" class="chip ${c === filtreMateriel ? 'active' : ''}" data-filter="${esc(c)}">${c === 'tous' ? 'Tous' : esc(c.charAt(0).toUpperCase() + c.slice(1))}</button>`).join('');
    $('e-filters').querySelectorAll('[data-filter]').forEach((b) => b.addEventListener('click', () => { filtreMateriel = b.dataset.filter; afficherMateriel(); }));

    const compte = { normal: 0, caution: 0, critical: 0 };
    eq.forEach((e) => { compte[etatEquipement(e)]++; });
    $('e-summary').textContent = `${eq.length} équipements · ${compte.normal} nominaux, ${compte.caution} en vigilance, ${compte.critical} critiques`;

    $('e-grid').innerHTML = eq
      .filter((e) => filtreMateriel === 'tous' || e.categorie === filtreMateriel)
      .map((e) => {
        const etat = etatEquipement(e);
        const pct = e.max ? Math.max(0, Math.min(100, (e.niveau / e.max) * 100)) : 0;
        const jauge = !estObjet(e)
          ? `<div class="h-2 rounded-full bg-light-surface-container-high overflow-hidden"><div class="h-full rounded-full" style="width:${pct}%;background:${ETATS[etat].fill}"></div></div>`
          : '';
        const valeur = !estObjet(e) ? `${fmt(e.niveau, e.niveau % 1 ? 1 : 0)} ${esc(e.unite)}` : esc(e.etat);
        return `
        <article class="card flex flex-col justify-between gap-gutter-md">
          <header class="flex items-center justify-between gap-gutter-xs">
            <div class="flex items-center gap-gutter-xs">
              <span class="material-symbols-outlined text-title-sm" style="color:${etat === 'normal' ? '#23422A' : ETATS[etat].fill}" aria-hidden="true">${ICONES_CATEGORIE[e.categorie] || 'inventory_2'}</span>
              <h3 class="font-title text-title-sm">${esc(e.nom)}</h3>
            </div>
            ${badge(etat)}
          </header>
          <div class="flex flex-col gap-gutter-xs">
            <p class="font-metric text-metric-lg tabular-nums">${valeur}</p>
            ${jauge}
            <span class="font-body text-body-sm text-light-on-surface-variant">${esc(e.categorie)}${!estObjet(e) ? ` · max ${e.max} ${esc(e.unite)} · alerte sous ${e.seuilAlerte} ${esc(e.unite)}` : ` · état : ${esc(e.etat)}`}</span>
          </div>
        </article>`;
      }).join('');
  }

  // ---------- Paramètres ----------
  function afficherParametres() {
    const noms = { rythmeCardiaque: 'Fréquence cardiaque', spo2: 'SpO₂', temperature: 'Température corporelle', tensionSystolique: 'Tension systolique',
      frequenceRespiratoire: 'Fréquence respiratoire', hydratation: 'Hydratation', fatigue: 'Fatigue', membres: 'Zones du corps' };
    $('s-seuils').innerHTML = Object.entries(DATA.seuils || {}).map(([cle, s]) => {
      const val = cle === 'membres'
        ? `froid &lt; ${s.vigilance} / ${s.froid} / ${s.critique} · chaud ≥ ${s.chaleurVigilance ?? '—'} / ${s.chaleurCritique ?? '—'} ${s.unite}`
        : [s.min != null ? `min ${s.min}` : '', s.max != null ? `max ${s.max}` : ''].filter(Boolean).join(' · ') + ` ${s.unite || ''}`;
      return `<div class="row"><span class="font-body text-body-md">${noms[cle] || cle}</span><span class="font-metric text-metric-sm text-light-primary tabular-nums">${val}</span></div>`;
    }).join('');

    const ex = DATA.explorateur || {};
    const lignes = [
      ['Identifiant', ex.id], ['Nom', [ex.prenom, ex.nom].filter(Boolean).join(' ')], ['Âge', ex.age ? ex.age + ' ans' : ''],
      ['Groupe sanguin', ex.groupeSanguin], ['Allergies', (ex.allergies || []).join(', ') || 'aucune'],
      ['Mission', ex.mission], ['Progression', ex.jourMission ? `jour ${ex.jourMission} / ${ex.dureeMission}` : ''],
    ];
    $('s-fiche').innerHTML = lignes.filter(([, v]) => v).map(([k, v]) =>
      `<div class="row"><span class="font-body text-body-md">${k}</span><span class="font-metric text-metric-sm text-light-primary">${esc(v)}</span></div>`).join('');
  }

  // ---------- Navigation ----------
  const VUES = ['dashboard', 'assistant', 'carte', 'materiel', 'parametres'];
  function vueActive() { const h = location.hash.slice(1); return VUES.includes(h) ? h : 'dashboard'; }

  function changerVue() {
    const vue = vueActive();
    document.querySelectorAll('[data-view]').forEach((el) => el.classList.toggle('hidden', el.id !== 'view-' + vue));
    document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === vue));
    const drawer = $('nav-drawer');
    if (drawer.open) drawer.close();
    if (vue === 'carte') afficherCarte();
    if (vue === 'assistant') setTimeout(() => $('chat-input').focus(), 50);
    window.scrollTo(0, 0);
  }

  // ---------- Événements ----------
  function brancherEvenements() {
    const drawer = $('nav-drawer'), openBtn = $('burger-menu-btn');
    openBtn.addEventListener('click', () => { drawer.showModal(); openBtn.setAttribute('aria-expanded', 'true'); });
    $('close-drawer-btn').addEventListener('click', () => drawer.close());
    drawer.addEventListener('click', (e) => { if (e.target === drawer) drawer.close(); });
    drawer.addEventListener('close', () => openBtn.setAttribute('aria-expanded', 'false'));
    window.addEventListener('hashchange', changerVue);
    $('h-alerts').addEventListener('click', () => { location.hash = 'assistant'; });

    document.querySelectorAll('.limb-zone').forEach((g) => {
      const choisir = () => { membreChoisi = g.dataset.limb; afficherCorps(); };
      g.addEventListener('click', choisir);
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choisir(); } });
    });
    $('limb-ask').addEventListener('click', () => {
      const m = DATA?.membres?.[membreChoisi];
      if (m) envoyerQuestion(`Ma zone "${m.nom}" est à ${fmt(m.temperature)} °C (${m.note}). Est-ce inquiétant et que dois-je faire ?`);
    });

    $('chat-form').addEventListener('submit', (e) => { e.preventDefault(); envoyerQuestion($('chat-input').value); });
    document.querySelectorAll('.quick-prompt').forEach((b) => b.addEventListener('click', () => { $('chat-input').value = b.dataset.prompt; $('chat-input').focus(); }));
    document.querySelectorAll('.quick-send').forEach((b) => b.addEventListener('click', () => envoyerQuestion(b.dataset.prompt)));
    $('m-center').addEventListener('click', () => { if (carte && DATA) carte.setView([DATA.explorateur.position.lat, DATA.explorateur.position.lon], 12); });

    $('s-auto').checked = prefs.auto;
    $('s-auto').addEventListener('change', (e) => { prefs.auto = e.target.checked; sauverPrefs(); });
    $('s-live-weather').checked = prefs.meteoLive;
    $('s-live-weather').addEventListener('change', (e) => { prefs.meteoLive = e.target.checked; sauverPrefs(); chargerMeteo(); });
    $('s-refresh').addEventListener('click', () => { chargerDonnees(); chargerMeteo(); });
    $('s-test').addEventListener('click', async () => {
      const t0 = performance.now();
      try {
        const r = await fetch('/api/vitals', { cache: 'no-store' });
        $('s-test-result').textContent = r.ok ? `✅ Serveur joignable en ${Math.round(performance.now() - t0)} ms.` : `❌ Le serveur répond avec une erreur ${r.status}.`;
      } catch { $('s-test-result').textContent = '❌ Serveur injoignable.'; }
    });
  }

  // ---------- Démarrage ----------
  async function demarrer() {
    brancherEvenements();
    changerVue();
    ajouterMessage("Bonjour, je suis l'assistant de bord. Je surveille vos signes vitaux, votre matériel et la météo. Posez-moi une question ou touchez une alerte.", 'ia');
    await chargerDonnees();
    chargerMeteo();
    setInterval(() => { if (prefs.auto) chargerDonnees(); }, 10000);
    setInterval(() => { if (prefs.auto) chargerMeteo(); }, 10 * 60 * 1000);
    setInterval(majSynchro, 1000);
  }

  demarrer();
})();