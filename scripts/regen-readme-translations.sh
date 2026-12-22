#!/usr/bin/env bash
# Régénère les traductions du README à partir de README.fr.md (français, référence).
# L'anglais va dans README.md, la page que GitHub affiche ; les autres dans README.<langue>.md.
#
# Outil : aipmt (ai-powered-markdown-translator). Par défaut il passe par Gemini via
# agy (--use_antigravity), sur le quota de l'abonnement Google : aucune clé d'API,
# aucune facturation à l'usage. aipmt y refuse toute réponse où le modèle a tenté
# d'utiliser un outil ; il fait de même avec --use_claude_code, pas avec --use_codex.
#
#   ./scripts/regen-readme-translations.sh              # toutes les langues
#   ./scripts/regen-readme-translations.sh en es        # seulement celles-ci
#   AIPMT_PROVIDER=--use_claude_code ./scripts/...      # quota de l'abonnement Claude
#   AIPMT_PROVIDER=--use_codex ./scripts/...            # quota ChatGPT, sans ce refus
#
# Pas --use_claude : c'est l'API, facturée à l'usage.
#
# Ne jamais modifier ce script pendant qu'il tourne : bash le lit au fil de
# l'exécution, et reprendrait après la boucle au mauvais endroit du fichier.
#
# Trois particularités de ce dépôt, prises en charge ici :
#
#   1. aipmt écrit « README.fr-es.md » ; nos fichiers s'appellent « README.es.md », et
#      « README.md » pour l'anglais.
#      Le script renomme après chaque traduction réussie.
#   2. aipmt refuse d'écrire un fichier douteux (jeton perdu, passage resté en
#      français). C'est une sécurité, pas une panne : elle se déclenche parfois
#      sur les commentaires des blocs de code. D'où les relances ci-dessous.
#   3. Le modèle traduit parfois un titre autrement que son lien dans la table
#      des matières. scripts/readme-anchors.mjs --fix réaligne les liens ; le
#      test tests-esm/scripts/readme-anchors.test.mjs garde les quinze README.
#
# Avant de remplacer un README, la traduction doit garder les blocs de code et les
# liens de la source (scripts/readme-integrity.mjs) : une commande changée ou une
# adresse ajoutée par le modèle n'entre pas dans le dépôt.
set -euo pipefail

cd "$(dirname "$0")/.."

SOURCE=README.fr.md
LANGUE_SOURCE=fr
LANGUES_PAR_DEFAUT=(en es pt de zh hi ar it sv pl nl ro ja ko)
PROVIDER="${AIPMT_PROVIDER:---use_antigravity}"
ESSAIS="${AIPMT_ESSAIS:-3}"
# Une traduction de ce README prend plusieurs minutes ; la marge évite qu'un
# appel lent soit abattu avant d'avoir répondu.
DELAI="${AIPMT_TIMEOUT:-1800}"

if ! command -v aipmt > /dev/null; then
  echo "ERREUR : aipmt introuvable. Installer avec « pipx install ai-powered-markdown-translator==1.16.2 »." >&2
  exit 1
fi
if [[ ! -f "$SOURCE" ]]; then
  echo "ERREUR : $SOURCE introuvable." >&2
  exit 1
fi

langues=("$@")
[[ ${#langues[@]} -eq 0 ]] && langues=("${LANGUES_PAR_DEFAUT[@]}")

# Les images du README doivent se retrouver telles quelles dans chaque
# traduction : une seule perdue casse l'aperçu, sans que rien ne le signale.
medias_attendus=$(grep -oE '\(docs/media/[^)]+\)' "$SOURCE" | sort -u)
nb_medias=$(printf '%s\n' "$medias_attendus" | grep -c . || true)

echo "Source      : $SOURCE ($LANGUE_SOURCE)"
echo "Fournisseur : $PROVIDER"
echo "Langues     : ${langues[*]}"
echo "Médias à préserver : $nb_medias"
echo

# Contrôle préalable. aipmt ne met à l'abri que les blocs dont la clôture est en
# colonne 0 : son motif est ancré, une clôture indentée dans une liste numérotée
# lui échappe. Le contenu part alors au modèle comme de la prose, revient tel
# quel, et la garde anti-passthrough refuse le fichier — pour les quatorze
# langues, sans jamais nommer la cause. Autant la nommer ici.
indentees=$(grep -cE '^[[:space:]]+```' "$SOURCE" || true)
if [[ "$indentees" -gt 0 ]]; then
  echo "ERREUR : $SOURCE contient $indentees clôture(s) de bloc de code indentée(s)." >&2
  grep -nE '^[[:space:]]+```' "$SOURCE" | head -5 >&2
  echo 'aipmt ne protège que les blocs dont les ``` commencent en colonne 0.' >&2
  echo "Sortir ces blocs des listes numérotées avant de relancer." >&2
  exit 1
fi

echecs=()

# Une langue d'abord, seule : si la source a un défaut, il se voit sur la
# première et il est inutile de dépenser le quota sur les treize autres.
canari="${langues[0]}"
echo "Canari : $canari (on ne poursuit que s'il passe)"
echo

for langue in "${langues[@]}"; do
  cible="README.${langue}.md"
  [[ "$langue" == en ]] && cible=README.md
  intermediaire="${SOURCE%.md}-${langue}.md"
  reussi=0

  for essai in $(seq 1 "$ESSAIS"); do
    echo "── $langue (tentative $essai/$ESSAIS)"
    rm -f "$intermediaire"
    # PROVIDER peut porter plusieurs options (par exemple « --use_gemini --eco ») :
    # les guillemets casseraient la découpe, d'où la dérogation ci-dessous.
    # shellcheck disable=SC2086
    if timeout "$DELAI" aipmt \
      --file "$SOURCE" --target_dir . \
      --source_lang "$LANGUE_SOURCE" --target_lang "$langue" \
      $PROVIDER --force > /dev/null 2>&1 && [[ -f "$intermediaire" ]]; then

      # Contrôle d'intégrité avant de remplacer le fichier existant.
      manquants=0
      while IFS= read -r media; do
        [[ -z "$media" ]] && continue
        grep -qF "$media" "$intermediaire" || manquants=$((manquants + 1))
      done <<< "$medias_attendus"

      if [[ "$manquants" -gt 0 ]]; then
        echo "   $manquants média(s) perdu(s) : on rejette et on relance"
        rm -f "$intermediaire"
        continue
      fi

      # Blocs de code et liens de la source, à l'identique (écarts nommés sur stderr)
      if ! node scripts/readme-integrity.mjs "$SOURCE" "$intermediaire"; then
        echo "   blocs de code ou liens différents de la source : on rejette et on relance"
        rm -f "$intermediaire"
        continue
      fi

      # Table des matières : le modèle nomme parfois un titre autrement que son
      # lien, qui ne mène alors nulle part. On réaligne chaque lien sur le titre
      # de même rang ; titres ou liens perdus en route, on rejette et on relance.
      if ! node scripts/readme-anchors.mjs --fix "$SOURCE" "$intermediaire" > /dev/null; then
        echo "   ancres irréparables : on rejette et on relance"
        rm -f "$intermediaire"
        continue
      fi

      mv -f "$intermediaire" "$cible"
      echo "   $cible écrit ($(wc -l < "$cible") lignes)"
      reussi=1
      break
    fi
    echo "   échec"
  done

  if [[ "$reussi" -ne 1 ]]; then
    echecs+=("$langue")
    if [[ "$langue" == "$canari" ]]; then
      echo >&2
      echo "ERREUR : le canari « $canari » a échoué après $ESSAIS tentatives." >&2
      echo "La source est sans doute en cause : on s'arrête avant d'y passer le quota." >&2
      echo "Relancer une traduction seule, sans masquer la sortie, pour voir le motif :" >&2
      echo "  aipmt --file $SOURCE --source_lang $LANGUE_SOURCE --target_lang $canari \\" >&2
      echo "        --target_dir /tmp $PROVIDER --force" >&2
      exit 1
    fi
  fi
done

echo
if [[ ${#echecs[@]} -gt 0 ]]; then
  echo "ERREUR : langues non traduites après $ESSAIS tentatives : ${echecs[*]}" >&2
  echo "Les fichiers existants n'ont pas été modifiés pour ces langues." >&2
  exit 1
fi

echo "Terminé. Penser à « npm run format » : Prettier normalise les tableaux."
