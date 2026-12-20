// Calcul des dates de photos selon les règles INAMI (soins de plaies à domicile).
// J1 = date de la première séance de soins. Les dates sont des chaînes "AAAA-MM-JJ".
// Simple : photo J1, J15 (prolongation), J22 (passage en complexe), puis au moins tous les 14 jours.
// Complexe d'emblée : photo J1, puis au moins tous les 14 jours après la dernière photo.

export function addDays(iso, n) {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

export function diffDays(a, b) {
  const p = (s) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((p(a) - p(b)) / 86400000);
}

// Numéro du jour de soins (J1 = premier jour)
export function jour(plaie, iso) {
  return diffDays(iso, plaie.date_debut) + 1;
}

// Date à laquelle la plaie devient (ou est) complexe
export function debutComplexe(plaie) {
  return plaie.type === "complexe" ? plaie.date_debut : addDays(plaie.date_debut, 21);
}

// Prochaine photo après une photo prise le "last" (ou null s'il n'y en a pas)
function suivante(plaie, last) {
  const J = (n) => addDays(plaie.date_debut, n - 1);
  if (!last) return { date: J(1), motif: "Photo au premier changement de pansement (J1)" };
  if (plaie.type === "simple") {
    if (last < J(15)) return { date: J(15), motif: "Prolongation des soins simples (J15) : nouvelle photo et notification au médecin" };
    if (last < J(22)) return { date: J(22), motif: "Passage en soins de plaies complexes (J22) : nouvelle photo" };
  }
  return { date: addDays(last, 14), motif: "Photo de suivi : au moins tous les 14 jours" };
}

// Prochaine photo due pour une plaie, ou null si les soins sont terminés
export function prochaine(plaie, photos) {
  if (plaie.date_fin) return null;
  const dates = photos.map((p) => p.date_photo).sort();
  const last = dates.length ? dates[dates.length - 1] : null;
  return suivante(plaie, last);
}

// Les n prochaines dates prévues, en supposant chaque photo prise à temps
export function projection(plaie, photos, n = 4) {
  const out = [];
  let next = prochaine(plaie, photos);
  while (next && out.length < n) {
    out.push(next);
    next = suivante(plaie, next.date);
  }
  return out;
}

// Rappels administratifs liés (informatifs)
export function echeances(plaie) {
  const list = [
    { date: addDays(plaie.date_debut, 5), motif: "Signaler le début des soins au médecin (5 jours après J1)" },
  ];
  list.push({ date: addDays(debutComplexe(plaie), 42), motif: "Avis du médecin ou de l'infirmier-relais (6 semaines après le début des soins complexes)" });
  return list;
}

export function aujourdHui(tz = "Europe/Brussels") {
  return new Intl.DateTimeFormat("fr-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
