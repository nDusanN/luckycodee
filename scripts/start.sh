# Zajedničko pokretanje za oba .command fajla (macOS). Ne pokreće se samo.
clear
echo ""
echo "  Lucky Kodee se pokreće…"

if ! command -v node >/dev/null 2>&1; then
  echo ""
  echo "  Na ovom laptopu nema programa Node.js (treba verzija 18 ili novija)."
  echo "  Preuzmi ga sa https://nodejs.org (dugme LTS), instaliraj i pokreni ponovo."
  open "https://nodejs.org" 2>/dev/null
  read -r -p "  Pritisni Enter da zatvoriš…" _
  exit 1
fi

if [ "$LK_TUNNEL" = "1" ] && ! command -v cloudflared >/dev/null 2>&1; then
  if command -v brew >/dev/null 2>&1; then
    echo "  Instaliram cloudflared (jednom)…"
    brew install cloudflared || true
  fi
  if ! command -v cloudflared >/dev/null 2>&1; then
    echo ""
    echo "  Nema programa cloudflared, pa igra radi samo na istoj Wi-Fi mreži."
    echo "  Za telefone na bilo kojoj mreži: brew install cloudflared"
    unset LK_TUNNEL
  fi
fi

# PIN za admin: napravi se jednom i ostaje isti (data/pin.txt). Ne ide u git.
mkdir -p data
if [ -z "$LK_PIN" ]; then
  [ -s data/pin.txt ] || echo $((RANDOM % 9000 + 1000)) > data/pin.txt
  LK_PIN="$(tr -dc '0-9' < data/pin.txt)"
  export LK_PIN
fi

PORT="${PORT:-8080}"

# Veliki ekran ide u poseban Chrome prozor kome je dozvoljen zvuk bez klika:
# igrači igraju na telefonima, niko ne dodiruje laptop, a običan pretraživač bi ćutao do prvog klika.
open_screen() {
  local url="http://localhost:$PORT"
  local app
  for app in "Google Chrome" "Microsoft Edge" "Brave Browser" "Chromium"; do
    if open -Ra "$app" >/dev/null 2>&1; then
      open -na "$app" --args \
        --user-data-dir="$PWD/data/screen-browser" \
        --autoplay-policy=no-user-gesture-required \
        --no-first-run --no-default-browser-check \
        --app="$url"
      return
    fi
  done
  echo "  Nema Chrome-a: otvaram običan pretraživač. KLIKNI JEDNOM NA STRANU da se uključi zvuk."
  open "$url"
}

# veliki ekran se otvori sam čim server proradi
( for _ in $(seq 1 40); do
    if curl -s "http://localhost:$PORT/info" >/dev/null 2>&1; then open_screen; break; fi
    sleep 0.25
  done ) &

echo "  Prozor sa igrom se otvara sam (zvuk radi odmah). Prebaci ga na veliki ekran i pritisni ⌃⌘F (ceo ekran)."
echo "  Ovaj prozor terminala NE zatvaraj dok traje štand."
node server.mjs
echo ""
read -r -p "  Lucky Kodee je ugašen. Pritisni Enter da zatvoriš…" _
