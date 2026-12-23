import { Iridel } from "./iridel.js?v=1";
import { BPE } from "./bpe.js?v=1";

const POIDS = "https://huggingface.co/nohamouazine/iridel/resolve/main/iridel-5-web.bin";
let m, bpe, vu = null, vuJpeg = null;

async function charger() {
  bpe = new BPE(await (await fetch("tokenizer-16k.json")).json());
  let rep;
  try {
    const cache = await caches.open("iridel-5");
    rep = await cache.match(POIDS);
    if (!rep) {
      const r = await fetch(POIDS);
      if (!r.ok) throw new Error(r.status);
      const total = +r.headers.get("content-length") || 91133148, lecteur = r.body.getReader(), morceaux = [];
      let recu = 0;
      for (;;) {
        const { done, value } = await lecteur.read();
        if (done) break;
        morceaux.push(value); recu += value.length;
        postMessage({ type: "charge", part: recu / total });
      }
      const b = new Blob(morceaux);
      await cache.put(POIDS, new Response(b));
      rep = new Response(b);
    }
  } catch (e) {
    rep = await fetch(POIDS);
  }
  m = new Iridel(await rep.arrayBuffer());
  postMessage({ type: "pret" });
}

const texte = (ids) => bpe.decode(ids).trim();

onmessage = async ({ data }) => {
  if (data.type === "photo") {
    const fin = bpe.specials["<|end|>"];
    vu = m.voir(data.pixels);
    postMessage({ type: "texte", texte: texte(m.decrire(vu, bpe.specials["<|doc|>"], fin)) });
    const places = [];
    for (const item of texte(m.decrire(vu, bpe.specials["<|tool|>"], fin)).split(",")) {
      const r = item.match(/^\s*(.+?)\s+(\d)\s+(\d)\s*$/);
      if (r) places.push([r[1], +r[2], +r[3]]);
    }
    postMessage({ type: "places", places });
    vuJpeg = m.voir(data.jpeg);
    postMessage({ type: "objets", objets: texte(m.decrire(vuJpeg, bpe.specials["<|user|>"], fin)) });
  } else if (data.type === "question") {
    const s = {};
    for (const rep of ["yes", "no"]) {
      const q = `is there a ${data.objet.toLowerCase().trim().replace(/[.?]+$/, "")}? ${rep}`;
      const ids = [bpe.specials["<|bot|>"], ...bpe.encode(q).slice(0, 38), bpe.specials["<|end|>"]];
      s[rep] = m.score(vu, ids);
    }
    const p = 1 / (1 + Math.exp(s.no - s.yes));
    postMessage({ type: "reponse", objet: data.objet, oui: p > 0.5, sur: Math.round(100 * Math.max(p, 1 - p)) });
  }
};

charger().catch((e) => postMessage({ type: "erreur", texte: String(e) }));
