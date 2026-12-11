#!/usr/bin/env bash
# Remontées de SonarCloud et de Codacy sur une PR, lues par leur API.
#
# Leurs API répondent « 0 » pour une PR qu'elles n'ont pas analysée (numéro faux, analyse en
# retard d'un commit) : ce script vérifie d'abord que chacune a analysé le commit en tête de la
# PR, puis compte. Codes de sortie : 0 rien à corriger ; 3 des remontées à corriger ;
# 1 analyse absente, en retard ou illisible (relancer plus tard) ; 2 usage.
set -euo pipefail

pr=${1:-}
[[ $# -eq 1 && $pr =~ ^[1-9][0-9]*$ ]] || {
  printf 'Usage : bash %s <numéro de PR>\n' "$0" >&2
  exit 2
}
depot=jls42/leapmultix
projet=jls42_leapmultix
sonar=https://sonarcloud.io/api
codacy=https://app.codacy.com/api/v3/analysis/organizations/gh/jls42/repositories/leapmultix

erreur() {
  printf '%s\n' "$*" >&2
  exit 1
}
lire() {
  local adresse=$1
  curl -fsS --max-time 20 "$adresse"
}

tete() {
  gh pr view "$pr" --repo "$depot" --json headRefOid 2>/dev/null |
    jq -er '.headRefOid | strings | select(test("^[a-f0-9]{40}$"))'
}
analyse_sonar() {
  lire "$sonar/project_pull_requests/list?project=$projet" |
    jq -ec --arg pr "$pr" '
      [.pullRequests | arrays | .[] | select(.key == $pr)]
      | select(length == 1) | .[0]
      | {sha: .commit.sha, date: .analysisDate}
      | select(.sha | strings | test("^[a-f0-9]{40}$"))
      | select(.date | strings | length > 0)'
}
analyse_codacy() {
  lire "$codacy/pull-requests/$pr" |
    jq -er 'select(.isAnalysing == false) | .pullRequest.headCommitSha
      | strings | select(test("^[a-f0-9]{40}$"))'
}
nombre() {
  local chemin=$1
  jq -e "$chemin | numbers | select(. >= 0 and . == floor)"
}

sha=$(tete) || erreur "PR #$pr absente ou tête GitHub illisible."

releve_sonar=$(analyse_sonar) || erreur "SonarCloud : analyse de #$pr absente ou illisible."
[[ $(jq -r '.sha' <<<"$releve_sonar") == "$sha" ]] ||
  erreur "SonarCloud n'a pas encore analysé la tête de #$pr ($sha) : relancer plus tard."
sha_codacy=$(analyse_codacy) || erreur "Codacy : analyse de #$pr absente, en cours ou illisible."
[[ $sha_codacy == "$sha" ]] ||
  erreur "Codacy n'a pas encore analysé la tête de #$pr ($sha) : relancer plus tard."

remontees=$(lire "$sonar/issues/search?componentKeys=$projet&pullRequest=$pr&resolved=false" |
  nombre '.total') || erreur 'SonarCloud : remontées illisibles.'
hotspots=$(lire "$sonar/hotspots/search?projectKey=$projet&pullRequest=$pr" |
  nombre '.paging.total') || erreur 'SonarCloud : hotspots illisibles.'
codacy_nouvelles=$(lire "$codacy/pull-requests/$pr/issues?status=new&limit=1000" |
  nombre '.data | arrays | length') || erreur 'Codacy : remontées illisibles.'

# La PR ou une analyse a pu changer pendant le relevé : on relit avant de conclure.
[[ $(tete) == "$sha" && $(analyse_sonar) == "$releve_sonar" && $(analyse_codacy) == "$sha" ]] ||
  erreur 'La PR ou une analyse a changé pendant le relevé : relancer.'

printf 'PR #%s, commit %s\n' "$pr" "$sha"
printf 'SonarCloud : %s remontée(s) ouverte(s), %s hotspot(s)\n' "$remontees" "$hotspots"
printf 'Codacy : %s nouvelle(s) remontée(s)\n' "$codacy_nouvelles"
((remontees + hotspots + codacy_nouvelles == 0)) || exit 3
