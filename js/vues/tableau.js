// Étape 1 – Tableau de bord
import { sb, esc, fmt, fmtLong, today, nomPatient, pastille, MOTIFS, STATUTS_COMM, peutSoigner, estAdmin, ctx, TOURNEES } from "../core.js";
import { chargerTout, categorie, plaieActive, manquesPatient, manquesPlaie } from "../donnees.js";
import { diffDays, jour } from "../../schedule.js";
import { pushOk, pushActif, activerPush } from "../notifications.js";

export async function afficher(el) {
  const { passagesDuJour, hh } = await import("./agenda.js");
  const [d, nbPdf, passages, mesTournees] = await Promise.all([chargerTout(),
    estAdmin() ? Promise.all([sb.from("documents").select("id", { count: "exact", head: true }).eq("type", "pdf_photo"), sb.from("soins").select("id", { count: "exact", head: true }).eq("rapport_statut", "a_generer")])
      .then(([a, b]) => (a.count || 0) + (b.count || 0)).catch(() => 0) : 0,
    passagesDuJour(),
    peutSoigner() ? sb.from("planning").select("tournee").eq("jour", today()).eq("employe_id", ctx.user.id).then((r) => (r.data || []).map((x) => x.tournee)) : []]);
  const mesPassages = passages.filter((a) => a.employe_id === ctx.user.id);
  const autresPassages = passages.filter((a) => a.employe_id !== ctx.user.id);
  const auj = today();
  const pat = (id) => d.patients.find((p) => p.id === id);
  const plaie = (id) => d.plaies.find((w) => w.id === id);
  const actifs = d.patients.filter((p) => !p.archive);
  const plaiesActives = d.plaies.filter((w) => plaieActive(w) && !pat(w.patient_id)?.archive);
  const nbComplexes = plaiesActives.filter((w) => categorie(w, d.regles) === "complexe").length;
  const obl = d.obligations.filter((o) => plaieActive(plaie(o.plaie_id) || {}) || o.statut !== "a_venir");
  const photosAFaire = obl.filter((o) => o.nature === "photo" && o.statut === "a_realiser");
  const photosRetard = obl.filter((o) => o.nature === "photo" && o.statut === "en_retard");
  const commsAPreparer = d.communications.filter((c) => ["a_preparer", "a_corriger"].includes(c.statut));
  const attente = d.communications.filter((c) => c.statut === "attente_secretariat" || c.statut === "verifie");
  const transmis = d.communications.filter((c) => c.statut === "transmis");
  const incomplets = actifs.map((p) => {
    const ws = d.plaies.filter((w) => w.patient_id === p.id);
    const m = [...manquesPatient(p, ws), ...ws.flatMap((w) => manquesPlaie(w, d).map((x) => `${w.localisation || "Plaie"} : ${x}`))];
    return { p, m };
  }).filter((x) => x.m.length);
  const aVenir = obl.filter((o) => ["a_venir", "a_realiser"].includes(o.statut) && diffDays(o.date_prevue, auj) <= 14);

  // Photos du jour (vue d'origine conservée)
  const photosDuJour = obl.filter((o) => o.nature === "photo" && ["en_retard", "a_realiser"].includes(o.statut) && o.date_prevue <= auj);

  const tuile = (n, label, cls, href) => href.startsWith("#/") ? `<a class="kpi ${cls}" href="${href}"><b>${n}</b><span>${esc(label)}</span></a>`
    : `<button type="button" class="kpi ${cls}" data-scroll="${href.slice(1)}"><b>${n}</b><span>${esc(label)}</span></button>`;
  const ligneObl = (o) => {
    const w = plaie(o.plaie_id), p = pat(o.patient_id);
    const delta = diffDays(o.date_prevue, auj);
    const quand = delta < 0 ? `en retard de ${-delta} j` : delta === 0 ? "aujourd'hui" : delta === 1 ? "demain" : `dans ${delta} j`;
    const action = o.nature === "photo" && peutSoigner() ? `<a class="btn primary small" href="#/soin/${o.plaie_id}">Photo + soin</a>`
      : o.nature === "communication" && o.communication_id ? `<a class="btn small" href="#/communication/${o.communication_id}">Ouvrir</a>` : "";
    return `<div class="alerte ${o.statut === "en_retard" ? "red" : o.statut === "a_realiser" ? "orange" : "blue"}">
      <a class="corps" href="#/plaie/${o.plaie_id}"><b>${esc(nomPatient(p))}</b> · ${esc(w?.localisation || "Plaie")}<br>
      <span>${esc(o.libelle)}</span><br><small>${fmt(o.date_prevue)} · J${w ? jour(w, o.date_prevue) : "?"} · ${quand}</small></a>${action}</div>`;
  };
  const ligneComm = (c) => {
    const p = pat(c.patient_id), w = plaie(c.plaie_id);
    return `<div class="alerte ${c.statut === "a_corriger" ? "red" : "blue"}"><a class="corps" href="#/communication/${c.id}">
      <b>${esc(nomPatient(p))}</b> · ${esc(w?.localisation || "Plaie")}<br><span>${esc(MOTIFS[c.motif])}</span><br>${pastille(c.statut)}
      ${c.statut === "a_corriger" && c.remarque ? `<br><small>Secrétariat : ${esc(c.remarque)}</small>` : ""}</a></div>`;
  };

  const sec = ctx.role === "secretariat";
  el.innerHTML = `
    <div class="today">
      <p class="sub">${esc(fmtLong(auj))}</p>
      ${sec ? `<p class="big">${attente.filter((c) => c.statut === "attente_secretariat").length} dossier(s) à vérifier</p>
        <p class="sub">${attente.filter((c) => c.statut === "verifie").length} vérifié(s) à transmettre via CareConnect</p>
        <a class="btn primary" href="#/secretariat">Ouvrir le secrétariat</a>`
      : `<p class="big">${photosDuJour.length === 0 ? "Aucune photo à prendre" : photosDuJour.length === 1 ? "1 photo à prendre" : `${photosDuJour.length} photos à prendre`}</p>
        <p class="sub">${photosRetard.length ? `dont ${photosRetard.length} en retard` : "aujourd'hui"}</p>
        ${photosDuJour.map(ligneObl).join("")}
        ${peutSoigner() ? `<a class="btn cam-btn" href="#/photo">PRENDRE UNE PHOTO</a>` : ""}`}
    </div>
    ${nbPdf ? `<a class="alerte orange" href="#/envois"><span class="corps"><b>${nbPdf} rapport(s) PDF à générer</b><br><small>Un seul bouton « GÉNÉRER LE PDF » par soin</small></span></a>` : ""}
    ${mesTournees.length ? (() => {
      const pats = actifs.filter((p) => p.tournee && mesTournees.includes(p.tournee));
      return `<h2>Ma tournée aujourd'hui : ${esc(mesTournees.map((t) => TOURNEES[t]).join(" + "))}</h2>
      ${pats.map((p) => {
        const ws = d.plaies.filter((w) => w.patient_id === p.id && plaieActive(w));
        const o = obl.filter((x) => x.patient_id === p.id && x.nature !== "communication" && ["en_retard", "a_realiser"].includes(x.statut) && x.date_prevue <= auj);
        return `<div class="alerte ${o.some((x) => x.statut === "en_retard") ? "red" : o.length ? "orange" : "green"}"><a class="corps" href="#/patient/${p.id}"><b>${esc(nomPatient(p))}</b>${p.adresse ? `<br><small>${esc(p.adresse)}</small>` : ""}
          <br><small>${o.length ? esc(o.map((x) => x.libelle).join(" · ")) : ws.length ? "Pas de photo due aujourd'hui" : "Pas de plaie en cours"}</small></a>
          ${ws.length === 1 ? `<a class="btn primary small" href="#/soin/${ws[0].id}">Photo + soin</a>` : ""}</div>`;
      }).join("") || `<p class="muted">Aucun patient n'est encore attribué à cette tournée (fiche patient > Tournée).</p>`}`;
    })() : ""}
    ${mesPassages.length || (ctx.role !== "infirmier" && autresPassages.length) ? `<h2>Agenda du jour</h2>
      ${mesPassages.map((a) => { const p = pat(a.patient_id); return `<a class="alerte ${a.statut === "fait" ? "green" : "blue"}" href="#/agenda"><span class="corps"><b>${esc(hh(a.heure) || "Heure libre")}</b> · ${esc(p ? nomPatient(p) : a.titre)}${p ? ` · ${esc(a.titre)}` : ""}${a.adresse ? `<br><small>${esc(a.adresse)}</small>` : ""}${a.statut === "fait" ? "<br><small>Fait</small>" : ""}</span></a>`; }).join("")}
      ${ctx.role !== "infirmier" && autresPassages.length ? `<a class="alerte blue" href="#/agenda"><span class="corps"><b>Équipe : ${autresPassages.length} autre(s) passage(s) aujourd'hui</b><br><small>Voir l'agenda</small></span></a>` : ""}` : ""}
    <div id="pushBanner" class="banner" hidden><p>Active les notifications pour être averti(e) chaque matin des photos et des échéances.</p><button id="pushOn" class="primary small">Activer</button></div>

    <h2>Vue d'ensemble</h2>
    <div class="kpis">
      ${tuile(actifs.length, "Patients actifs", "blue", "#/patients")}
      ${tuile(plaiesActives.length, "Plaies suivies", "blue", "#/plaies")}
      ${tuile(plaiesActives.length - nbComplexes, "Plaies simples", "blue", "#/plaies")}
      ${tuile(nbComplexes, "Plaies complexes", "blue", "#/plaies")}
      ${tuile(photosAFaire.length, "Photos à réaliser", photosAFaire.length ? "orange" : "green", "#/echeances")}
      ${tuile(photosRetard.length, "Photos en retard", photosRetard.length ? "red" : "green", "#/echeances")}
      ${tuile(commsAPreparer.length, "Communications à préparer", commsAPreparer.length ? "orange" : "green", "#/secretariat")}
      ${tuile(incomplets.length, "Dossiers incomplets", incomplets.length ? "red" : "green", "#incomplets")}
      ${tuile(attente.length, "En attente du secrétariat", attente.length ? "blue" : "green", "#/secretariat")}
      ${tuile(transmis.length, "Dossiers transmis", "green", "#/secretariat")}
      ${tuile(aVenir.length, "Échéances (14 j)", aVenir.length ? "orange" : "green", "#/echeances")}
    </div>

    <h2>Alertes</h2>
    ${[...obl.filter((o) => o.statut === "en_retard"), ...obl.filter((o) => o.statut === "a_realiser" && o.date_prevue > auj)].map(ligneObl).join("") || `<p class="ok-line">Aucune obligation en retard ou proche.</p>`}

    <h2>Communications médicales</h2>
    ${commsAPreparer.map(ligneComm).join("") || `<p class="ok-line">Aucune communication à préparer.</p>`}

    <h2 id="incomplets">Dossiers incomplets</h2>
    ${incomplets.map(({ p, m }) => `<div class="alerte red"><a class="corps" href="#/patient/${p.id}"><b>${esc(nomPatient(p))}</b><br>
      <span>${m.map(esc).join(" · ")}</span></a></div>`).join("") || `<p class="ok-line">Tous les dossiers sont complets.</p>`}

    <h2>Échéances réglementaires à venir (14 jours)</h2>
    ${aVenir.filter((o) => o.statut === "a_venir").map(ligneObl).join("") || `<p class="muted">Rien dans les 14 prochains jours.</p>`}
    <p class="legende"><span class="pill red">Rouge</span> obligation dépassée <span class="pill orange">Orange</span> échéance proche <span class="pill green">Vert</span> à jour <span class="pill blue">Bleu</span> information ou action</p>`;

  el.querySelectorAll("[data-scroll]").forEach((b) => b.onclick = () => el.querySelector("#" + b.dataset.scroll)?.scrollIntoView({ behavior: "smooth" }));
  if (pushOk && Notification.permission !== "denied" && !(await pushActif())) {
    const b = el.querySelector("#pushBanner");
    b.hidden = false;
    b.querySelector("#pushOn").onclick = async () => { if (await activerPush()) b.hidden = true; };
  }
}
