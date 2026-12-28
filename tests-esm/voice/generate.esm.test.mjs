/**
 * @jest-environment node
 */
/* eslint-env jest, node */
/**
 * Génération des clips (scripts/voice/generate.mjs) contre un faux serveur ElevenLabs :
 * chaque phrase est générée une fois, une relance ne refait rien, un arrêt (crédits
 * épuisés, interruption) ne laisse aucun fichier commencé, et la clé n'est écrite nulle part.
 * Le traitement ffmpeg est remplacé par une copie : il a son propre test.
 */
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { voiceKey } from '../../js/core/spoken-text.js';
import { saidText } from '../../scripts/voice/said-text.mjs';
import {
  creditBudget,
  exitCodeFor,
  generationOrder,
  loadVoice,
  parseArgs,
  reprocessClips,
  runGeneration,
  voicesRepo,
} from '../../scripts/voice/generate.mjs';
import { ClipContentError } from '../../scripts/voice/audio-process.mjs';
import { createElevenLabs, ProviderError } from '../../scripts/voice/providers/elevenlabs.mjs';
import {
  acquireLock,
  billedChars,
  rawFile,
  replacedFile,
  saidHash,
  storePaths,
  synthesisHash,
} from '../../scripts/voice/clip-store.mjs';

/** Clé factice : le faux serveur la reçoit, aucun fichier ni message ne doit la contenir */
const FAKE_KEY = 'cle-factice-du-faux-serveur-elevenlabs';
// Réglages de Lucie, sans ses textes dits propres : ils visent des phrases du vrai corpus,
// absentes du petit corpus de ces tests
const VOICE = { ...loadVoice('fr'), saidOverrides: {}, version: 'test-1' };

const phrase = (text, family, operator = null) => ({ text, key: voiceKey(text), family, operator });
const PHRASES = [
  phrase('Combien font 1 fois 7 ?', 'question', '×'),
  phrase('7 fois 8 égale 54', 'vrai ou faux', '×'),
  phrase('Mode Quiz', 'annonce'),
  phrase('Combien font 9 moins 4 ?', 'question', '−'),
  phrase('Bravo !', 'bravo'),
];

/** Faux MP3 : mot de synchronisation, puis le texte reçu (pour les contrôles) */
const fakeMp3 = text => Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.from(text)]);

/** Faux serveur ElevenLabs : chaque requête passe par respond(requête, rang) */
async function startServer(respond) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString();
    const request = {
      method: req.method,
      url: req.url,
      headers: req.headers,
      body: raw ? JSON.parse(raw) : null,
    };
    requests.push(request);
    const reply = await respond(request, requests.length);
    if (!reply) return; // requête laissée en suspens (test d'interruption)
    if (reply.cut) {
      // Connexion coupée : sans réponse, ou au milieu du corps, une fois les en-têtes partis
      if (!reply.status) return res.socket.destroy();
      res.writeHead(reply.status, reply.headers ?? {});
      return res.write(reply.body, () => res.socket.destroy());
    }
    res.writeHead(reply.status, reply.headers ?? {});
    res.end(reply.body);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    requests,
    tts: () => requests.filter(r => r.url.startsWith('/v1/text-to-speech/')),
    close: () =>
      new Promise(resolve => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}

/** Crédits décomptés par le faux serveur : un pour deux caractères, comme Eleven v3 */
const costOf = text => Math.ceil([...text].length / 2);

const ok = request => ({
  status: 200,
  headers: {
    'Content-Type': 'audio/mpeg',
    'request-id': `req-${request.body.text.length}`,
    'character-cost': String(costOf(request.body.text)),
  },
  body: fakeMp3(request.body.text),
});
const quotaExceeded = () => ({
  status: 401,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    detail: { status: 'quota_exceeded', message: 'This request exceeds your quota.' },
  }),
});

/** Traitement factice : copie ; un brut marqué CASSÉ est un mauvais contenu, PANNE une panne d'outil */
async function fakeProcess(raw, out) {
  const data = await fsp.readFile(raw);
  if (data.includes('CASSÉ')) throw new ClipContentError('clip muet');
  if (data.includes('PANNE'))
    throw Object.assign(new Error('spawn ffmpeg ENOENT'), { code: 'ENOENT' });
  await fsp.writeFile(out, data);
}

/** Contrôle factice : un fichier marqué VIDE dure 0 s */
async function fakeProbe(file) {
  const data = await fsp.readFile(file);
  return { duration: data.includes('VIDE') ? 0 : 1.2, codec: 'mp3', channels: 1, bitRate: 48000 };
}

let outDir;
let server;
let logs;

function run(options = {}) {
  const provider = createElevenLabs({ apiKey: FAKE_KEY, baseUrl: server.url });
  return runGeneration({
    lang: 'fr',
    phrases: PHRASES,
    voice: VOICE,
    outDir,
    provider,
    concurrency: 1,
    processAudio: fakeProcess,
    probeAudio: fakeProbe,
    sleep: async () => {},
    log: message => logs.push(message),
    ...options,
  });
}

const paths = (voice = VOICE) => storePaths(outDir, 'fr', voice.version, synthesisHash(voice));
const manifest = () => JSON.parse(fs.readFileSync(paths().manifestFile, 'utf8'));
const clipOf = p => path.join(paths().clipDir, `${p.key}.mp3`);

function allFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? allFiles(full) : [full];
  });
}
const partFiles = () => allFiles(outDir).filter(file => file.endsWith('.part'));
/** Lignes du registre des caractères payés */
const ledger = () =>
  fs.existsSync(paths().billedFile)
    ? fs
        .readFileSync(paths().billedFile, 'utf8')
        .trim()
        .split('\n')
        .map(line => JSON.parse(line))
    : [];

beforeEach(async () => {
  outDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'voices-'));
  logs = [];
});

afterEach(async () => {
  await server?.close();
  server = null;
  await fsp.rm(outDir, { recursive: true, force: true });
});

describe('Génération des clips', () => {
  test('chaque phrase une fois, par ordre de priorité ; une relance n’appelle plus l’API', async () => {
    server = await startServer(ok);
    const first = await run();
    expect(first.generated).toBe(PHRASES.length);
    // Annonce, bravo, questions (× avant −), vrai/faux : l'ordre de priorité, écrit en clair
    expect(server.tts().map(r => r.body.text)).toEqual([
      'Mode Quiz',
      'Bravo !',
      'Combien font une fois 7 ?',
      'Combien font 9 moins 4 ?',
      '7 fois 8 égale 54',
    ]);
    for (const p of PHRASES) expect(fs.existsSync(clipOf(p))).toBe(true);
    expect(Object.keys(manifest().clips).sort()).toEqual(PHRASES.map(p => p.key).sort());
    expect(partFiles()).toEqual([]);

    const second = await run();
    expect(second.alreadyDone).toBe(PHRASES.length);
    expect(second.generated).toBe(0);
    expect(server.tts()).toHaveLength(PHRASES.length);
  });

  test('le texte dit part à la synthèse, la phrase de speak() reste la clé', async () => {
    server = await startServer(ok);
    await run({ phrases: [PHRASES[0]] });
    const [request] = server.tts();
    expect(request.body).toEqual({
      text: 'Combien font une fois 7 ?',
      model_id: VOICE.model,
      language_code: 'fr',
      voice_settings: VOICE.settings,
    });
    expect(request.url).toBe(
      `/v1/text-to-speech/${VOICE.voiceId}?output_format=${VOICE.sourceFormat}`
    );
    expect(manifest().clips[PHRASES[0].key]).toMatchObject({
      text: 'Combien font 1 fois 7 ?',
      said: 'Combien font une fois 7 ?',
      duration: 1.2,
    });
  });

  test('crédits épuisés : arrêt propre, rien de commencé ne reste, la relance reprend le reste', async () => {
    let quota = true;
    server = await startServer((request, rank) =>
      quota && rank > 2 ? quotaExceeded() : ok(request)
    );
    const first = await run();
    expect(first.stop).toBe('quota');
    expect(first.generated).toBe(2);
    expect(Object.keys(manifest().clips)).toHaveLength(2);
    expect(allFiles(paths().clipDir)).toHaveLength(2);
    expect(allFiles(paths().rawDir)).toHaveLength(2);
    expect(partFiles()).toEqual([]);

    quota = false;
    const second = await run();
    expect(second.generated).toBe(PHRASES.length - 2);
    expect(second.remaining).toBe(0);
    // Un appel refusé, puis chaque phrase une seule fois
    expect(server.tts()).toHaveLength(PHRASES.length + 1);
    expect(new Set(server.tts().map(r => r.body.text)).size).toBe(PHRASES.length);
  });

  test('traces d’une exécution interrompue : supprimées, clips complets repris, invalides refaits', async () => {
    server = await startServer(ok);
    const p = paths();
    const [adopted, invalid] = PHRASES;
    await fsp.mkdir(p.clipDir, { recursive: true });
    await fsp.mkdir(p.rawDir, { recursive: true });
    await fsp.mkdir(path.dirname(p.manifestFile), { recursive: true });
    // Restes d'un arrêt brutal, sous des noms qu'aucune étape ne réécrit
    await fsp.writeFile(path.join(p.clipDir, 'arret0brutal.mp3.part'), 'moitié');
    await fsp.writeFile(path.join(p.rawDir, 'arret0brutal-0123456789ab.mp3.part'), 'moitié');
    await fsp.writeFile(path.join(path.dirname(p.manifestFile), 'ancien.json.part'), '{');
    await fsp.writeFile(clipOf(adopted), fakeMp3('complet'));
    await fsp.writeFile(clipOf(invalid), fakeMp3('VIDE'));

    const summary = await run();
    expect(summary.leftovers).toBe(3);
    expect(summary.adopted).toBe(1);
    expect(summary.rejected).toBe(1);
    expect(server.tts().map(r => r.body.text)).not.toContain(saidText(adopted.text, 'fr'));
    expect(server.tts()).toHaveLength(PHRASES.length - 1);
    expect(fs.readFileSync(clipOf(invalid)).includes('VIDE')).toBe(false);
    expect(partFiles()).toEqual([]);
  });

  test('ffprobe absent pendant la réconciliation : arrêt, le clip complet n’est pas supprimé', async () => {
    server = await startServer(ok);
    await fsp.mkdir(paths().clipDir, { recursive: true });
    await fsp.writeFile(clipOf(PHRASES[0]), fakeMp3('complet'));
    const missingTool = async () => {
      throw Object.assign(new Error('spawn ffprobe ENOENT'), { code: 'ENOENT' });
    };
    await expect(run({ probeAudio: missingTool })).rejects.toThrow(/ENOENT/);
    expect(fs.existsSync(clipOf(PHRASES[0]))).toBe(true);
    expect(server.tts()).toEqual([]);
  });

  test('entrée de manifeste sans clip : retirée, le clip est refait depuis le brut, sans appel', async () => {
    server = await startServer(ok);
    await run();
    await fsp.rm(clipOf(PHRASES[1]));
    const summary = await run();
    expect(summary.dropped).toBe(1);
    expect(summary.reprocessed).toBe(1);
    expect(summary.generated).toBe(0);
    expect(server.tts()).toHaveLength(PHRASES.length);
    expect(fs.existsSync(clipOf(PHRASES[1]))).toBe(true);
  });

  test('entrée sans clip ni brut : refaite par un nouvel appel', async () => {
    server = await startServer(ok);
    await run();
    await fsp.rm(clipOf(PHRASES[1]));
    await fsp.rm(paths().rawDir, { recursive: true });
    const summary = await run();
    expect(summary.dropped).toBe(1);
    expect(summary.generated).toBe(1);
    expect(server.tts()).toHaveLength(PHRASES.length + 1);
  });

  test('un brut déjà payé est retraité sans nouvel appel', async () => {
    server = await startServer(ok);
    const [paid] = PHRASES;
    const said = saidText(paid.text, 'fr');
    await fsp.mkdir(paths().rawDir, { recursive: true });
    await fsp.writeFile(rawFile(paths(), paid.key, said), fakeMp3(said));
    const summary = await run();
    expect(summary.reprocessed).toBe(1);
    expect(summary.generated).toBe(PHRASES.length - 1);
    expect(server.tts().map(r => r.body.text)).not.toContain(said);
  });

  test('un brut qui ne se traite pas est supprimé avec son clip partiel, puis redemandé', async () => {
    let broken = true;
    server = await startServer(request => {
      if (broken && request.body.text === 'Mode Quiz') {
        broken = false;
        return { status: 200, headers: { 'Content-Type': 'audio/mpeg' }, body: fakeMp3('CASSÉ') };
      }
      return ok(request);
    });
    const first = await run();
    expect(first.failed.map(f => f.text)).toEqual(['Mode Quiz']);
    expect(partFiles()).toEqual([]);
    expect(fs.readdirSync(paths().rawDir).filter(n => n.startsWith(voiceKey('Mode Quiz')))).toEqual(
      []
    );
    const second = await run();
    expect(second.generated).toBe(1);
    expect(second.remaining).toBe(0);
  });

  test('panne d’outil pendant le traitement : brut payé gardé, arrêt, reprise sans nouvel appel', async () => {
    let broken = true;
    server = await startServer(request =>
      broken && request.body.text === 'Mode Quiz'
        ? { status: 200, headers: { 'Content-Type': 'audio/mpeg' }, body: fakeMp3('PANNE') }
        : ok(request)
    );
    const first = await run();
    expect(first.stop).toBe('fatal');
    expect(first.stopMessage).toMatch(/brut gardé/);
    expect(first.failed).toEqual([]);
    const raws = fs.readdirSync(paths().rawDir).filter(n => n.startsWith(voiceKey('Mode Quiz')));
    expect(raws).toHaveLength(1);
    expect(exitCodeFor(first)).toBe(1);
    // Outil réparé : le brut est retraité, pas redemandé
    broken = false;
    fs.writeFileSync(path.join(paths().rawDir, raws[0]), fakeMp3('Mode Quiz'));
    const requestsBefore = server.tts().length;
    const second = await run();
    expect(second.reprocessed).toBe(1);
    expect(server.tts().filter(r => r.body.text === 'Mode Quiz')).toHaveLength(1);
    // La panne est tombée sur la première phrase : les quatre autres restaient à générer
    expect(server.tts().length - requestsBefore).toBe(PHRASES.length - 1);
  });

  test('réponse payée impossible à écrire : crédits comptés, arrêt', async () => {
    server = await startServer(ok);
    // Dossier des bruts en lecture seule : l'écriture échoue après la réponse payée
    await fsp.mkdir(paths().rawDir, { recursive: true });
    await fsp.chmod(paths().rawDir, 0o555);
    try {
      const summary = await run({ phrases: [PHRASES[2]] });
      expect(summary.stop).toBe('fatal');
      expect(summary.stopMessage).toMatch(/Écriture du brut impossible/);
      expect(summary.credits).toBe(costOf('Mode Quiz'));
      expect(server.tts()).toHaveLength(1);
    } finally {
      await fsp.chmod(paths().rawDir, 0o755);
    }
  });

  test('réponse 200 qui n’est pas un MP3 : arrêt au premier appel, sans nouvel essai', async () => {
    server = await startServer(() => ({
      status: 200,
      headers: { 'Content-Type': 'text/html' },
      body: '<html>',
    }));
    const summary = await run();
    expect(summary.stop).toBe('response');
    expect(server.tts()).toHaveLength(1);
    expect(exitCodeFor(summary)).toBe(1);
  });

  test('verrou : une deuxième exécution simultanée est refusée, un verrou périmé est repris', async () => {
    server = await startServer(ok);
    await fsp.mkdir(path.dirname(paths().lockFile), { recursive: true });
    await fsp.writeFile(paths().lockFile, '4242\n');
    await expect(run({ lockOptions: { alive: () => true } })).rejects.toThrow(/tourne déjà/);
    expect(server.tts()).toHaveLength(0);
    const summary = await run({ lockOptions: { alive: () => false } });
    expect(summary.generated).toBe(PHRASES.length);
    expect(fs.existsSync(paths().lockFile)).toBe(false);
  });

  test('--redo : le manifeste sur disque oublie le clip avant tout, même si la suite plante', async () => {
    server = await startServer(ok);
    await run();
    const redone = PHRASES[3];
    // Un clip hors manifeste et ffprobe en panne : l'exécution s'arrête en pleine réconciliation
    const stray = phrase('Bravo, c’est correct !', 'bravo');
    await fsp.writeFile(clipOf(stray), fakeMp3('isolé'));
    const missingTool = async () => {
      throw Object.assign(new Error('spawn ffprobe ENOENT'), { code: 'ENOENT' });
    };
    await expect(
      run({ phrases: [...PHRASES, stray], redo: [redone.key], probeAudio: missingTool })
    ).rejects.toThrow(/ENOENT/);
    expect(manifest().clips[redone.key]).toBeUndefined();
    expect(manifest().clips[PHRASES[0].key]).toBeDefined();
  });

  test('débit dépassé puis panne serveur : nouvel essai, un seul clip', async () => {
    server = await startServer((request, rank) => {
      if (rank === 1)
        return {
          status: 429,
          headers: { 'retry-after': '0' },
          body: '{"detail":{"status":"too_many_concurrent_requests"}}',
        };
      if (rank === 2) return { status: 500, body: 'oups' };
      return ok(request);
    });
    const summary = await run({ phrases: [PHRASES[2]] });
    expect(summary.generated).toBe(1);
    expect(server.tts()).toHaveLength(3);
    expect(summary.failed).toEqual([]);
  });

  test('budget : arrêt avant la première phrase qui dépasse, dans l’ordre de priorité', async () => {
    server = await startServer(ok);
    const ordered = generationOrder(PHRASES);
    const budget = ordered
      .slice(0, 2)
      .reduce((sum, p) => sum + [...saidText(p.text, 'fr')].length, 0);
    const summary = await run({ maxChars: budget });
    expect(summary.stop).toBe('budget');
    expect(summary.generated).toBe(2);
    expect(summary.chars).toBe(budget);
    expect(Object.keys(manifest().clips).sort()).toEqual(
      ordered
        .slice(0, 2)
        .map(p => p.key)
        .sort()
    );
  });

  test('crédits réels : lus dans la réponse, notés au manifeste, comptés au bilan', async () => {
    server = await startServer(ok);
    const summary = await run();
    const costs = PHRASES.map(p => costOf(saidText(p.text, 'fr')));
    expect(summary.credits).toBe(costs.reduce((a, b) => a + b, 0));
    expect(manifest().clips[PHRASES[0].key].cost).toBe(costOf('Combien font une fois 7 ?'));
  });

  test('budget en crédits : arrêt avant la phrase qui dépasse, au coût réel observé', async () => {
    server = await startServer(ok);
    const ordered = generationOrder(PHRASES).map(p => saidText(p.text, 'fr'));
    // Les trois premières phrases au coût réel (moitié des caractères), plus 2 crédits de
    // marge : la réservation se fait au coût moyen observé, un peu au-dessus du coût réel
    const budget = ordered.slice(0, 3).reduce((sum, said) => sum + costOf(said), 0) + 2;
    const summary = await run({ maxCredits: budget });
    expect(summary.stop).toBe('budget');
    expect(summary.generated).toBe(3);
    expect(summary.credits).toBeLessThanOrEqual(budget);
  });

  test('coût absent de la réponse : estimé au caractère, sans dépasser le budget', async () => {
    server = await startServer(request => {
      const reply = ok(request);
      delete reply.headers['character-cost'];
      return reply;
    });
    const first = generationOrder(PHRASES)[0];
    const summary = await run({ maxCredits: [...saidText(first.text, 'fr')].length });
    expect(summary.generated).toBe(1);
    expect(manifest().clips[first.key].cost).toBeNull();
  });

  test('coût annoncé négatif : compté comme inconnu, le budget en crédits tient', async () => {
    // Un coût de -1000 rendrait le coût moyen négatif : plus aucune phrase ne dépasserait
    server = await startServer((request, rank) => {
      const reply = ok(request);
      if (rank === 1) reply.headers['character-cost'] = '-1000';
      return reply;
    });
    const ordered = generationOrder(PHRASES).map(p => saidText(p.text, 'fr'));
    const budget = ordered.slice(0, 3).reduce((sum, said) => sum + costOf(said), 0) + 2;
    const summary = await run({ maxCredits: budget });
    expect(summary.stop).toBe('budget');
    expect(summary.generated).toBeLessThan(PHRASES.length);
    expect(summary.credits).toBeGreaterThan(0);
    expect(summary.credits).toBeLessThanOrEqual(budget);
  });

  test('arrêt demandé : l’appel en cours est abandonné et inscrit au registre, aucun fichier', async () => {
    const controller = new AbortController();
    server = await startServer(() => {
      controller.abort();
      return null;
    });
    const summary = await run({ signal: controller.signal });
    expect(summary.stop).toBe('interrupted');
    expect(summary.generated).toBe(0);
    expect(allFiles(paths().clipDir)).toEqual([]);
    expect(allFiles(paths().rawDir)).toEqual([]);
    expect(partFiles()).toEqual([]);
    // La requête est arrivée : peut-être facturée, elle compte pour le plafond
    expect(server.tts()).toHaveLength(1);
    expect(ledger()).toEqual([expect.objectContaining({ uncertain: 'interrupted', cost: null })]);
    expect(billedChars(paths())).toBe(ledger()[0].chars);
  });

  test('connexion coupée après l’envoi : chaque essai inscrit au registre avant le suivant', async () => {
    server = await startServer((request, rank) => (rank <= 2 ? { cut: true } : ok(request)));
    const summary = await run({ phrases: [PHRASES[0]] });
    expect(summary.generated).toBe(1);
    expect(server.tts()).toHaveLength(3);
    const chars = [...saidText(PHRASES[0].text, 'fr')].length;
    expect(ledger().map(line => line.uncertain ?? 'payé')).toEqual(['network', 'network', 'payé']);
    expect(billedChars(paths())).toBe(3 * chars);
  });

  test('corps coupé après les en-têtes : réponse payée inutilisable, inscrite, arrêt', async () => {
    server = await startServer(request => ({
      ...ok(request),
      cut: true,
      body: fakeMp3(request.body.text).subarray(0, 3),
    }));
    const summary = await run();
    expect(summary.stop).toBe('response');
    expect(server.tts()).toHaveLength(1);
    expect(ledger()).toHaveLength(1);
    expect(ledger()[0].uncertain).toBeUndefined();
    expect(partFiles()).toEqual([]);
  });

  test('registre : une ligne illisible, ou un nombre de caractères absent ou négatif, arrête tout', async () => {
    await fsp.mkdir(path.dirname(paths().billedFile), { recursive: true });
    const write = lines => fs.writeFileSync(paths().billedFile, `${lines.join('\n')}\n`);
    write(['{"key":"a","chars":40}', 'pas du JSON']);
    expect(() => billedChars(paths())).toThrow(/ligne 2 \(JSON invalide\)/);
    write(['{"key":"a","chars":40}', '{"key":"b","chars":-500}']);
    expect(() => billedChars(paths())).toThrow(/ligne 2 \(chars : -500\)/);
    write(['{"key":"a"}']);
    expect(() => billedChars(paths())).toThrow(/ligne 1 \(chars : undefined\)/);
    write(['{"key":"a","chars":40}']);
    // Ancien journal : seules les exécutions d'avant le registre comptent
    fs.writeFileSync(
      paths().runLogFile,
      `${JSON.stringify({ chars: 100 })}\n${JSON.stringify({ chars: 999, ledger: true })}\n`
    );
    expect(billedChars(paths())).toBe(140);
    // Un nombre écrit en texte n'est pas un nombre : arrêt aussi
    write(['{"key":"a","chars":"40"}']);
    expect(() => billedChars(paths())).toThrow(/ligne 1 \(chars : "40"\)/);
  });

  test('verrou vide tout récent : en cours d’écriture, tenu pour occupé ; ancien, repris', async () => {
    const lockFile = path.join(outDir, 'manifests', 'fr', 'vide.lock');
    await fsp.mkdir(path.dirname(lockFile), { recursive: true });
    fs.writeFileSync(lockFile, '');
    await expect(acquireLock({ lockFile }, { alive: () => false })).rejects.toThrow(
      /en cours de création/
    );
    expect(fs.existsSync(lockFile)).toBe(true);
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(lockFile, old, old);
    const lock = await acquireLock({ lockFile }, { pid: 4321, alive: () => false });
    expect(fs.readFileSync(lockFile, 'utf8')).toBe('4321\n');
    await lock.release();
  });

  test('verrou : une seule prise parmi des exécutions simultanées, aucun brouillon laissé', async () => {
    const lockFile = path.join(outDir, 'manifests', 'fr', 'essai.lock');
    await fsp.mkdir(path.dirname(lockFile), { recursive: true });
    const tries = await Promise.allSettled(
      Array.from({ length: 40 }, (_, i) =>
        acquireLock({ lockFile }, { pid: 5000 + i, alive: () => true })
      )
    );
    const taken = tries.filter(attempt => attempt.status === 'fulfilled');
    expect(taken).toHaveLength(1);
    for (const refused of tries.filter(attempt => attempt.status === 'rejected')) {
      expect(refused.reason.message).toMatch(/tourne déjà/);
    }
    expect(fs.readdirSync(path.dirname(lockFile))).toEqual(['essai.lock']);
    await taken[0].value.release();
    expect(fs.existsSync(lockFile)).toBe(false);
  });

  test('réglages changés sous la même version : refus', async () => {
    server = await startServer(ok);
    await run({ phrases: [PHRASES[0]] });
    const changed = { ...VOICE, settings: { ...VOICE.settings, speed: 1.1 } };
    await expect(run({ voice: changed })).rejects.toThrow(/nouvelle version/);
    expect(server.tts()).toHaveLength(1);
  });

  test('texte dit changé (règle de prononciation) : le clip est refait', async () => {
    server = await startServer(ok);
    await run({ phrases: [PHRASES[0]] });
    // Clip et brut produits avec une ancienne règle (« un fois 7 »)
    const old = 'Combien font un fois 7 ?';
    const data = manifest();
    data.clips[PHRASES[0].key].said = old;
    fs.writeFileSync(paths().manifestFile, JSON.stringify(data));
    const current = rawFile(paths(), PHRASES[0].key, saidText(PHRASES[0].text, 'fr'));
    await fsp.rename(current, rawFile(paths(), PHRASES[0].key, old));
    const before = fs.readFileSync(clipOf(PHRASES[0]));
    // Simulé : rien ne bouge
    await run({ phrases: [PHRASES[0]], dryRun: true });
    expect(fs.readFileSync(clipOf(PHRASES[0]))).toEqual(before);
    expect(fs.existsSync(paths().replacedDir)).toBe(false);
    const summary = await run({ phrases: [PHRASES[0]] });
    expect(summary.stale).toBe(1);
    expect(summary.staleRaw).toBe(1);
    // Le brut de l'ancien texte dit est supprimé, pas seulement compté
    expect(allFiles(paths().rawDir)).not.toContain(rawFile(paths(), PHRASES[0].key, old));
    expect(summary.generated).toBe(1);
    expect(manifest().clips[PHRASES[0].key].said).toBe('Combien font une fois 7 ?');
    // L'ancien clip est mis de côté pour la comparaison avant/après de la page d'écoute
    expect(fs.readFileSync(replacedFile(paths(), PHRASES[0].key))).toEqual(before);
  });

  test('texte dit propre à la voix : lui seul change, sans toucher aux réglages ni aux bruts', async () => {
    server = await startServer(ok);
    const own = 'Combien font neuf moins quatre ?';
    const voice = { ...VOICE, saidOverrides: { [PHRASES[3].text]: own } };
    await run({ voice, phrases: [PHRASES[0], PHRASES[3]] });
    expect(server.tts().map(r => r.body.text)).toEqual(['Combien font une fois 7 ?', own]);
    expect(manifest().clips[PHRASES[3].key].said).toBe(own);
    expect(synthesisHash(voice)).toBe(synthesisHash(VOICE));
    const again = await run({ voice, phrases: [PHRASES[0], PHRASES[3]] });
    expect(again.generated).toBe(0);
    expect(server.tts()).toHaveLength(2);
  });

  test('texte dit propre ajouté après coup : seul son clip est refait', async () => {
    server = await startServer(ok);
    await run({ phrases: [PHRASES[0], PHRASES[3]] });
    const own = 'Combien font neuf moins quatre ?';
    const voice = { ...VOICE, saidOverrides: { [PHRASES[3].text]: own } };
    const summary = await run({ voice, phrases: [PHRASES[0], PHRASES[3]] });
    expect(summary.generated).toBe(1);
    expect(server.tts().map(r => r.body.text)).toEqual([
      'Combien font une fois 7 ?',
      'Combien font 9 moins 4 ?',
      own,
    ]);
  });

  test('mot écrit autrement pour la voix : ses phrases seules sont refaites, réglages inchangés', async () => {
    server = await startServer(ok);
    await run({ phrases: [PHRASES[0], PHRASES[3]] });
    const voice = { ...VOICE, saidWords: { moins: 'moinsse' } };
    expect(synthesisHash(voice)).toBe(synthesisHash(VOICE));
    const summary = await run({ voice, phrases: [PHRASES[0], PHRASES[3]] });
    expect(summary.generated).toBe(1);
    expect(server.tts().map(r => r.body.text)).toEqual([
      'Combien font une fois 7 ?',
      'Combien font 9 moins 4 ?',
      'Combien font 9 moinsse 4 ?',
    ]);
    expect(manifest().clips[PHRASES[3].key].said).toBe('Combien font 9 moinsse 4 ?');
  });

  test('mot écrit autrement absent du corpus : refus, sans appel', async () => {
    server = await startServer(ok);
    const voice = { ...VOICE, saidWords: { pluss: 'plusse' } };
    await expect(run({ voice })).rejects.toThrow(/absent du corpus/);
    expect(server.tts()).toHaveLength(0);
  });

  test('texte dit propre pour une phrase absente du corpus : refus, sans appel', async () => {
    server = await startServer(ok);
    const voice = { ...VOICE, saidOverrides: { 'Combien font 99 moins 1 ?': 'x' } };
    await expect(run({ voice })).rejects.toThrow(/absente du corpus/);
    expect(server.tts()).toHaveLength(0);
  });

  test('nouvelle version qui ne change que l’encodage : clips refaits depuis les bruts, sans appel', async () => {
    server = await startServer(ok);
    await run();
    const encoded = {
      ...VOICE,
      version: 'test-2',
      encoding: { ...VOICE.encoding, bitrateKbps: 64 },
    };
    expect(synthesisHash(encoded)).toBe(synthesisHash(VOICE));
    const summary = await run({ voice: encoded, limit: 0 });
    expect(summary.reprocessed).toBe(PHRASES.length);
    expect(summary.generated).toBe(0);
    expect(server.tts()).toHaveLength(PHRASES.length);
    expect(
      Object.keys(JSON.parse(fs.readFileSync(paths(encoded).manifestFile, 'utf8')).clips)
    ).toHaveLength(PHRASES.length);
  });

  test('bruts rangés sous l’ancien nom (la version) : déplacés, puis retrouvés sans appel', async () => {
    server = await startServer(ok);
    await run();
    const current = paths();
    const legacy = storePaths(outDir, 'fr', VOICE.version).rawDir;
    await fsp.rename(current.rawDir, legacy);
    await fsp.rm(current.clipDir, { recursive: true });
    const summary = await run();
    expect(summary.reprocessed).toBe(PHRASES.length);
    expect(server.tts()).toHaveLength(PHRASES.length);
    expect(fs.existsSync(legacy)).toBe(false);
  });

  test('--raw-from : une nouvelle version reprend les bruts d’une autre, sans appel', async () => {
    server = await startServer(ok);
    await run();
    const legacy = storePaths(outDir, 'fr', VOICE.version).rawDir;
    await fsp.rename(paths().rawDir, legacy);
    const next = {
      ...VOICE,
      version: 'test-2',
      encoding: { ...VOICE.encoding, leadSeconds: 0.15 },
    };
    const summary = await run({ voice: next, limit: 0, rawFrom: VOICE.version });
    expect(summary.reprocessed).toBe(PHRASES.length);
    expect(summary.stop).toBeNull();
    expect(server.tts()).toHaveLength(PHRASES.length);
  });

  test('--redo : le clip écarté est refait, les autres non', async () => {
    server = await startServer(ok);
    await run();
    const summary = await run({ redo: [PHRASES[3].key] });
    expect(summary.generated).toBe(1);
    expect(server.tts()).toHaveLength(PHRASES.length + 1);
  });

  test('--redo : l’ancien clip est mis de côté, seul, pour la comparaison avant/après', async () => {
    server = await startServer(ok);
    await run();
    const redone = PHRASES[3];
    fs.writeFileSync(clipOf(redone), 'ancien clip');
    await run({ redo: [redone.key] });
    expect(fs.readFileSync(replacedFile(paths(), redone.key), 'utf8')).toBe('ancien clip');
    expect(fs.readFileSync(clipOf(redone), 'utf8')).not.toBe('ancien clip');
    expect(fs.readdirSync(paths().replacedDir)).toEqual([`${redone.key}.mp3`]);
    // Un --redo simulé ne touche à rien
    await run({ redo: [PHRASES[0].key], dryRun: true });
    expect(fs.readdirSync(paths().replacedDir)).toEqual([`${redone.key}.mp3`]);
    expect(fs.existsSync(clipOf(PHRASES[0]))).toBe(true);
  });

  test('--dry-run : ni appel ni écriture', async () => {
    server = await startServer(ok);
    const summary = await run({ dryRun: true });
    expect(summary.toDo).toBe(PHRASES.length);
    expect(summary.toDoChars).toBe(
      PHRASES.reduce((s, p) => s + [...saidText(p.text, 'fr')].length, 0)
    );
    expect(server.requests).toEqual([]);
    expect(allFiles(outDir)).toEqual([]);
  });

  test('la clé n’apparaît dans aucun fichier ni message', async () => {
    let quota = false;
    server = await startServer(request => (quota ? quotaExceeded() : ok(request)));
    await run({ phrases: PHRASES.slice(0, 2) });
    quota = true;
    const summary = await run();
    for (const file of allFiles(outDir)) {
      expect(fs.readFileSync(file).includes(FAKE_KEY)).toBe(false);
    }
    expect(JSON.stringify(summary)).not.toContain(FAKE_KEY);
    expect(logs.join('\n')).not.toContain(FAKE_KEY);
    expect(server.tts().every(r => r.headers['xi-api-key'] === FAKE_KEY)).toBe(true);
  });
});

describe('Fournisseur ElevenLabs : classement des erreurs', () => {
  const reply =
    (status, body, headers = {}) =>
    async () =>
      new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });
  const synth = fetchImpl =>
    createElevenLabs({ apiKey: FAKE_KEY, fetchImpl }).synthesize({ text: 'x', voice: VOICE });

  test.each([
    [401, { detail: { status: 'quota_exceeded', message: 'quota' } }, 'quota'],
    [401, { detail: { status: 'invalid_api_key', message: 'nope' } }, 'auth'],
    [404, { detail: { status: 'voice_not_found', message: 'nope' } }, 'voice'],
    [429, { detail: { status: 'too_many_concurrent_requests' } }, 'rate'],
    [503, 'indisponible', 'server'],
    [400, { detail: { status: 'invalid_text' } }, 'request'],
  ])('HTTP %i → %s', async (status, body, kind) => {
    const error = await synth(reply(status, body)).catch(e => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error.kind).toBe(kind);
    expect(error.message).not.toContain(FAKE_KEY);
  });

  test('retry-after est lu en secondes', async () => {
    const error = await synth(reply(429, {}, { 'retry-after': '3' })).catch(e => e);
    expect(error.retryAfterMs).toBe(3000);
  });

  test('une réponse 200 qui n’est pas un MP3 arrête tout (réessayer repaierait)', async () => {
    const error = await synth(reply(200, '<html>erreur</html>')).catch(e => e);
    expect(error.kind).toBe('response');
  });

  test('erreur de validation (422, liste) : son message est gardé', async () => {
    const error = await synth(
      reply(422, { detail: [{ msg: 'text too long', loc: ['body'] }] })
    ).catch(e => e);
    expect(error.kind).toBe('request');
    expect(error.message).toContain('text too long');
  });

  test('erreur réseau qui citerait la clé : masquée', async () => {
    const error = await synth(async () => {
      throw new TypeError(`Headers.append: "${FAKE_KEY}" is an invalid header value.`);
    }).catch(e => e);
    expect(error.kind).toBe('network');
    expect(error.message).toBe(
      'ElevenLabs injoignable : Headers.append: "***" is an invalid header value.'
    );
    expect(error.message).not.toContain(FAKE_KEY);
  });

  test('clé mal formée : refus sans jamais la citer', () => {
    const bad = 'cle-factice\nsuite';
    const error = (() => {
      try {
        createElevenLabs({ apiKey: bad });
        return null;
      } catch (e) {
        return e;
      }
    })();
    expect(error.kind).toBe('auth');
    expect(error.message).not.toContain('cle-factice');
  });

  test('corps d’erreur qui citerait la clé : masquée', async () => {
    const error = await synth(
      reply(401, { detail: { status: 'invalid_api_key', message: `clé ${FAKE_KEY} refusée` } })
    ).catch(e => e);
    expect(error.kind).toBe('auth');
    expect(error.message).toContain('clé *** refusée');
    expect(error.message).not.toContain(FAKE_KEY);
  });

  test('corps coupé après des en-têtes 200 : réponse inutilisable, jamais une erreur inattendue', async () => {
    const cut = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([0xff, 0xfb]));
        controller.error(new TypeError('terminated'));
      },
    });
    const error = await synth(async () => new Response(cut, { status: 200 })).catch(e => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error.kind).toBe('response');
    expect(error.message).toContain('réponse coupée en route');
  });

  test('réseau coupé : erreur réseau (nouvel essai possible)', async () => {
    const error = await synth(async () => {
      throw new TypeError('fetch failed');
    }).catch(e => e);
    expect(error.kind).toBe('network');
    expect(error.message).not.toContain(FAKE_KEY);
  });

  test('crédits illisibles ou incohérents : null', async () => {
    const provider = createElevenLabs({
      apiKey: FAKE_KEY,
      fetchImpl: reply(200, { character_count: 'x' }),
    });
    expect(await provider.credits()).toBeNull();
  });

  test('sans clé : refus immédiat', () => {
    expect(() => createElevenLabs({ apiKey: '' })).toThrow(ProviderError);
  });

  test('empreinte du texte dit : stable et courte', () => {
    expect(saidHash('Mode Quiz')).toMatch(/^[0-9a-f]{12}$/);
    expect(saidHash('Mode Quiz')).toBe(saidHash('Mode Quiz'));
  });
});

describe('Options et budget de la génération', () => {
  test.each([
    [['--max-chars', '10k']],
    [['--limit', '5 000']],
    [['--reserve']],
    [['--concurrency', '0']],
  ])('%j : refusé, jamais un budget NaN', extra => {
    expect(() => parseArgs(['--lang', 'fr', ...extra])).toThrow(/attend un entier/);
  });

  test('options valides lues comme des nombres', () => {
    expect(parseArgs(['--lang', 'fr', '--max-chars', '1200', '--reserve', '5000'])).toMatchObject({
      maxChars: 1200,
      reserve: 5000,
    });
  });

  test('dépôt des voix : LEAPMULTIX_VOICES, sinon le dossier voisin du jeu', () => {
    const beside = path.resolve('..', 'leapmultix-voices');
    expect(voicesRepo({})).toBe(beside);
    expect(voicesRepo({ LEAPMULTIX_VOICES: '' })).toBe(beside);
    const elsewhere = path.join(os.tmpdir(), 'voix-ailleurs');
    expect(voicesRepo({ LEAPMULTIX_VOICES: elsewhere })).toBe(elsewhere);
    expect(parseArgs(['--lang', 'fr']).out).toBe(voicesRepo());
    expect(parseArgs(['--lang', 'fr', '--out', elsewhere]).out).toBe(elsewhere);
  });

  test('crédits illisibles : départ refusé sans --max-chars, plafonné sinon', async () => {
    const provider = { credits: async () => null };
    await expect(creditBudget({ reserve: 0 }, provider, () => {})).rejects.toThrow(/--max-chars/);
    expect(await creditBudget({ reserve: 0, maxChars: 900 }, provider, () => {})).toBe(Infinity);
    const known = { credits: async () => ({ used: 100, limit: 1000 }) };
    expect(await creditBudget({ reserve: 50 }, known, () => {})).toBe(850);
  });

  test('code de sortie : une phrase en échec n’est jamais un succès', () => {
    expect(exitCodeFor({ stop: null, failed: [] })).toBe(0);
    expect(exitCodeFor({ stop: null, failed: [{}] })).toBe(4);
    expect(exitCodeFor({ stop: 'quota', failed: [] })).toBe(3);
    expect(exitCodeFor({ stop: 'budget', failed: [] })).toBe(0);
  });
});

describe('Retraitement des clips depuis leurs bruts', () => {
  test('seuls les clips dont le contenu change sont réécrits ; un brut manquant est signalé', async () => {
    server = await startServer(ok);
    await run();
    const [changed, missing] = PHRASES;
    const raws = fs.readdirSync(paths().rawDir);
    fs.writeFileSync(
      path.join(
        paths().rawDir,
        raws.find(n => n.startsWith(changed.key))
      ),
      fakeMp3('nouveau traitement')
    );
    fs.rmSync(
      path.join(
        paths().rawDir,
        raws.find(n => n.startsWith(missing.key))
      )
    );
    const before = manifest().clips[PHRASES[2].key].sha256;
    const report = await reprocessClips({
      lang: 'fr',
      voice: VOICE,
      outDir,
      phrases: PHRASES,
      processAudio: fakeProcess,
      probeAudio: fakeProbe,
    });
    expect(report).toMatchObject({
      checked: PHRASES.length - 1,
      changed: 1,
      missingRaw: [missing.key],
    });
    expect(fs.readFileSync(clipOf(changed)).includes('nouveau traitement')).toBe(true);
    expect(manifest().clips[changed.key]).toMatchObject({ reprocessedAt: expect.any(String) });
    expect(manifest().clips[PHRASES[2].key].sha256).toBe(before);
    expect(server.tts()).toHaveLength(PHRASES.length);
  });
});
